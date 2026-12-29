from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.core.logging import job_id_ctx, logger
from app.db.models import Document, DocumentChunk, DocumentMetadata, ProcessingJob
from app.db.session import SessionLocal
from app.services.ingestion.analytics_helper import compute_keywords_and_topics
from app.services.ingestion.chunker import chunk_extracted_document
from app.services.ingestion.extractors import extract_document
from app.services.rag.bm25_store import bm25_store
from app.services.rag.embeddings import embedding_service
from app.services.rag.vector_store import vector_store


def _update_job(db: Session, job_id: str, status: str, stage: str, progress: int, error: str | None = None) -> None:
    job = db.get(ProcessingJob, job_id)
    if not job:
        return
    job.status = status
    job.stage = stage
    job.progress = progress
    job.error_message = error
    if status in {"completed", "failed"}:
        job.completed_at = datetime.now(timezone.utc)
    db.commit()


def process_document_pipeline(document_id: str, job_id: str) -> None:
    """
    Runs the extraction, chunking, embedding, indexing, verification, and atomic DB commit pipeline.
    Prior valid SQL chunks and Qdrant/BM25 indexes remain intact if preparation or verification fails.
    """
    token = job_id_ctx.set(job_id)
    had_valid_index = False
    qdrant_updated = False
    bm25_updated = False
    try:
        # Phase A: Short-lived read/claim transaction
        with SessionLocal() as db:
            doc = db.get(Document, document_id)
            if not doc:
                return
            file_path = Path(doc.storage_path)
            file_type = doc.file_type
            filename = doc.filename
            strategy = doc.chunking_strategy
            chunk_size = doc.chunk_size
            chunk_overlap = doc.chunk_overlap
            had_valid_index = (doc.chunk_count or 0) > 0 and db.query(DocumentChunk).filter(
                DocumentChunk.document_id == doc.id
            ).count() > 0

            doc.status = "processing"
            doc.error_message = None
            job = db.get(ProcessingJob, job_id)
            if job:
                job.status = "running"
                job.stage = "extracting_content"
                job.progress = 20
                job.attempt_count = int(job.attempt_count or 0) + 1
            db.commit()

        # Phase B: CPU/IO/ML work outside any open DB transaction
        extracted = extract_document(file_path, file_type)
        full_text = extracted.full_text
        if not full_text:
            raise ValueError("No readable text could be extracted from this document.")

        with SessionLocal() as db:
            _update_job(db, job_id, "running", "chunking_document", 45)

        chunks = chunk_extracted_document(
            extracted,
            strategy=strategy,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
        )
        if not chunks:
            raise ValueError("Document extraction produced zero text chunks.")

        chunk_dicts: List[Dict[str, Any]] = []
        for ch in chunks:
            chunk_dicts.append(
                {
                    "id": str(uuid.uuid4()),
                    "chunk_index": ch.chunk_index,
                    "text": ch.text,
                    "page_number": ch.page_number,
                    "slide_number": ch.slide_number,
                    "sheet_name": ch.sheet_name,
                    "row_range": ch.row_range,
                    "section_heading": ch.section_heading,
                    "char_start": ch.char_start,
                    "char_end": ch.char_end,
                    "token_count": ch.token_count,
                }
            )

        with SessionLocal() as db:
            _update_job(db, job_id, "running", "generating_embeddings", 65)

        vectors = embedding_service.embed_texts([c["text"] for c in chunk_dicts])
        top_keywords, topics = compute_keywords_and_topics(full_text, extracted.structure_outline)

        # Phase C: Stage/update Qdrant & BM25 (vector_store stages upsert before deleting stale points)
        with SessionLocal() as db:
            _update_job(db, job_id, "running", "indexing_vectors_and_bm25", 82)

        vector_store.upsert_chunks(
            document_id=document_id,
            filename=filename,
            file_type=file_type,
            chunk_records=chunk_dicts,
            vectors=vectors,
        )
        qdrant_updated = True
        bm25_store.upsert_document_chunks(
            document_id=document_id,
            filename=filename,
            file_type=file_type,
            chunk_records=chunk_dicts,
        )
        bm25_updated = True

        qdrant_count = vector_store.count_document_points(document_id)
        bm25_count = bm25_store.count_document_chunks(document_id)
        expected_count = len(chunk_dicts)
        if qdrant_count != expected_count or bm25_count != expected_count:
            raise RuntimeError(
                f"Index verification mismatch: expected={expected_count}, qdrant={qdrant_count}, bm25={bm25_count}"
            )

        # Phase D: Single atomic SQL commit replacing chunks & committing indexed status
        with SessionLocal() as db:
            doc = db.get(Document, document_id)
            if not doc:
                # Document was deleted concurrently mid-indexing; clean up orphaned vectors
                vector_store.delete_document(document_id)
                bm25_store.delete_document(document_id)
                return

            db.query(DocumentChunk).filter(DocumentChunk.document_id == doc.id).delete()
            for ch_dict in chunk_dicts:
                db.add(
                    DocumentChunk(
                        id=ch_dict["id"],
                        document_id=doc.id,
                        chunk_index=ch_dict["chunk_index"],
                        text=ch_dict["text"],
                        page_number=ch_dict["page_number"],
                        slide_number=ch_dict["slide_number"],
                        sheet_name=ch_dict["sheet_name"],
                        row_range=ch_dict["row_range"],
                        section_heading=ch_dict["section_heading"],
                        char_start=ch_dict["char_start"],
                        char_end=ch_dict["char_end"],
                        token_count=ch_dict["token_count"],
                    )
                )

            doc.page_count = extracted.page_count
            doc.word_count = len(full_text.split())
            doc.char_count = len(full_text)
            doc.section_count = extracted.section_count
            doc.table_count = extracted.table_count
            doc.chunk_count = expected_count
            doc.status = "indexed"
            doc.error_message = None

            meta = doc.metadata_record
            if meta is None:
                meta = DocumentMetadata(document_id=doc.id)
                db.add(meta)
            meta.title = extracted.title or doc.filename
            meta.author = extracted.author
            meta.ocr_used = extracted.ocr_used
            meta.sheets = extracted.sheets
            meta.top_keywords = top_keywords
            meta.topics = topics
            meta.structure_outline = extracted.structure_outline
            meta.extracted_tables = extracted.extracted_tables[:25]
            meta.extra_meta = extracted.extra_meta

            job = db.get(ProcessingJob, job_id)
            if job:
                job.status = "completed"
                job.stage = "indexed"
                job.progress = 100
                job.error_message = None
                job.completed_at = datetime.now(timezone.utc)

            db.commit()
            logger.info(f"Document {doc.id} ({doc.filename}) indexed successfully ({expected_count} chunks).")
    except Exception as exc:
        logger.exception(f"Document processing failed for {document_id}: {exc}")
        with SessionLocal() as db:
            doc = db.get(Document, document_id)
            if doc:
                if had_valid_index and not qdrant_updated and not bm25_updated:
                    # Previous valid SQL + Qdrant/BM25 index was never modified; restore indexed state cleanly
                    doc.status = "indexed"
                elif had_valid_index:
                    # Roll back partial vector/BM25 update from authoritative SQL DocumentChunks
                    old_chunks = (
                        db.query(DocumentChunk)
                        .filter(DocumentChunk.document_id == doc.id)
                        .order_by(DocumentChunk.chunk_index.asc())
                        .all()
                    )
                    if old_chunks:
                        try:
                            old_dicts = [
                                {
                                    "id": ch.id,
                                    "chunk_index": ch.chunk_index,
                                    "text": ch.text,
                                    "page_number": ch.page_number,
                                    "slide_number": ch.slide_number,
                                    "sheet_name": ch.sheet_name,
                                    "row_range": ch.row_range,
                                    "section_heading": ch.section_heading,
                                    "char_start": ch.char_start,
                                    "char_end": ch.char_end,
                                }
                                for ch in old_chunks
                            ]
                            old_vecs = embedding_service.embed_texts([c["text"] for c in old_dicts])
                            vector_store.upsert_chunks(doc.id, doc.filename, doc.file_type, old_dicts, old_vecs)
                            bm25_store.upsert_document_chunks(doc.id, doc.filename, doc.file_type, old_dicts)
                            doc.status = "indexed"
                        except Exception as rb_exc:
                            logger.exception(f"Rollback failed for document {doc.id}: {rb_exc}")
                            doc.status = "failed"
                            doc.error_message = f"{str(exc)[:600]} | Rollback failed: {str(rb_exc)[:350]}"
                    else:
                        doc.status = "failed"
                else:
                    doc.status = "failed"
                if not doc.error_message:
                    doc.error_message = str(exc)[:1000]
            job = db.get(ProcessingJob, job_id)
            if job:
                job.status = "failed"
                job.stage = "failed"
                job.progress = 100
                job.error_message = str(exc)[:1000]
                job.completed_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        job_id_ctx.reset(token)


