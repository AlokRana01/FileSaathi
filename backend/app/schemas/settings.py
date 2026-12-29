from __future__ import annotations

import re
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator, model_validator


_ALLOWED_PROVIDERS = {"auto", "openai", "gemini", "groq", "nvidia", "anthropic", "ollama", "extractive"}
_ALLOWED_STRATEGIES = {"structure_aware", "recursive", "fixed_size", "heading_based", "semantic"}
_MODEL_NAME_RE = re.compile(r"^[A-Za-z0-9._:/-]{1,120}$")


class ProviderStatus(BaseModel):
    name: str
    configured: bool
    model: str
    requires_api_key: bool
    env_var: Optional[str] = None


class SettingsOut(BaseModel):
    llm_provider: str
    llm_model: str
    retrieval_top_k: int
    similarity_threshold: float
    hybrid_alpha: float
    reranker_enabled: bool
    chunking_strategy: str
    chunk_size: int
    chunk_overlap: int
    providers: List[ProviderStatus]
    active_provider: str
    ocr_available: bool
    database_backend: str
    qdrant_mode: str
    celery_enabled: bool


class SettingsUpdate(BaseModel):
    llm_provider: Optional[str] = None
    llm_model: Optional[str] = None
    retrieval_top_k: Optional[int] = Field(default=None, ge=1, le=20)
    similarity_threshold: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    hybrid_alpha: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    reranker_enabled: Optional[bool] = None
    chunking_strategy: Optional[Literal["structure_aware", "recursive", "fixed_size", "heading_based", "semantic"]] = None
    chunk_size: Optional[int] = Field(default=None, ge=150, le=3000)
    chunk_overlap: Optional[int] = Field(default=None, ge=0, le=600)

    @model_validator(mode="after")
    def validate_chunk_bounds(self) -> "SettingsUpdate":
        if self.chunk_size is not None and self.chunk_overlap is not None and self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be less than chunk_size.")
        return self

    @field_validator("llm_provider")
    @classmethod
    def validate_provider(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip().lower()
        if cleaned not in _ALLOWED_PROVIDERS:
            raise ValueError(f"Unsupported LLM provider '{v}'.")
        return cleaned

    @field_validator("llm_model")
    @classmethod
    def validate_model(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return v
        cleaned = v.strip()
        if ".." in cleaned or not _MODEL_NAME_RE.match(cleaned):
            raise ValueError("Model name contains invalid characters or path traversal sequences.")
        return cleaned
