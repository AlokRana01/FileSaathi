from __future__ import annotations

import mimetypes
import os
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Body, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.logging import logger
from app.core.security import ensure_within_directory, extract_extension, validate_upload_bytes
from app.db.models import Document, ProcessingJob, User, UserSetting
from app.db.session import get_db
from app.schemas.document import (
    BatchUploadResponse,
    DocumentChunkOut,
    DocumentContentResponse,
    DocumentListResponse,
    DocumentOut,
    DocumentUploadItem,
    ProcessingJobOut,
    ReindexRequest,
)
from app.services.ingestion.pipeline import process_document_pipeline
from app.services.rag.bm25_store import bm25_store
from app.services.rag.vector_store import vector_store

router = APIRouter(prefix="/documents", tags=["Documents"])


_SAFE_INLINE_MEDIA_TYPES = {
    "pdf": "application/pdf",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "tiff": "image/tiff",
}

_FORCE_PLAIN_EXTENSIONS = {"html", "htm", "xml", "svg"}


async def _read_upload_bounded(upload: UploadFile, max_size_mb: int) -> bytes:
    """Read upload stream in bounded chunks and abort before buffering oversized payloads."""
    max_bytes = max_size_mb * 1024 * 1024
    chunks: List[bytes] = []
    total = 0
    chunk_size = 512 * 1024
    while True:
        piece = await upload.read(chunk_size)
        if not piece:
            break
        total += len(piece)
        if total > max_bytes:
            raise ValueError(f"File exceeds maximum allowed size of {max_size_mb} MB.")
        chunks.append(piece)
    return b"".join(chunks)


async def _dispatch_ingestion(
    background_tasks: BackgroundTasks,
    document_id: str,
    job_id: str,
    sync: bool = False,
) -> None:
    if sync:
        await run_in_threadpool(process_document_pipeline, document_id, job_id)
        return
    if settings.USE_CELERY:
        from app.services.tasks.celery_app import ingest_document_task

        try:
            ingest_document_task.delay(document_id, job_id)
            return
        except Exception as exc:
            logger.error(f"Celery dispatch failed for document={document_id}, job={job_id}: {exc}")
            if settings.is_production:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Background worker queue unavailable.",
                ) from exc
    background_tasks.add_task(process_document_pipeline, document_id, job_id)


