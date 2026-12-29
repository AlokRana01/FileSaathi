from __future__ import annotations

import hashlib
import math
import re
import threading
from typing import List

from app.core.config import settings
from app.core.logging import logger


class EmbeddingService:
    """Thread-safe batch embedding generator using SentenceTransformers with deterministic fallback."""

    def __init__(self) -> None:
        self._model = None
        self._dim: int = 384
        self._using_fallback: bool = False
        self._init_attempted: bool = False
        self._lock = threading.Lock()
        self._active_model_name: str = settings.EMBEDDING_MODEL

    @property
    def dimension(self) -> int:
        self._ensure_loaded()
        return self._dim

    @property
    def is_fallback(self) -> bool:
        if not self._init_attempted:
            return False
        return self._using_fallback

    @property
    def active_model_id(self) -> str:
        self._ensure_loaded()
        if self._using_fallback or self._model is None:
            return f"hash-fallback:{self._dim}"
        return self._active_model_name

    def reset(self) -> None:
        with self._lock:
            self._model = None
            self._init_attempted = False
            self._using_fallback = False
            self._dim = 384
            self._active_model_name = settings.EMBEDDING_MODEL

    def _ensure_loaded(self) -> None:
        if self._init_attempted:
            return
        with self._lock:
            if self._init_attempted:
                return
            try:
                logger.info(f"Loading neural embedding model '{settings.EMBEDDING_MODEL}'...")
                from sentence_transformers import SentenceTransformer

                try:
                    self._model = SentenceTransformer(settings.EMBEDDING_MODEL, local_files_only=True)
                except Exception as cache_exc:
                    if not settings.MODEL_ALLOW_REMOTE_DOWNLOAD:
                        raise RuntimeError(
                            f"Local cache missing for '{settings.EMBEDDING_MODEL}' ({cache_exc}). "
                            "Run `python scripts/download_models.py` or set MODEL_ALLOW_REMOTE_DOWNLOAD=true."
                        ) from cache_exc
                    self._model = SentenceTransformer(settings.EMBEDDING_MODEL, local_files_only=False)
                dim_fn = getattr(self._model, "get_embedding_dimension", None) or getattr(
                    self._model, "get_sentence_embedding_dimension", None
                )
                self._dim = int((dim_fn() if dim_fn else None) or 384)
                self._using_fallback = False
                self._active_model_name = settings.EMBEDDING_MODEL
                self._init_attempted = True
                logger.info(f"Loaded neural embedding model '{settings.EMBEDDING_MODEL}' (dim={self._dim}).")
            except Exception as exc:
                if not settings.EMBEDDING_FALLBACK_HASH or settings.is_production:
                    msg = (
                        f"Failed to load neural embedding model '{settings.EMBEDDING_MODEL}': {exc}. "
                        "Hash-embedding fallback is disabled by default. "
                        "Run `python scripts/download_models.py` to cache the model locally, "
                        "set MODEL_ALLOW_REMOTE_DOWNLOAD=true, or explicitly opt in with EMBEDDING_FALLBACK_HASH=true."
                    )
                    logger.error(msg)
                    raise RuntimeError(msg) from exc
                self._model = None
                self._dim = 384
                self._using_fallback = True
                self._active_model_name = "hash-fallback-384"
                self._init_attempted = True
                logger.warning(
                    f"Could not load SentenceTransformer '{settings.EMBEDDING_MODEL}' ({exc}); "
                    "using deterministic 384-dim feature-hash embedding fallback (EMBEDDING_FALLBACK_HASH=true). "
                    "Run `python scripts/download_models.py` to cache models offline."
                )

    def embed_texts(self, texts: List[str], batch_size: int = 32) -> List[List[float]]:
        if not texts:
            return []
        self._ensure_loaded()
        if self._model is not None:
            vectors = self._model.encode(
                texts,
                batch_size=batch_size,
                normalize_embeddings=True,
                show_progress_bar=False,
            )
            return [v.tolist() for v in vectors]
        return [self._hash_embed(t) for t in texts]

    def embed_query(self, query: str) -> List[float]:
        self._ensure_loaded()
        if self._model is not None:
            # BGE models benefit from query prefix if using BAAI/bge-*
            q = query
            if "bge" in settings.EMBEDDING_MODEL.lower():
                q = f"Represent this sentence for searching relevant passages: {query}"
            vec = self._model.encode([q], normalize_embeddings=True, show_progress_bar=False)[0]
            return vec.tolist()
        return self._hash_embed(query)

    def _hash_embed(self, text: str) -> List[float]:
        vec = [0.0] * self._dim
        tokens = re.findall(r"[a-z0-9]+", text.lower())
        if not tokens:
            vec[0] = 1.0
            return vec

        features: List[str] = list(tokens)
        for i in range(len(tokens) - 1):
            features.append(f"{tokens[i]}_{tokens[i+1]}")
        for tok in tokens:
            if len(tok) >= 4:
                for j in range(len(tok) - 2):
                    features.append(tok[j : j + 3])

        for feat in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            val = int.from_bytes(digest, "little")
            idx = val % self._dim
            sign = 1.0 if ((val >> 16) & 1) == 0 else -1.0
            vec[idx] += sign

        norm = math.sqrt(sum(x * x for x in vec))
        if norm > 0:
            vec = [x / norm for x in vec]
        return vec


embedding_service = EmbeddingService()
