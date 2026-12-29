from __future__ import annotations

import json
import os
import re
import threading
from pathlib import Path
from typing import Any, Dict, FrozenSet, List, Optional, Tuple

from rank_bm25 import BM25Okapi

from app.core.config import settings


_BM25_STOPWORDS = frozenset(
    {
        "the", "a", "an", "and", "or", "but", "in", "on", "of", "to", "for", "with",
        "at", "by", "from", "as", "is", "are", "was", "were", "be", "been", "being",
        "what", "which", "who", "whom", "whose", "where", "when", "why", "how",
        "this", "that", "these", "those", "it", "its", "do", "does", "did",
    }
)


def tokenize_for_bm25(text: str) -> List[str]:
    raw = re.findall(r"[a-z0-9]+(?:[._\-][a-z0-9]+)*", text.lower())
    filtered = [tok for tok in raw if tok not in _BM25_STOPWORDS]
    return filtered or raw


class BM25Store:
    """Persisted lexical BM25 index across document chunks with atomic writes and mtime reload."""

    def __init__(self) -> None:
        self._records: Dict[str, Dict[str, Any]] = {}
        self._tokens_by_id: Dict[str, List[str]] = {}
        self._token_sets_by_id: Dict[str, FrozenSet[str]] = {}
        self._corpus_version: int = 0
        self._bm25_cache: Dict[
            Optional[Tuple[str, ...]],
            Tuple[int, List[Dict[str, Any]], List[FrozenSet[str]], BM25Okapi],
        ] = {}
        self._lock = threading.RLock()
        self._loaded: bool = False
        self._last_mtime_ns: int = 0
        self._index_path: Path = settings.bm25_dir / "bm25_chunks.json"

    def _index_tokens(self, cid: str, text: str) -> tuple[List[str], FrozenSet[str]]:
        tokens = tokenize_for_bm25(text)
        tset = frozenset(tokens)
        self._tokens_by_id[cid] = tokens
        self._token_sets_by_id[cid] = tset
        return tokens, tset

    def _load(self) -> None:
        with self._lock:
            disk_mtime = 0
            if self._index_path.exists():
                try:
                    disk_mtime = self._index_path.stat().st_mtime_ns
                except OSError:
                    disk_mtime = 0

            if self._loaded and disk_mtime == self._last_mtime_ns:
                return

            self._loaded = True
            if self._index_path.exists():
                try:
                    data = json.loads(self._index_path.read_text(encoding="utf-8"))
                    if isinstance(data, dict):
                        self._records = data
                        self._tokens_by_id.clear()
                        self._token_sets_by_id.clear()
                        for cid, rec in self._records.items():
                            self._index_tokens(cid, str(rec.get("text", "")))
                        self._last_mtime_ns = disk_mtime
                except Exception:
                    self._records = {}
                    self._tokens_by_id.clear()
                    self._token_sets_by_id.clear()
            else:
                self._last_mtime_ns = 0
            self._corpus_version += 1
            self._bm25_cache.clear()

    def _save(self) -> None:
        self._index_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._index_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._records, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self._index_path)
        try:
            self._last_mtime_ns = self._index_path.stat().st_mtime_ns
        except OSError:
            self._last_mtime_ns = 0

    def reset_store(self) -> None:
        with self._lock:
            self._records.clear()
            self._tokens_by_id.clear()
            self._token_sets_by_id.clear()
            self._bm25_cache.clear()
            self._corpus_version += 1
            self._loaded = True
            self._save()

    def upsert_document_chunks(
        self,
        document_id: str,
        filename: str,
        file_type: str,
        chunk_records: List[Dict[str, Any]],
    ) -> int:
        with self._lock:
            self._load()
            # Remove old chunks for this document
            to_remove = [cid for cid, rec in self._records.items() if rec.get("document_id") == document_id]
            for cid in to_remove:
                del self._records[cid]
                self._tokens_by_id.pop(cid, None)
                self._token_sets_by_id.pop(cid, None)

            for rec in chunk_records:
                cid = rec["id"]
                self._records[cid] = {
                    "chunk_id": cid,
                    "document_id": document_id,
                    "chunk_index": rec["chunk_index"],
                    "filename": filename,
                    "file_type": file_type,
                    "page_number": rec.get("page_number"),
                    "slide_number": rec.get("slide_number"),
                    "sheet_name": rec.get("sheet_name"),
                    "row_range": rec.get("row_range"),
                    "section_heading": rec.get("section_heading"),
                    "char_start": rec.get("char_start", 0),
                    "char_end": rec.get("char_end", 0),
                    "text": rec["text"],
                }
                self._index_tokens(cid, rec["text"])
            self._corpus_version += 1
            self._bm25_cache.clear()
            self._save()
            return len(chunk_records)

    def delete_document(self, document_id: str) -> None:
        with self._lock:
            self._load()
            to_remove = [cid for cid, rec in self._records.items() if rec.get("document_id") == document_id]
            if to_remove:
                for cid in to_remove:
                    del self._records[cid]
                    self._tokens_by_id.pop(cid, None)
                    self._token_sets_by_id.pop(cid, None)
                self._corpus_version += 1
                self._bm25_cache.clear()
                self._save()

    def count_document_chunks(self, document_id: str) -> int:
        self._load()
        return sum(1 for rec in self._records.values() if rec.get("document_id") == document_id)

    def _get_or_build_index(
        self,
        document_ids: Optional[List[str]],
    ) -> Optional[Tuple[List[Dict[str, Any]], List[FrozenSet[str]], BM25Okapi]]:
        if document_ids is not None and len(document_ids) == 0:
            return None
        cache_key: Optional[Tuple[str, ...]] = tuple(sorted(set(document_ids))) if document_ids is not None else None
        cached = self._bm25_cache.get(cache_key)
        if cached and cached[0] == self._corpus_version:
            return cached[1], cached[2], cached[3]

        if cache_key is not None:
            allowed = set(cache_key)
            candidates = [c for c in self._records.values() if c.get("document_id") in allowed]
        else:
            candidates = list(self._records.values())

        if not candidates:
            return None

        corpus_tokens: List[List[str]] = []
        corpus_token_sets: List[FrozenSet[str]] = []
        for c in candidates:
            cid = str(c.get("chunk_id") or "")
            toks = self._tokens_by_id.get(cid)
            tset = self._token_sets_by_id.get(cid)
            if toks is None or tset is None:
                toks, tset = self._index_tokens(cid, str(c.get("text", "")))
            corpus_tokens.append(toks)
            corpus_token_sets.append(tset)

        bm25 = BM25Okapi(corpus_tokens)
        if len(self._bm25_cache) >= 16:
            self._bm25_cache.clear()
        self._bm25_cache[cache_key] = (self._corpus_version, candidates, corpus_token_sets, bm25)
        return candidates, corpus_token_sets, bm25

    def search(
        self,
        query: str,
        document_ids: Optional[List[str]] = None,
        top_k: int = 12,
    ) -> List[Dict[str, Any]]:
        if document_ids is not None and len(document_ids) == 0:
            return []
        query_tokens = tokenize_for_bm25(query)
        if not query_tokens:
            return []

        with self._lock:
            self._load()
            built = self._get_or_build_index(document_ids)
            if built is None:
                return []
            candidates, corpus_token_sets, bm25 = built

        scores = [float(s) for s in bm25.get_scores(query_tokens)]

        # On very small corpora (1-3 chunks), BM25Okapi IDF can be <= 0 when a query term
        # appears in >= 50% of chunks. Fall back to query-term overlap density so small docs still match.
        q_set = frozenset(query_tokens)
        q_len = max(len(q_set), 1)
        adjusted_scores: List[float] = []
        for rec_tset, raw in zip(corpus_token_sets, scores):
            if raw > 0.0:
                adjusted_scores.append(raw)
            else:
                overlap = len(q_set & rec_tset)
                adjusted_scores.append(overlap / q_len * 0.5 if overlap > 0 else 0.0)

        ranked = sorted(
            zip(candidates, adjusted_scores),
            key=lambda pair: float(pair[1]),
            reverse=True,
        )

        max_score = max((float(s) for _, s in ranked), default=1.0) or 1.0
        norm_denom = max(max_score, 1.0)
        results: List[Dict[str, Any]] = []
        for rec, raw_score in ranked[:top_k]:
            if float(raw_score) <= 0.0:
                continue
            item = dict(rec)
            item["bm25_raw"] = float(raw_score)
            item["score"] = min(1.0, float(raw_score) / norm_denom)
            results.append(item)
        return results


bm25_store = BM25Store()
