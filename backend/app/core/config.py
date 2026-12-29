from __future__ import annotations

from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]
ENV_PATH = ROOT_DIR / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_PATH) if ENV_PATH.exists() else None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "FileSaathi"
    APP_ENV: str = "development"  # development | test | production
    DEBUG: bool = False
    API_HOST: str = "127.0.0.1"
    API_PORT: int = 8000
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    SECRET_KEY: str = "local-dev-secret-key-change-me-please-32bytes"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"
    EXPOSE_DOCS: bool = True
    TRUST_PROXY_HEADERS: bool = False
    MAX_UPLOAD_SIZE_MB: int = 50
    MAX_UPLOAD_FILES: int = 20
    MAX_UNCOMPRESSED_ARCHIVE_MB: int = 100
    MAX_ARCHIVE_FILES: int = 1000
    MAX_PDF_PAGES: int = 500
    MAX_PDF_RENDER_PIXELS: int = 16_000_000
    DATA_DIR: str = "./data"
    BACKUP_RETENTION_COUNT: int = 10

    # Database
    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/documind"
    DATABASE_FALLBACK_SQLITE: bool = True
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20
    DB_POOL_RECYCLE_SECONDS: int = 1800

    # Qdrant
    QDRANT_MODE: str = "local"  # local | server
    QDRANT_URL: str = "http://localhost:6333"
    QDRANT_COLLECTION: str = "documind_chunks"
    QDRANT_VECTOR_VERSION: int = 1

    # Embeddings & Reranker
    EMBEDDING_MODEL: str = "BAAI/bge-small-en-v1.5"
    EMBEDDING_FALLBACK_HASH: bool = False
    MODEL_ALLOW_REMOTE_DOWNLOAD: bool = False
    MODEL_PRELOAD_ON_STARTUP: bool = False
    RERANKER_ENABLED: bool = True
    RERANKER_MODEL: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"
    NLI_VERIFIER_ENABLED: bool = True
    NLI_MODEL: str = "cross-encoder/nli-deberta-v3-small"
    DEFAULT_CHUNKING_STRATEGY: str = "structure_aware"
    DEFAULT_CHUNK_SIZE: int = 700
    DEFAULT_CHUNK_OVERLAP: int = 120

    # LLM Providers
    LLM_PROVIDER: str = "auto"  # auto | openai | gemini | groq | anthropic | ollama | extractive
    LLM_TEMPERATURE: float = 0.1
    LLM_MAX_TOKENS: int = 2048

    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"

    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama-3.3-70b-versatile"

    NVIDIA_API_KEY: str = ""
    NVIDIA_MODEL: str = "meta/llama-3.1-70b-instruct"

    ANTHROPIC_API_KEY: str = ""
    ANTHROPIC_MODEL: str = "claude-3-5-sonnet-latest"

    OLLAMA_BASE_URL: str = "http://localhost:11434/v1"
    OLLAMA_MODEL: str = "llama3.1"

    # OCR
    TESSERACT_CMD: str = ""
    OCR_LANGUAGES: str = "eng"

    # Optional Celery / Redis
    USE_CELERY: bool = False
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/1"

    # Security / Rate Limit
    RATE_LIMIT_PER_MINUTE: int = 120

    @property
    def is_production(self) -> bool:
        return self.APP_ENV.strip().lower() == "production"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def backups_dir(self) -> Path:
        p = self.resolved_data_dir / "backups"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_data_dir(self) -> Path:
        p = Path(self.DATA_DIR)
        if not p.is_absolute():
            p = ROOT_DIR / p
        p.mkdir(parents=True, exist_ok=True)
        for sub in ("uploads", "exports", "qdrant", "bm25", "logs"):
            (p / sub).mkdir(parents=True, exist_ok=True)
        return p

    @property
    def uploads_dir(self) -> Path:
        return self.resolved_data_dir / "uploads"

    @property
    def exports_dir(self) -> Path:
        return self.resolved_data_dir / "exports"

    @property
    def qdrant_dir(self) -> Path:
        return self.resolved_data_dir / "qdrant"

    @property
    def bm25_dir(self) -> Path:
        return self.resolved_data_dir / "bm25"

    def configured_secrets(self) -> List[str]:
        return [
            s
            for s in (
                self.OPENAI_API_KEY,
                self.GEMINI_API_KEY,
                self.GROQ_API_KEY,
                self.NVIDIA_API_KEY,
                self.ANTHROPIC_API_KEY,
                self.SECRET_KEY,
            )
            if s and len(s) > 8
        ]


settings = Settings()
