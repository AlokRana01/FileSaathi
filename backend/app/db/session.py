from __future__ import annotations

from pathlib import Path
from typing import Generator

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.logging import logger


active_db_backend: str = "postgresql"
engine: Engine


def _build_engine() -> tuple[Engine, str]:
    db_url = settings.DATABASE_URL
    if db_url.startswith("sqlite"):
        eng = create_engine(db_url, connect_args={"check_same_thread": False}, future=True)
        _enable_sqlite_pragmas(eng)
        return eng, "sqlite"

    try:
        connect_args = {"connect_timeout": 2} if db_url.startswith("postgresql") else {}
        eng = create_engine(
            db_url,
            pool_pre_ping=True,
            pool_size=settings.DB_POOL_SIZE,
            max_overflow=settings.DB_MAX_OVERFLOW,
            pool_recycle=settings.DB_POOL_RECYCLE_SECONDS,
            connect_args=connect_args,
            future=True,
        )
        with eng.connect() as conn:
            conn.execute(text("SELECT 1"))
        return eng, "postgresql"
    except Exception as exc:
        if settings.is_production or not settings.DATABASE_FALLBACK_SQLITE:
            raise RuntimeError(
                f"PostgreSQL connection failed ({exc}). "
                "Silent fallback to SQLite is disabled when APP_ENV=production or DATABASE_FALLBACK_SQLITE=false."
            ) from exc
        sqlite_path = settings.resolved_data_dir / "documind_local.db"
        fallback_url = f"sqlite:///{sqlite_path.as_posix()}"
        logger.warning(
            f"PostgreSQL unavailable ({exc}). Using local SQLite development fallback at {sqlite_path}. "
            "Set DATABASE_URL to PostgreSQL for production deployment."
        )
        eng = create_engine(fallback_url, connect_args={"check_same_thread": False}, future=True)
        _enable_sqlite_pragmas(eng)
        return eng, "sqlite_fallback"


def _enable_sqlite_pragmas(eng: Engine) -> None:
    @event.listens_for(eng, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):  # type: ignore[no-untyped-def]
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA busy_timeout=15000")
        cursor.close()


engine, active_db_backend = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def run_alembic_migrations() -> None:
    """Apply Alembic migrations as the authoritative schema source of truth."""
    backend_root = Path(__file__).resolve().parents[2]
    alembic_ini = backend_root / "alembic.ini"
    cfg = Config(str(alembic_ini))
    cfg.set_main_option("script_location", str(backend_root / "alembic"))
    url_str = engine.url.render_as_string(hide_password=False).replace("%", "%%")
    cfg.set_main_option("sqlalchemy.url", url_str)

    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        tables = set(inspect(conn).get_table_names())
        if "users" in tables and "alembic_version" not in tables:
            command.stamp(cfg, "0001_initial_schema")
        command.upgrade(cfg, "head")


def init_db() -> None:
    run_alembic_migrations()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
