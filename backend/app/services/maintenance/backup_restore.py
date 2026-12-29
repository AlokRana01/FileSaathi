from __future__ import annotations

import hashlib
import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.db.models import Document, DocumentChunk
from app.db.session import active_db_backend, engine
from app.services.rag.bm25_store import bm25_store
from app.services.rag.embeddings import embedding_service
from app.services.rag.vector_store import vector_store


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def create_backup(backup_dir: Optional[Path] = None, label: str = "manual") -> Dict[str, Any]:
    """
    Create a checksum-verified ZIP backup containing DB snapshot, Qdrant store,
    BM25 index, and uploaded source documents, enforcing backup retention count.
    """
    out_dir = backup_dir or settings.backups_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")
    safe_label = "".join(c if c.isalnum() or c in "-_" else "_" for c in label)[:32] or "manual"
    zip_path = out_dir / f"knowvia_backup_{ts}_{safe_label}.zip"
    tmp_zip = out_dir / f".{zip_path.name}.tmp"

    stage_dir = Path(tempfile.mkdtemp(prefix="filesaathi_bk_stage_"))
    try:
        checksums: Dict[str, str] = {}

        # 1. Database backup (hot SQLite backup or pg_dump)
        db_dir = stage_dir / "db"
        db_dir.mkdir(parents=True, exist_ok=True)
        url_str = engine.url.render_as_string(hide_password=False)
        if engine.dialect.name == "sqlite":
            src_db = Path(engine.url.database or str(settings.resolved_data_dir / "documind_local.db"))
            dst_db = db_dir / "database.sqlite3"
            if src_db.exists():
                with sqlite3.connect(str(src_db)) as src_conn, sqlite3.connect(str(dst_db)) as dst_conn:
                    src_conn.backup(dst_conn)
            else:
                dst_db.write_bytes(b"")
        else:
            pg_dump_bin = shutil.which("pg_dump")
            dst_dump = db_dir / "database.pgdump.sql"
            if not pg_dump_bin:
                raise RuntimeError("pg_dump binary not found on PATH for PostgreSQL backup.")
            res = subprocess.run([pg_dump_bin, url_str, "-f", str(dst_dump)], capture_output=True, text=True)
            if res.returncode != 0:
                raise RuntimeError(f"pg_dump failed: {res.stderr.strip()}")

        # 2. Vector store directory snapshot (skip temporary .lock file cleanly)
        qdrant_dst = stage_dir / "qdrant"
        if settings.qdrant_dir.exists():
            shutil.copytree(
                settings.qdrant_dir,
                qdrant_dst,
                ignore=shutil.ignore_patterns(".lock", "*.tmp"),
                dirs_exist_ok=True,
            )

        # 3. BM25 index
        bm25_dst = stage_dir / "bm25"
        if settings.bm25_dir.exists():
            shutil.copytree(
                settings.bm25_dir,
                bm25_dst,
                ignore=shutil.ignore_patterns("*.tmp"),
                dirs_exist_ok=True,
            )

        # 4. Uploaded source documents
        uploads_dst = stage_dir / "uploads"
        if settings.uploads_dir.exists():
            shutil.copytree(settings.uploads_dir, uploads_dst, dirs_exist_ok=True)

        # Compute checksums for every file in backup stage
        all_files = sorted(p for p in stage_dir.rglob("*") if p.is_file())
        for fpath in all_files:
            rel = fpath.relative_to(stage_dir).as_posix()
            checksums[rel] = _sha256_file(fpath)

        manifest = {
            "version": 1,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "database_backend": active_db_backend,
            "qdrant_mode": settings.QDRANT_MODE,
            "embedding_model": settings.EMBEDDING_MODEL,
            "files": checksums,
        }
        (stage_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

        with zipfile.ZipFile(tmp_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(stage_dir / "manifest.json", "manifest.json")
            for fpath in all_files:
                zf.write(fpath, fpath.relative_to(stage_dir).as_posix())

        os.replace(tmp_zip, zip_path)
        pruned = prune_old_backups(out_dir, keep=settings.BACKUP_RETENTION_COUNT)
        logger.info(f"Created verified backup at {zip_path} ({len(checksums)} files).")
        return {
            "backup_path": str(zip_path),
            "file_count": len(checksums),
            "size_bytes": zip_path.stat().st_size,
            "pruned_backups": pruned,
        }
    finally:
        if tmp_zip.exists():
            tmp_zip.unlink(missing_ok=True)
        shutil.rmtree(stage_dir, ignore_errors=True)


def prune_old_backups(backup_dir: Path, keep: int = 10) -> List[str]:
    keep = max(1, keep)
    backups = sorted(backup_dir.glob("knowvia_backup_*.zip"), key=lambda p: p.stat().st_mtime, reverse=True)
    removed: List[str] = []
    for stale in backups[keep:]:
        try:
            stale.unlink()
            removed.append(stale.name)
        except OSError:
            pass
    return removed


def verify_backup(backup_path: Path) -> Dict[str, Any]:
    if not backup_path.exists():
        raise FileNotFoundError(f"Backup archive not found: {backup_path}")
    with zipfile.ZipFile(backup_path, "r") as zf:
        bad = zf.testzip()
        if bad is not None:
            raise ValueError(f"Corrupted ZIP member in backup: {bad}")
        manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
        files = manifest.get("files") or {}
        for rel, expected_sha in files.items():
            actual_sha = hashlib.sha256(zf.read(rel)).hexdigest()
            if actual_sha != expected_sha:
                raise ValueError(f"Checksum mismatch for '{rel}': expected {expected_sha}, got {actual_sha}")
    return {"valid": True, "file_count": len(files), "manifest": manifest}


def restore_backup(backup_path: Path, target_data_dir: Optional[Path] = None) -> Dict[str, Any]:
    verification = verify_backup(backup_path)
    data_dir = target_data_dir or settings.resolved_data_dir

    # Release local DB / Qdrant handles cleanly only when restoring into the active directory
    if target_data_dir is None:
        try:
            if vector_store._client is not None:
                vector_store._client.close()
                vector_store._client = None
        except Exception:
            vector_store._client = None
        engine.dispose()

    stage_dir = Path(tempfile.mkdtemp(prefix="filesaathi_restore_"))
    try:
        with zipfile.ZipFile(backup_path, "r") as zf:
            zf.extractall(stage_dir)

        for folder in ("qdrant", "bm25", "uploads"):
            src = stage_dir / folder
            dst = data_dir / folder
            if dst.exists():
                shutil.rmtree(dst, ignore_errors=True)
            if src.exists():
                shutil.copytree(src, dst)
            else:
                dst.mkdir(parents=True, exist_ok=True)

        src_sqlite = stage_dir / "db" / "database.sqlite3"
        if src_sqlite.exists() and (target_data_dir is not None or engine.dialect.name == "sqlite"):
            dst_db = (
                (data_dir / "documind_local.db")
                if target_data_dir is not None
                else Path(engine.url.database or str(data_dir / "documind_local.db"))
            )
            dst_db.parent.mkdir(parents=True, exist_ok=True)
            if target_data_dir is None:
                for suffix in ("-wal", "-shm"):
                    side = Path(f"{dst_db}{suffix}")
                    if side.exists():
                        try:
                            side.unlink()
                        except OSError:
                            pass
            with sqlite3.connect(str(src_sqlite)) as src_conn, sqlite3.connect(str(dst_db)) as dst_conn:
                src_conn.backup(dst_conn)

        if target_data_dir is None:
            bm25_store._loaded = False
            bm25_store._index_path = settings.bm25_dir / "bm25_chunks.json"
        logger.info(f"Restored verified backup from {backup_path} into {data_dir}.")
        return {
            "restored": True,
            "data_dir": str(data_dir),
            "file_count": verification["file_count"],
        }
    finally:
        shutil.rmtree(stage_dir, ignore_errors=True)


def rebuild_indexes(db: Session) -> Dict[str, Any]:
    """
    Reconstruct Qdrant and BM25 indexes cleanly from authoritative SQL Document & DocumentChunk records.
    """
    vector_store.reset_collection()
    bm25_store.reset_store()

    docs = db.query(Document).filter(Document.status == "indexed").all()
    rebuilt_docs = 0
    rebuilt_chunks = 0

    for doc in docs:
        chunks = (
            db.query(DocumentChunk)
            .filter(DocumentChunk.document_id == doc.id)
            .order_by(DocumentChunk.chunk_index.asc())
            .all()
        )
        if not chunks:
            continue
        chunk_dicts = [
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
            for ch in chunks
        ]
        vecs = embedding_service.embed_texts([c["text"] for c in chunk_dicts])
        vector_store.upsert_chunks(
            document_id=doc.id,
            filename=doc.filename,
            file_type=doc.file_type,
            chunk_records=chunk_dicts,
            vectors=vecs,
        )
        bm25_store.upsert_document_chunks(
            document_id=doc.id,
            filename=doc.filename,
            file_type=doc.file_type,
            chunk_records=chunk_dicts,
        )
        rebuilt_docs += 1
        rebuilt_chunks += len(chunk_dicts)

    return {
        "rebuilt_documents": rebuilt_docs,
        "rebuilt_chunks": rebuilt_chunks,
        "embedding_model": embedding_service.active_model_id,
        "embedding_fallback": embedding_service.is_fallback,
    }
