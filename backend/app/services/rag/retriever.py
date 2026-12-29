from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from app.services.rag.bm25_store import bm25_store
from app.services.rag.context_builder import build_rag_context
from app.services.rag.embeddings import embedding_service
from app.services.rag.query_processor import resolve_conversational_query
from app.services.rag.reranker import reranker_service
from app.services.rag.vector_store import vector_store


@dataclass
class RetrievalResult:
    rewritten_query: str
    queries_used: List[str]
    chunks: List[Dict[str, Any]]
    context_text: str


class HybridRetriever:
    """Combines dense Qdrant semantic retrieval, sparse BM25, RRF fusion, and Cross-Encoder reranking."""

    def retrieve(
        self,
        query: str,
        document_ids: Optional[List[str]] = None,
        recent_messages: Optional[List[Tuple[str, str]]] = None,
        top_k: int = 6,
        similarity_threshold: float = 0.15,
        hybrid_alpha: float = 0.6,
        reranker_enabled: bool = True,
    ) -> RetrievalResult:
        rewritten, query_variants = resolve_conversational_query(query, recent_messages)
        candidate_k = max(top_k * 3, 15)

        merged: Dict[str, Dict[str, Any]] = {}
        rrf_k = 60.0

        for q_idx, q_var in enumerate(query_variants):
            q_weight = 1.0 if q_idx == 0 else 0.7

            # 1. Semantic Dense Search via Qdrant
            q_vec = embedding_service.embed_query(q_var)
            dense_hits = vector_store.search(
                query_vector=q_vec,
                document_ids=document_ids,
                top_k=candidate_k,
                score_threshold=0.0,
            )
            for rank, hit in enumerate(dense_hits, start=1):
                cid = hit["chunk_id"]
                entry = merged.setdefault(cid, dict(hit))
                entry["semantic_score"] = max(float(entry.get("semantic_score", 0.0)), float(hit["score"]))
                entry["rrf_score"] = float(entry.get("rrf_score", 0.0)) + q_weight * hybrid_alpha * (1.0 / (rrf_k + rank))

            # 2. Lexical Sparse Search via BM25
            bm25_hits = bm25_store.search(
                query=q_var,
                document_ids=document_ids,
                top_k=candidate_k,
            )
            for rank, hit in enumerate(bm25_hits, start=1):
                cid = hit["chunk_id"]
                entry = merged.setdefault(cid, dict(hit))
                entry["bm25_score"] = max(float(entry.get("bm25_score", 0.0)), float(hit["score"]))
                entry["rrf_score"] = float(entry.get("rrf_score", 0.0)) + q_weight * (1.0 - hybrid_alpha) * (1.0 / (rrf_k + rank))

        candidates = list(merged.values())
        # Calibrated neural BGE cosine threshold separates off-topic (<=0.578) from answerable (>=0.607).
        neural_mode = not embedding_service.is_fallback and embedding_service._model is not None
        effective_sem_threshold = max(similarity_threshold, 0.59) if neural_mode and similarity_threshold <= 0.15 else similarity_threshold
        effective_bm25_threshold = max(0.15, similarity_threshold)

        filtered = [
            c
            for c in candidates
            if float(c.get("semantic_score", 0.0)) >= effective_sem_threshold
            or float(c.get("bm25_score", 0.0)) >= effective_bm25_threshold
        ]
        if not filtered:
            return RetrievalResult(
                rewritten_query=rewritten,
                queries_used=query_variants,
                chunks=[],
                context_text="",
            )

        filtered.sort(key=lambda x: float(x.get("rrf_score", 0.0)), reverse=True)
        reranked = reranker_service.rerank(
            query=rewritten,
            candidates=filtered[: max(top_k * 2, 12)],
            enabled=reranker_enabled,
        )
        # Drop weak BM25-only incidental hits when the neural CrossEncoder strongly rejects every chunk
        if (
            reranker_enabled
            and not reranker_service.is_fallback
            and reranker_service._model is not None
            and reranked
            and max(float(c.get("rerank_score", 0.0)) for c in reranked) < 0.005
            and max(float(c.get("semantic_score", 0.0)) for c in reranked) < 0.59
        ):
            return RetrievalResult(
                rewritten_query=rewritten,
                queries_used=query_variants,
                chunks=[],
                context_text="",
            )
        top_chunks = reranked[:top_k]
        context_text, tagged_chunks = build_rag_context(top_chunks)
        return RetrievalResult(
            rewritten_query=rewritten,
            queries_used=query_variants,
            chunks=tagged_chunks,
            context_text=context_text,
        )


hybrid_retriever = HybridRetriever()
