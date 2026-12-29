from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import settings
from app.db.models import User, UserSetting
from app.db.session import active_db_backend, get_db
from app.schemas.settings import SettingsOut, SettingsUpdate
from app.services.ingestion.ocr import is_ocr_available
from app.services.llm.provider import llm_provider
from app.services.rag.vector_store import vector_store

router = APIRouter(prefix="/settings", tags=["System Settings"])


def _get_or_create_settings(db: Session, user_id: str) -> UserSetting:
    pref = db.query(UserSetting).filter(UserSetting.user_id == user_id).first()
    if not pref:
        pref = UserSetting(user_id=user_id)
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return pref


def _serialize(pref: UserSetting) -> SettingsOut:
    active_prov, _ = llm_provider.resolve_provider(pref.llm_provider, pref.llm_model or None)
    return SettingsOut(
        llm_provider=pref.llm_provider,
        llm_model=pref.llm_model,
        retrieval_top_k=pref.retrieval_top_k,
        similarity_threshold=pref.similarity_threshold,
        hybrid_alpha=pref.hybrid_alpha,
        reranker_enabled=pref.reranker_enabled,
        chunking_strategy=pref.chunking_strategy,
        chunk_size=pref.chunk_size,
        chunk_overlap=pref.chunk_overlap,
        providers=llm_provider.get_provider_statuses(),
        active_provider=active_prov,
        ocr_available=is_ocr_available(),
        database_backend=active_db_backend,
        qdrant_mode=vector_store.active_mode,
        celery_enabled=settings.USE_CELERY,
    )


@router.get("", response_model=SettingsOut)
def get_settings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettingsOut:
    pref = _get_or_create_settings(db, current_user.id)
    return _serialize(pref)


@router.put("", response_model=SettingsOut)
def update_settings(
    req: SettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettingsOut:
    pref = _get_or_create_settings(db, current_user.id)
    updates = req.model_dump(exclude_unset=True)
    new_size = updates.get("chunk_size", pref.chunk_size)
    new_overlap = updates.get("chunk_overlap", pref.chunk_overlap)
    if new_overlap >= new_size:
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail="chunk_overlap must be less than chunk_size.")
    for field, val in updates.items():
        setattr(pref, field, val)
    db.commit()
    db.refresh(pref)
    return _serialize(pref)
