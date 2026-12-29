from __future__ import annotations

import math
import re
import threading
from typing import Any, Dict, List

from app.core.config import settings
from app.core.logging import logger


class RerankerService:
    """Thread-safe cross-encoder reranker with deterministic lexical-overlap fallback."""

    def __init__(self) -> None:
        self._model = None
        self._init_attempted = False
        self._using_fallback = False
        self._lock = threading.Lock()

    @property
    def is_fallback(self) -> bool:
        if not self._init_attempted:
            return False
        return self._using_fallback

    @property
    def active_model_id(self) -> str:
        if not settings.RERANKER_ENABLED:
            return "disabled"
        self._ensure_loaded()
        if self._model is None or self._using_fallback:
            return "lexical-overlap-fallback"
        return settings.RERANKER_MODEL

    def reset(self) -> None:
        with self._lock:
            self._model = None
            self._init_attempted = False
            self._using_fallback = False

    def _ensure_loaded(self) -> None:
        if self._init_attempted:
            return
        with self._lock:
            if self._init_attempted:
                return
            if not settings.RERANKER_ENABLED:
                self._init_attempted = True
                return
            try:
                from sentence_transformers import CrossEncoder

                try:
                    self._model = CrossEncoder(settings.RERANKER_MODEL, local_files_only=True)
                except Exception as cache_exc:
                    if not settings.MODEL_ALLOW_REMOTE_DOWNLOAD:
                        raise RuntimeError(
                            f"Local cache missing for reranker '{settings.RERANKER_MODEL}' ({cache_exc}). "
                            "Run `python scripts/download_models.py`."
                        ) from cache_exc
                    self._model = CrossEncoder(settings.RERANKER_MODEL, local_files_only=False)
                self._using_fallback = False
                logger.info(f"Loaded CrossEncoder reranker '{settings.RERANKER_MODEL}'.")
            except Exception as exc:
                self._model = None
                self._using_fallback = True
                logger.warning(f"CrossEncoder unavailable ({exc}); using lexical reranker fallback.")
            finally:
                self._init_attempted = True

    def rerank(
        self,
        query: str,
        candidates: List[Dict[str, Any]],
        enabled: bool = True,
    ) -> List[Dict[str, Any]]:
        if not candidates:
            return []
        if not enabled:
            return candidates

        self._ensure_loaded()
        if self._model is not None:
            pairs = [(query, c["text"][:1500]) for c in candidates]
            raw_scores = self._model.predict(pairs)
            scored = []
            for cand, s in zip(candidates, raw_scores):
                item = dict(cand)
                # Sigmoid normalization into (0, 1)
                prob = 1.0 / (1.0 + math.exp(-float(s)))
                item["rerank_score"] = prob
                item["final_score"] = 0.65 * prob + 0.35 * float(cand.get("rrf_score", 0.0))
                scored.append(item)
            scored.sort(key=lambda x: x["final_score"], reverse=True)
            return scored

        # Deterministic phrase + token overlap rerank fallback
        q_tokens = set(re.findall(r"[a-z0-9]+", query.lower()))
        q_lower = query.lower().strip()
        scored = []
        for cand in candidates:
            text_lower = cand["text"].lower()
            c_tokens = set(re.findall(r"[a-z0-9]+", text_lower))
            overlap = len(q_tokens & c_tokens) / max(len(q_tokens), 1)
            phrase_bonus = 0.25 if len(q_lower) > 5 and q_lower in text_lower else 0.0
            lex_score = min(1.0, overlap + phrase_bonus)
            item = dict(cand)
            item["rerank_score"] = lex_score
            item["final_score"] = 0.55 * float(cand.get("rrf_score", 0.0)) + 0.45 * lex_score
            scored.append(item)
        scored.sort(key=lambda x: x["final_score"], reverse=True)
        return scored


reranker_service = RerankerService()