def recover_stuck_jobs(max_age_seconds: int = 0, re_run_sync: bool = False) -> Dict[str, Any]:
    """
    Detect interrupted/crashed 'pending'/'processing' jobs.
    If file exists and attempt_count < max_attempts, marks retryable or optionally re-runs immediately;
    otherwise marks failed cleanly with recovery guidance.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=max_age_seconds)
    recovered_ids: List[str] = []
    failed_ids: List[str] = []

    with SessionLocal() as db:
        stuck_jobs = (
            db.query(ProcessingJob)
            .filter(ProcessingJob.status.in_(["queued", "running"]))
            .all()
        )
        for job in stuck_jobs:
            started = job.started_at
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            if max_age_seconds > 0 and started > cutoff:
                continue

            doc = db.get(Document, job.document_id)
            if doc and Path(doc.storage_path).exists() and int(job.attempt_count or 0) < int(job.max_attempts or 3):
                job.status = "queued"
                job.stage = "recovered_pending_retry"
                job.error_message = "Recovered from interrupted worker state."
                doc.status = "pending"
                recovered_ids.append(job.id)
            else:
                reason = "Interrupted job exceeded retry limit or missing source file."
                job.status = "failed"
                job.stage = "failed"
                job.progress = 100
                job.error_message = reason
                job.completed_at = datetime.now(timezone.utc)
                if doc:
                    doc.status = "failed"
                    doc.error_message = reason
                failed_ids.append(job.id)
        db.commit()

    if re_run_sync and recovered_ids:
        dispatch_recovered_jobs(recovered_ids)

    return {"recovered_jobs": recovered_ids, "failed_jobs": failed_ids}


def dispatch_recovered_jobs(job_ids: List[str]) -> None:
    """Re-run recovered ingestion jobs sequentially in order."""
    if not job_ids:
        return
    with SessionLocal() as db:
        pairs = [
            (j.document_id, j.id)
            for j in db.query(ProcessingJob).filter(ProcessingJob.id.in_(job_ids)).all()
        ]
    for doc_id, jid in pairs:
        try:
            process_document_pipeline(doc_id, jid)
        except Exception as exc:
            logger.exception(f"Recovered job {jid} for document {doc_id} failed: {exc}")
