from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    FilterSelector,
    MatchAny,
    MatchValue,
    PointStruct,
    VectorParams,
)

from app.core.config import settings
from app.core.logging import logger


class VectorSpaceMismatchError(RuntimeError):
    """Raised when active embedding model/dimension mismatches an existing non-empty collection."""


class QdrantVectorStore:
    """Thread-safe Qdrant collection manager enforcing embedding-space compatibility."""

    def __init__(self) -> None:
        self._client: Optional[QdrantClient] = None
        self._active_mode: str = settings.QDRANT_MODE
        self._lock = threading.RLock()

    def backend_label(self) -> str:
        return self._active_mode

    def _manifest_path(self) -> Path:
        safe_col = "".join(c if c.isalnum() or c in "._-" else "_" for c in settings.QDRANT_COLLECTION)
        return settings.qdrant_dir / f".manifest_{safe_col}.json"

    def get_manifest(self) -> Optional[Dict[str, Any]]:
        path = self._manifest_path()
        if not path.exists():
            return None
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else None
        except Exception:
            return None

    def _write_manifest(self, model_id: str, dimension: int, is_fallback: bool) -> None:
        path = self._manifest_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        payload = {
            "collection": settings.QDRANT_COLLECTION,
            "embedding_model": model_id,
            "dimension": dimension,
            "is_fallback": is_fallback,
            "index_version": settings.QDRANT_VECTOR_VERSION,
        }
        tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        os.replace(tmp, path)

    def _clear_manifest(self) -> None:
        path = self._manifest_path()
        if path.exists():
            path.unlink()

    def validate_vector_space(
        self,
        model_id: str,
        dimension: int,
        is_fallback: bool,
        *,
        create_if_missing: bool = False,
    ) -> None:
        with self._lock:
            manifest = self.get_manifest()
            client = self._get_client()
            collections = [c.name for c in client.get_collections().collections]
            col_exists = settings.QDRANT_COLLECTION in collections
            point_count = 0
            if col_exists:
                point_count = int(client.count(collection_name=settings.QDRANT_COLLECTION, exact=True).count)

            if point_count == 0:
                if create_if_missing:
                    self._write_manifest(model_id, dimension, is_fallback)
                return

            if manifest:
                m_model = manifest.get("embedding_model")
                m_dim = int(manifest.get("dimension") or 0)
                m_fb = bool(manifest.get("is_fallback", False))
                if m_model != model_id or m_dim != dimension or m_fb != is_fallback:
                    raise VectorSpaceMismatchError(
                        f"Vector collection '{settings.QDRANT_COLLECTION}' contains {point_count} points indexed with "
                        f"model='{m_model}' (dim={m_dim}, fallback={m_fb}), which is incompatible with active "
                        f"model='{model_id}' (dim={dimension}, fallback={is_fallback}). Run index rebuild before querying."
                    )
            elif create_if_missing:
                self._write_manifest(model_id, dimension, is_fallback)

    def reset_collection(self) -> None:
        with self._lock:
            client = self._get_client()
            collections = [c.name for c in client.get_collections().collections]
            if settings.QDRANT_COLLECTION in collections:
                client.delete_collection(collection_name=settings.QDRANT_COLLECTION)
            self._clear_manifest()

    def _get_client(self) -> QdrantClient:
        with self._lock:
            if self._client is not None:
                return self._client

            if settings.QDRANT_MODE == "server":
                try:
                    client = QdrantClient(url=settings.QDRANT_URL, timeout=5.0)
                    client.get_collections()
                    self._client = client
                    self._active_mode = "server"
                    logger.info(f"Connected to Qdrant server at {settings.QDRANT_URL}.")
                    return self._client
                except Exception as exc:
                    if settings.is_production:
                        raise RuntimeError(
                            f"Qdrant server at {settings.QDRANT_URL} is unreachable in production mode: {exc}"
                        ) from exc
                    logger.warning(f"Qdrant server unreachable ({exc}); using local Qdrant storage mode.")

            self._client = QdrantClient(path=str(settings.qdrant_dir))
            self._active_mode = "local"
            logger.info(f"Initialized Qdrant local storage at {settings.qdrant_dir}.")
            return self._client

    @property
    def active_mode(self) -> str:
        self._get_client()
        return self._active_mode

    def ensure_collection(self, vector_dim: int) -> None:
        with self._lock:
            client = self._get_client()
            collections = [c.name for c in client.get_collections().collections]
            if settings.QDRANT_COLLECTION not in collections:
                client.create_collection(
                    collection_name=settings.QDRANT_COLLECTION,
                    vectors_config=VectorParams(size=vector_dim, distance=Distance.COSINE),
                )

    def upsert_chunks(
        self,
        document_id: str,
        filename: str,
        file_type: str,
        chunk_records: List[Dict[str, Any]],
        vectors: List[List[float]],
        *,
        model_id: Optional[str] = None,
        is_fallback: Optional[bool] = None,
    ) -> int:
        if not chunk_records:
            return 0
        from app.services.rag.embeddings import embedding_service

        dim = len(vectors[0])
        resolved_model = model_id or embedding_service.active_model_id
        resolved_fallback = embedding_service.is_fallback if is_fallback is None else is_fallback

        with self._lock:
            self.ensure_collection(dim)
            self.validate_vector_space(
                resolved_model,
                dim,
                resolved_fallback,
                create_if_missing=True,
            )
            client = self._get_client()

            # Stage and upsert new points before pruning leftover stale points from shrink
            points: List[PointStruct] = []
            new_ids: set[str] = set()
            for rec, vec in zip(chunk_records, vectors):
                new_ids.add(str(rec["id"]))
                payload = {
                    "document_id": document_id,
                    "chunk_id": rec["id"],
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
                    "embedding_model": resolved_model,
                    "index_version": settings.QDRANT_VECTOR_VERSION,
                }
                points.append(PointStruct(id=rec["id"], vector=vec, payload=payload))

            existing_records, _ = client.scroll(
                collection_name=settings.QDRANT_COLLECTION,
                scroll_filter=Filter(
                    must=[FieldCondition(key="document_id", match=MatchValue(value=document_id))]
                ),
                limit=10_000,
                with_payload=False,
                with_vectors=False,
            )
            stale_ids = [p.id for p in existing_records if str(p.id) not in new_ids]

            batch_size = 100
            for i in range(0, len(points), batch_size):
                client.upsert(
                    collection_name=settings.QDRANT_COLLECTION,
                    points=points[i : i + batch_size],
                )
            if stale_ids:
                client.delete(
                    collection_name=settings.QDRANT_COLLECTION,
                    points_selector=stale_ids,
                )
            return len(points)

    def search(
        self,
        query_vector: List[float],
        document_ids: Optional[List[str]] = None,
        top_k: int = 12,
        score_threshold: float = 0.0,
        *,
        model_id: Optional[str] = None,
        is_fallback: Optional[bool] = None,
    ) -> List[Dict[str, Any]]:
        if document_ids is not None and len(document_ids) == 0:
            return []

        from app.services.rag.embeddings import embedding_service

        resolved_model = model_id or embedding_service.active_model_id
        resolved_fallback = embedding_service.is_fallback if is_fallback is None else is_fallback

        with self._lock:
            client = self._get_client()
            collections = [c.name for c in client.get_collections().collections]
            if settings.QDRANT_COLLECTION not in collections:
                return []

            self.validate_vector_space(
                resolved_model,
                len(query_vector),
                resolved_fallback,
                create_if_missing=False,
            )

            q_filter = None
            if document_ids:
                q_filter = Filter(
                    must=[FieldCondition(key="document_id", match=MatchAny(any=document_ids))]
                )

            res = client.query_points(
                collection_name=settings.QDRANT_COLLECTION,
                query=query_vector,
                query_filter=q_filter,
                limit=top_k,
                with_payload=True,
            )

            hits: List[Dict[str, Any]] = []
            for point in res.points:
                score = float(point.score or 0.0)
                if score < score_threshold:
                    continue
                payload = dict(point.payload or {})
                payload["score"] = score
                hits.append(payload)
            return hits

    def delete_document(self, document_id: str) -> None:
        with self._lock:
            client = self._get_client()
            collections = [c.name for c in client.get_collections().collections]
            if settings.QDRANT_COLLECTION not in collections:
                return
            client.delete(
                collection_name=settings.QDRANT_COLLECTION,
                points_selector=FilterSelector(
                    filter=Filter(
                        must=[FieldCondition(key="document_id", match=MatchValue(value=document_id))]
                    )
                ),
            )

    def count_document_points(self, document_id: str) -> int:
        with self._lock:
            client = self._get_client()
            collections = [c.name for c in client.get_collections().collections]
            if settings.QDRANT_COLLECTION not in collections:
                return 0
            res = client.count(
                collection_name=settings.QDRANT_COLLECTION,
                count_filter=Filter(
                    must=[FieldCondition(key="document_id", match=MatchValue(value=document_id))]
                ),
                exact=True,
            )
            return int(res.count)


vector_store = QdrantVectorStore()
