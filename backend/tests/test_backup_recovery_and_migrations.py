from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import sanitize_filename, validate_upload_bytes
from app.db.models import Document, ProcessingJob
from app.db.session import SessionLocal
from app.main import _validate_production_config
from app.services.ingestion.pipeline import recover_stuck_jobs
from app.services.maintenance.backup_restore import (
    create_backup,
    rebuild_indexes,
    restore_backup,
    verify_backup,
)
from app.services.rag.bm25_store import bm25_store
from app.services.rag.vector_store import vector_store


def test_zip_bomb_spoof_nul_bytes_and_long_filename_security() -> None:
    # 1. Valid DOCX signature (PK) missing word/document.xml rejected
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("random.txt", "not a docx")
    with pytest.raises(ValueError, match="does not match expected"):
        validate_upload_bytes("fake.docx", buf.getvalue(), settings.MAX_UPLOAD_SIZE_MB)

    # 2. Zip bomb exceeding MAX_UNCOMPRESSED_ARCHIVE_MB rejected early
    orig_max_mb = settings.MAX_UNCOMPRESSED_ARCHIVE_MB
    try:
        settings.MAX_UNCOMPRESSED_ARCHIVE_MB = 1
        bomb_buf = io.BytesIO()
        with zipfile.ZipFile(bomb_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("word/document.xml", "<w:document/>" + ("A" * (1_300_000)))
        with pytest.raises(ValueError, match="Archive uncompressed size exceeds"):
            validate_upload_bytes("bomb.docx", bomb_buf.getvalue(), settings.MAX_UPLOAD_SIZE_MB)
    finally:
        settings.MAX_UNCOMPRESSED_ARCHIVE_MB = orig_max_mb

    # 3. NUL bytes in text files rejected
    with pytest.raises(ValueError, match="null bytes"):
        validate_upload_bytes("payload.txt", b"hello\x00world", settings.MAX_UPLOAD_SIZE_MB)

    # 4. >255 char filenames capped safely while preserving extension
    long_name = ("A" * 300) + ".docx"
    safe = sanitize_filename(long_name)
    assert len(safe) <= 255
    assert safe.endswith(".docx")


def test_failed_reindex_preserves_prior_index_and_stuck_job_recovery(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("atomic.md", b"# AtomicDoc\nOriginal validated content stays indexed on failure.", "text/markdown"))],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    doc_id = up.json()["uploaded"][0]["document"]["id"]
    orig_chunks = vector_store.count_document_points(doc_id)
    assert orig_chunks >= 1

    # Simulate failure mid-re-index inside vector_store.upsert_chunks
    def _boom(*args, **kwargs):
        raise RuntimeError("Simulated Qdrant write outage")

    monkeypatch.setattr(vector_store, "upsert_chunks", _boom)
    reidx = client.post(f"/api/documents/{doc_id}/reindex?sync=true", json={})
    assert reidx.status_code == 200

    # Prior valid SQL chunks, Qdrant points, and BM25 records must remain intact & document stays indexed
    after_doc = client.get(f"/api/documents/{doc_id}").json()
    assert after_doc["document"]["status"] == "indexed"
    assert vector_store.count_document_points(doc_id) == orig_chunks
    assert bm25_store.count_document_chunks(doc_id) == orig_chunks

    # Stuck job recovery test: simulate an interrupted running job and missing file failure
    with SessionLocal() as db:
        job = ProcessingJob(document_id=doc_id, status="running", stage="extracting", progress=40, attempt_count=0)
        db.add(job)
        doc = db.get(Document, doc_id)
        doc.status = "processing"
        db.commit()
        stuck_job_id = job.id

    rec = recover_stuck_jobs(max_age_seconds=0, re_run_sync=False)
    assert stuck_job_id in rec["recovered_jobs"]
    with SessionLocal() as db:
        j_after = db.get(ProcessingJob, stuck_job_id)
        d_after = db.get(Document, doc_id)
        assert j_after.status == "queued"
        assert d_after.status == "pending"

        # Exceed retry limit -> marked failed cleanly
        j_after.status = "running"
        j_after.attempt_count = j_after.max_attempts
        db.commit()

    rec_fail = recover_stuck_jobs(max_age_seconds=0, re_run_sync=False)
    assert stuck_job_id in rec_fail["failed_jobs"]

    assert client.delete(f"/api/documents/{doc_id}").status_code == 200


