from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.security import ensure_within_directory
from app.db.models import ExportHistory, User
from app.db.session import get_db
from app.schemas.intelligence import ExportRequest
from app.services.intelligence.exporter import generate_export_file

router = APIRouter(prefix="/exports", tags=["Export Center"])


@router.post("/generate")
def create_export(
    req: ExportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    try:
        rec = generate_export_file(db, req, user_id=current_user.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {
        "id": rec.id,
        "title": rec.title,
        "export_type": rec.export_type,
        "format": rec.format,
        "file_size": rec.file_size,
        "download_url": f"/api/exports/{rec.id}/download",
        "created_at": rec.created_at,
    }


@router.get("/history")
def list_exports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = (
        db.query(ExportHistory)
        .filter(ExportHistory.user_id == current_user.id)
        .order_by(ExportHistory.created_at.desc())
        .limit(25)
        .all()
    )
    return [
        {
            "id": r.id,
            "title": r.title,
            "export_type": r.export_type,
            "format": r.format,
            "file_size": r.file_size,
            "download_url": f"/api/exports/{r.id}/download",
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/{export_id}/download")
def download_export(
    export_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    rec = (
        db.query(ExportHistory)
        .filter(ExportHistory.id == export_id, ExportHistory.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Export record not found.")
    path = ensure_within_directory(settings.exports_dir, Path(rec.file_path))
    if not path.exists():
        raise HTTPException(status_code=404, detail="Exported file no longer exists on disk.")
    return FileResponse(
        path=str(path),
        filename=path.name,
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{export_id}")
def delete_export(
    export_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    rec = (
        db.query(ExportHistory)
        .filter(ExportHistory.id == export_id, ExportHistory.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Export record not found.")
    file_path = Path(rec.file_path)
    db.delete(rec)
    db.commit()
    try:
        safe = ensure_within_directory(settings.exports_dir, file_path)
        if safe.exists():
            safe.unlink()
    except Exception:
        pass
    return {"deleted": True, "export_id": export_id}