@router.post("/upload", response_model=BatchUploadResponse)
async def upload_documents(
    background_tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
    chunking_strategy: Optional[str] = Form(default=None),
    chunk_size: Optional[int] = Form(default=None),
    chunk_overlap: Optional[int] = Form(default=None),
    sync: bool = Form(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BatchUploadResponse:
    if len(files) > settings.MAX_UPLOAD_FILES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot upload more than {settings.MAX_UPLOAD_FILES} files per request.",
        )

    user_pref = db.query(UserSetting).filter(UserSetting.user_id == current_user.id).first()
    strategy = chunking_strategy or (user_pref.chunking_strategy if user_pref else settings.DEFAULT_CHUNKING_STRATEGY)
    c_size = chunk_size or (user_pref.chunk_size if user_pref else settings.DEFAULT_CHUNK_SIZE)
    c_overlap = (
        chunk_overlap
        if chunk_overlap is not None
        else (user_pref.chunk_overlap if user_pref else settings.DEFAULT_CHUNK_OVERLAP)
    )
    if c_size < 150 or c_size > 3000:
        raise HTTPException(status_code=400, detail="chunk_size must be between 150 and 3000.")
    if c_overlap < 0 or c_overlap >= c_size:
        raise HTTPException(status_code=400, detail="chunk_overlap must be >= 0 and less than chunk_size.")

    uploaded_items: List[DocumentUploadItem] = []
    errors: List[dict[str, str]] = []

    for upload in files:
        orig_name = upload.filename or "document"
        staged_tmp: Optional[Path] = None
        dest_path: Optional[Path] = None
        try:
            content = await _read_upload_bounded(upload, settings.MAX_UPLOAD_SIZE_MB)
            safe_name, sha256 = validate_upload_bytes(orig_name, content, settings.MAX_UPLOAD_SIZE_MB)
            ext = extract_extension(safe_name)

            # Check duplicate strictly within authenticated user's workspace
            existing = (
                db.query(Document)
                .filter(Document.user_id == current_user.id, Document.sha256_hash == sha256)
                .first()
            )
            if existing:
                uploaded_items.append(
                    DocumentUploadItem(
                        document=DocumentOut.model_validate(existing),
                        duplicate=True,
                        message="Identical document already exists in your workspace.",
                    )
                )
                continue

            doc_id = str(uuid.uuid4())
            dest_path = ensure_within_directory(
                settings.uploads_dir,
                settings.uploads_dir / f"{doc_id}_{safe_name}",
            )
            staged_tmp = dest_path.with_suffix(dest_path.suffix + ".tmp")
            staged_tmp.write_bytes(content)
            os.replace(staged_tmp, dest_path)
            staged_tmp = None

            doc = Document(
                id=doc_id,
                user_id=current_user.id,
                filename=safe_name,
                original_filename=orig_name,
                file_type=ext,
                file_size=len(content),
                sha256_hash=sha256,
                storage_path=str(dest_path),
                status="pending",
                chunking_strategy=strategy,
                chunk_size=c_size,
                chunk_overlap=c_overlap,
            )
            db.add(doc)
            db.flush()

            job = ProcessingJob(
                document_id=doc.id,
                status="queued",
                stage="uploaded",
                progress=5,
            )
            db.add(job)
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                if dest_path and dest_path.exists():
                    dest_path.unlink(missing_ok=True)
                concurrent_dup = (
                    db.query(Document)
                    .filter(Document.user_id == current_user.id, Document.sha256_hash == sha256)
                    .first()
                )
                if concurrent_dup:
                    uploaded_items.append(
                        DocumentUploadItem(
                            document=DocumentOut.model_validate(concurrent_dup),
                            duplicate=True,
                            message="Identical document already exists in your workspace.",
                        )
                    )
                    continue
                raise

            db.refresh(doc)
            await _dispatch_ingestion(background_tasks, doc.id, job.id, sync=sync)
            db.refresh(doc)

            uploaded_items.append(
                DocumentUploadItem(
                    document=DocumentOut.model_validate(doc),
                    duplicate=False,
                    message="Uploaded and queued for indexing." if not sync else "Uploaded and indexed.",
                )
            )
        except HTTPException:
            raise
        except Exception as exc:
            db.rollback()
            if staged_tmp and staged_tmp.exists():
                staged_tmp.unlink(missing_ok=True)
            if dest_path and dest_path.exists() and not db.get(Document, dest_path.name.split("_", 1)[0]):
                dest_path.unlink(missing_ok=True)
            errors.append({"filename": orig_name, "error": str(exc)})

    if not uploaded_items and errors:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=errors[0]["error"],
        )

    return BatchUploadResponse(uploaded=uploaded_items, errors=errors)