def test_backup_verify_tamper_detection_restore_and_rebuild_indexes(client: TestClient, tmp_path: Path) -> None:
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("bk_doc.md", b"# Recovery Policy\nZero trust snapshots verify SHA-256 hashes.", "text/markdown"))],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    doc_id = up.json()["uploaded"][0]["document"]["id"]

    backup_dir = tmp_path / "backups"
    res = create_backup(backup_dir=backup_dir, label="pytest")
    bk_path = Path(res["backup_path"])
    assert bk_path.exists()

    ver = verify_backup(bk_path)
    assert ver["valid"] is True and ver["file_count"] >= 2

    # Detect tampered checksum inside backup archive
    tampered_zip = tmp_path / "tampered.zip"
    with zipfile.ZipFile(bk_path, "r") as zin, zipfile.ZipFile(tampered_zip, "w") as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == "manifest.json":
                manifest = json.loads(data.decode("utf-8"))
                first_key = next(iter(manifest["files"]))
                manifest["files"][first_key] = "0" * 64
                data = json.dumps(manifest).encode("utf-8")
            zout.writestr(item, data)
    with pytest.raises(ValueError, match="Checksum mismatch"):
        verify_backup(tampered_zip)

    # Wipe vector & BM25 indexes and verify rebuild_indexes reconstructs from SQL chunks
    vector_store.reset_collection()
    bm25_store.reset_store()
    assert vector_store.count_document_points(doc_id) == 0
    assert bm25_store.count_document_chunks(doc_id) == 0

    with SessionLocal() as db:
        rebuilt = rebuild_indexes(db)
    assert rebuilt["rebuilt_documents"] >= 1
    assert vector_store.count_document_points(doc_id) >= 1
    assert bm25_store.count_document_chunks(doc_id) >= 1

    # Restore verified backup into isolated target_data_dir (never mutating active session paths)
    restore_target = tmp_path / "restored_data"
    restored = restore_backup(bk_path, target_data_dir=restore_target)
    assert restored["restored"] is True
    assert (restore_target / "uploads").exists()

    assert client.delete(f"/api/documents/{doc_id}").status_code == 200


def test_production_config_validation_rejects_insecure_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "SECRET_KEY", "short-change-me")
    monkeypatch.setattr(settings, "DEBUG", True)
    monkeypatch.setattr(settings, "DATABASE_FALLBACK_SQLITE", True)
    monkeypatch.setattr(settings, "QDRANT_MODE", "local")
    monkeypatch.setattr(settings, "CORS_ORIGINS", "*")
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)

    with pytest.raises(RuntimeError) as exc_info:
        _validate_production_config()
    msg = str(exc_info.value)
    assert "SECRET_KEY" in msg
    assert "DEBUG" in msg
    assert "PostgreSQL" in msg
    assert "QDRANT_MODE=server" in msg
    assert "CORS_ORIGINS" in msg
    assert "COOKIE_SECURE=true" in msg


def test_startup_recovery_dispatches_recovered_jobs(client: TestClient) -> None:
    """Issue F: Interrupted jobs recovered during lifespan startup must be re-dispatched, not left pending."""
    import asyncio
    import time
    from app.main import app, lifespan

    up = client.post(
        "/api/documents/upload",
        files=[("files", ("recover_me.md", b"# Recovery\nThis document must finish indexing after restart.", "text/markdown"))],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    doc_id = up.json()["uploaded"][0]["document"]["id"]

    with SessionLocal() as db:
        doc = db.get(Document, doc_id)
        doc.status = "processing"
        job = ProcessingJob(document_id=doc_id, status="running", stage="extracting", progress=30, attempt_count=0)
        db.add(job)
        db.commit()
        stuck_id = job.id

    async def _restart() -> None:
        async with lifespan(app):
            # Allow background threadpool recovery task to run
            for _ in range(40):
                with SessionLocal() as db:
                    j = db.get(ProcessingJob, stuck_id)
                    if j and j.status in {"completed", "failed"}:
                        break
                await asyncio.sleep(0.25)

    asyncio.run(_restart())
    time.sleep(0.05)

    with SessionLocal() as db:
        j_after = db.get(ProcessingJob, stuck_id)
        d_after = db.get(Document, doc_id)
        assert j_after.status == "completed", f"Recovered job left in status={j_after.status!r} stage={j_after.stage!r}"
        assert d_after.status == "indexed"

    assert client.delete(f"/api/documents/{doc_id}").status_code == 200


def test_concurrent_reindex_rejected_while_processing(client: TestClient) -> None:
    """Issue N: Reindexing a document already in 'processing' status must return 409 Conflict."""
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("busy_doc.md", b"# Busy\nContent.", "text/markdown"))],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    doc_id = up.json()["uploaded"][0]["document"]["id"]
    with SessionLocal() as db:
        doc = db.get(Document, doc_id)
        doc.status = "processing"
        db.commit()

    res = client.post(f"/api/documents/{doc_id}/reindex", json={})
    assert res.status_code == 409
    assert "already" in res.json()["detail"].lower()

    assert client.delete(f"/api/documents/{doc_id}").status_code == 200
