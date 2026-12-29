from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, require_admin
from app.core.config import settings
from app.db.models import User
from app.db.session import active_db_backend, get_db
from app.services.ingestion.ocr import is_ocr_available
from app.services.llm.provider import llm_provider
from app.services.maintenance.backup_restore import create_backup, rebuild_indexes
from app.services.rag.embeddings import embedding_service
from app.services.rag.reranker import reranker_service
from app.services.rag.vector_store import vector_store

router = APIRouter(prefix="/health", tags=["System Health"])


@router.get("")
def health_check() -> dict:
    """Minimal unauthenticated liveness endpoint — avoids leaking stack internals or triggering heavy ML loads."""
    return {
        "status": "ok",
        "app": settings.APP_NAME,
    }


@router.get("/details")
def health_details(current_user: User = Depends(get_current_user)) -> dict:
    """Authenticated operational diagnostics."""
    active_prov, active_model = llm_provider.resolve_provider()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "database_backend": active_db_backend,
        "qdrant_mode": vector_store.backend_label(),
        "vector_manifest": vector_store.get_manifest(),
        "ocr_available": is_ocr_available(),
        "embedding_model": settings.EMBEDDING_MODEL,
        "embedding_loaded": embedding_service._init_attempted,
        "embedding_fallback": embedding_service.is_fallback,
        "reranker_enabled": settings.RERANKER_ENABLED,
        "reranker_model": settings.RERANKER_MODEL,
        "reranker_loaded": reranker_service._init_attempted,
        "reranker_fallback": reranker_service.is_fallback,
        "active_llm_provider": active_prov,
        "active_llm_model": active_model,
    }


@router.post("/maintenance/backup")
def trigger_backup(admin_user: User = Depends(require_admin)) -> dict:
    return create_backup(label=f"api_{admin_user.id[:8]}")


@router.post("/maintenance/rebuild-indexes")
def trigger_rebuild(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return rebuild_indexes(db)