@router.get("", response_model=DocumentListResponse)
def list_documents(
    q: Optional[str] = Query(default=None),
    file_type: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentListResponse:
    query = db.query(Document).filter(Document.user_id == current_user.id)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(Document.filename.ilike(like), Document.original_filename.ilike(like)))
    if file_type:
        query = query.filter(Document.file_type == file_type.lower())
    if status_filter:
        query = query.filter(Document.status == status_filter.lower())

    total = query.count()
    items = (
        query.options(selectinload(Document.metadata_record))
        .order_by(Document.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return DocumentListResponse(
        items=[DocumentOut.model_validate(d) for d in items],
        total=total,
        page=page,
        page_size=page_size,
    )


def _get_owned_doc(db: Session, document_id: str, user_id: str, *, with_chunks: bool = False) -> Document:
    q = db.query(Document).options(selectinload(Document.metadata_record))
    if with_chunks:
        q = q.options(selectinload(Document.chunks))
    doc = q.filter(Document.id == document_id, Document.user_id == user_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    return doc


@router.get("/{document_id}")
def get_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    doc = _get_owned_doc(db, document_id, current_user.id)
    latest_job = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.document_id == doc.id)
        .order_by(ProcessingJob.started_at.desc())
        .first()
    )
    return {
        "document": DocumentOut.model_validate(doc),
        "latest_job": ProcessingJobOut.model_validate(latest_job) if latest_job else None,
    }


@router.get("/{document_id}/content", response_model=DocumentContentResponse)
def get_document_content(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentContentResponse:
    doc = _get_owned_doc(db, document_id, current_user.id, with_chunks=True)
    return DocumentContentResponse(
        document=DocumentOut.model_validate(doc),
        chunks=[DocumentChunkOut.model_validate(c) for c in doc.chunks],
        preview_url=f"/api/documents/{doc.id}/file",
    )


@router.get("/{document_id}/file")
def download_or_preview_file(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    doc = _get_owned_doc(db, document_id, current_user.id)
    path = ensure_within_directory(settings.uploads_dir, Path(doc.storage_path))
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stored file missing from disk.")
    ext = doc.file_type.lower()
    if ext in _SAFE_INLINE_MEDIA_TYPES:
        media_type = _SAFE_INLINE_MEDIA_TYPES[ext]
        disposition = f'inline; filename="{doc.filename}"'
    elif ext in _FORCE_PLAIN_EXTENSIONS:
        media_type = "text/plain; charset=utf-8"
        disposition = f'attachment; filename="{doc.filename}"'
    else:
        mime, _ = mimetypes.guess_type(doc.filename)
        media_type = mime or "application/octet-stream"
        disposition = f'attachment; filename="{doc.filename}"'
    return FileResponse(
        path=str(path),
        media_type=media_type,
        headers={
            "Content-Disposition": disposition,
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/{document_id}/reindex", response_model=DocumentOut)
async def reindex_document(
    document_id: str,
    background_tasks: BackgroundTasks,
    req: ReindexRequest = Body(default_factory=ReindexRequest),
    sync: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentOut:
    doc = _get_owned_doc(db, document_id, current_user.id)
    if doc.status in {"pending", "processing"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Document is already being processed. Please wait until it finishes before reindexing.",
        )
    next_size = req.chunk_size or doc.chunk_size
    next_overlap = req.chunk_overlap if req.chunk_overlap is not None else doc.chunk_overlap
    if next_overlap >= next_size:
        raise HTTPException(status_code=422, detail="chunk_overlap must be less than chunk_size.")

    if req.chunking_strategy:
        doc.chunking_strategy = req.chunking_strategy
    doc.chunk_size = next_size
    doc.chunk_overlap = next_overlap
    doc.status = "pending"
    job = ProcessingJob(document_id=doc.id, status="queued", stage="reindexing", progress=5)
    db.add(job)
    db.commit()
    db.refresh(doc)

    await _dispatch_ingestion(background_tasks, doc.id, job.id, sync=sync)
    db.refresh(doc)
    return DocumentOut.model_validate(doc)


@router.delete("/{document_id}")
def delete_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    doc = _get_owned_doc(db, document_id, current_user.id)
    storage_path = Path(doc.storage_path)
    filename = doc.filename

    # Delete authoritative SQL record first; only remove indexes & disk artifact once committed
    db.delete(doc)
    db.commit()

    vector_store.delete_document(document_id)
    bm25_store.delete_document(document_id)

    try:
        safe_path = ensure_within_directory(settings.uploads_dir, storage_path)
        if safe_path.exists():
            safe_path.unlink()
    except Exception as exc:
        logger.warning(f"Post-delete file cleanup warning for {storage_path}: {exc}")

    return {"deleted": True, "document_id": document_id, "filename": filename}
