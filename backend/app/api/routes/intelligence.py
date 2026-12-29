from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import case, func
from sqlalchemy.orm import Session, selectinload

from app.core.auth import get_current_user
from app.db.models import Conversation, Document, ProcessingJob, User
from app.db.session import get_db
from app.schemas.chat import ConversationOut
from app.schemas.document import DocumentOut, ProcessingJobOut
from app.schemas.intelligence import (
    CompareRequest,
    ExplainRequest,
    ExtractRequest,
    IntelligenceResponse,
    StudyRequest,
    SummarizeRequest,
)
from app.services.intelligence.intelligence_service import (
    ResourceNotFoundError,
    run_compare,
    run_explain,
    run_extract,
    run_study,
    run_summarize,
)

router = APIRouter(prefix="/intelligence", tags=["AI Document Intelligence"])


@router.get("/dashboard")
def get_dashboard_stats(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    total_docs, indexed_docs, failed_docs, total_pages, total_chunks, storage_bytes, total_words, total_tables = (
        db.query(
            func.count(Document.id),
            func.coalesce(func.sum(case((Document.status == "indexed", 1), else_=0)), 0),
            func.coalesce(func.sum(case((Document.status == "failed", 1), else_=0)), 0),
            func.coalesce(func.sum(Document.page_count), 0),
            func.coalesce(func.sum(Document.chunk_count), 0),
            func.coalesce(func.sum(Document.file_size), 0),
            func.coalesce(func.sum(Document.word_count), 0),
            func.coalesce(func.sum(Document.table_count), 0),
        )
        .filter(Document.user_id == current_user.id)
        .one()
    )
    processing_docs = max(0, int(total_docs) - int(indexed_docs) - int(failed_docs))
    recent_docs = (
        db.query(Document)
        .options(selectinload(Document.metadata_record))
        .filter(Document.user_id == current_user.id)
        .order_by(Document.created_at.desc())
        .limit(6)
        .all()
    )
    recent_convs = (
        db.query(Conversation)
        .filter(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc())
        .limit(5)
        .all()
    )
    return {
        "stats": {
            "total_documents": int(total_docs),
            "indexed_documents": int(indexed_docs),
            "processing_documents": processing_docs,
            "failed_documents": int(failed_docs),
            "total_pages": int(total_pages),
            "total_chunks": int(total_chunks),
            "storage_bytes": int(storage_bytes),
            "total_words": int(total_words),
            "total_tables": int(total_tables),
        },
        "recent_documents": [DocumentOut.model_validate(d) for d in recent_docs],
        "recent_conversations": [ConversationOut.model_validate(c) for c in recent_convs],
    }


@router.get("/analytics/{document_id}")
def get_document_analytics(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    doc = (
        db.query(Document)
        .options(selectinload(Document.metadata_record))
        .filter(Document.id == document_id, Document.user_id == current_user.id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    latest_job = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.document_id == doc.id)
        .order_by(ProcessingJob.started_at.desc())
        .first()
    )
    meta = doc.metadata_record
    return {
        "document": DocumentOut.model_validate(doc),
        "analytics": {
            "word_count": doc.word_count,
            "char_count": doc.char_count,
            "page_count": doc.page_count,
            "section_count": doc.section_count,
            "table_count": doc.table_count,
            "chunk_count": doc.chunk_count,
            "ocr_used": meta.ocr_used if meta else False,
            "sheets": meta.sheets if meta else [],
            "top_keywords": meta.top_keywords if meta else [],
            "topics": meta.topics if meta else [],
            "structure_outline": meta.structure_outline if meta else [],
            "extracted_tables": meta.extracted_tables if meta else [],
        },
        "processing_job": ProcessingJobOut.model_validate(latest_job) if latest_job else None,
    }


@router.post("/summarize", response_model=IntelligenceResponse)
async def summarize_documents(
    req: SummarizeRequest,
    current_user: User = Depends(get_current_user),
) -> IntelligenceResponse:
    try:
        return await run_summarize(current_user.id, req)
    except ResourceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/explain", response_model=IntelligenceResponse)
async def explain_document(
    req: ExplainRequest,
    current_user: User = Depends(get_current_user),
) -> IntelligenceResponse:
    try:
        return await run_explain(current_user.id, req)
    except ResourceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/extract", response_model=IntelligenceResponse)
async def extract_information(
    req: ExtractRequest,
    current_user: User = Depends(get_current_user),
) -> IntelligenceResponse:
    try:
        return await run_extract(current_user.id, req)
    except ResourceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/compare", response_model=IntelligenceResponse)
async def compare_documents(
    req: CompareRequest,
    current_user: User = Depends(get_current_user),
) -> IntelligenceResponse:
    try:
        return await run_compare(current_user.id, req)
    except ResourceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/study", response_model=IntelligenceResponse)
async def study_assistant(
    req: StudyRequest,
    current_user: User = Depends(get_current_user),
) -> IntelligenceResponse:
    try:
        return await run_study(current_user.id, req)
    except ResourceNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
