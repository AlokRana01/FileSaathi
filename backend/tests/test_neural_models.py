from __future__ import annotations

import concurrent.futures
import math

import pytest

from app.services.rag.embeddings import EmbeddingService
from app.services.rag.reranker import RerankerService
from app.services.rag.vector_store import QdrantVectorStore, VectorSpaceMismatchError


def test_real_pretrained_model_and_dense_bge_embeddings() -> None:
    from transformers import PreTrainedModel

    assert PreTrainedModel is not None

    svc = EmbeddingService()
    vecs = svc.embed_texts(
        [
            "Mandatory 90-day password rotation for all employee accounts.",
            "Blueberry pancake recipe with maple syrup and butter.",
        ]
    )
    assert svc.is_fallback is False
    assert svc.active_model_id == "BAAI/bge-small-en-v1.5"
    assert svc.dimension == 384
    assert len(vecs) == 2 and len(vecs[0]) == 384

    for v in vecs:
        norm = math.sqrt(sum(x * x for x in v))
        assert abs(norm - 1.0) < 1e-3

    q = svc.embed_query("How often must user credentials expire?")
    sim_relevant = sum(a * b for a, b in zip(q, vecs[0]))
    sim_irrelevant = sum(a * b for a, b in zip(q, vecs[1]))
    assert sim_relevant > sim_irrelevant + 0.15


def test_real_cross_encoder_reranking_and_thread_safety() -> None:
    reranker = RerankerService()
    cands = [
        {"chunk_id": "c-irrel", "text": "Ocean tides follow lunar gravitational cycles.", "rrf_score": 0.5},
        {"chunk_id": "c-rel", "text": "Account credentials must rotate every 90 days per policy.", "rrf_score": 0.4},
    ]
    ranked = reranker.rerank("How frequently must passwords rotate?", cands, enabled=True)
    assert reranker.is_fallback is False
    assert reranker.active_model_id == "cross-encoder/ms-marco-MiniLM-L-6-v2"
    assert ranked[0]["chunk_id"] == "c-rel"
    assert ranked[0]["rerank_score"] > ranked[1]["rerank_score"]

    # Thread-safe parallel loading test
    conc_emb = EmbeddingService()
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda i: conc_emb.embed_query(f"query {i}"), range(4)))
    assert conc_emb.is_fallback is False
    assert all(len(r) == 384 for r in results)


def test_vector_space_mismatch_prevents_mixing_fallback_and_neural(tmp_path) -> None:
    from app.core.config import settings

    orig_data = settings.DATA_DIR
    settings.DATA_DIR = str(tmp_path)
    try:
        vs = QdrantVectorStore()
        chunk = [
            {
                "id": "00000000-0000-0000-0000-000000000101",
                "chunk_index": 0,
                "text": "Sample neural vector chunk",
            }
        ]
        vs.upsert_chunks(
            document_id="doc-1",
            filename="sample.txt",
            file_type="txt",
            chunk_records=chunk,
            vectors=[[0.1] * 384],
            model_id="BAAI/bge-small-en-v1.5",
            is_fallback=False,
        )

        # Attempting to query or upsert with hash-fallback vectors into neural collection must fail loudly
        with pytest.raises(VectorSpaceMismatchError):
            vs.search(
                query_vector=[0.1] * 384,
                model_id="hash-fallback:384",
                is_fallback=True,
            )

        with pytest.raises(VectorSpaceMismatchError):
            vs.upsert_chunks(
                document_id="doc-2",
                filename="other.txt",
                file_type="txt",
                chunk_records=[{"id": "00000000-0000-0000-0000-000000000102", "chunk_index": 0, "text": "x"}],
                vectors=[[0.1] * 384],
                model_id="hash-fallback:384",
                is_fallback=True,
            )
    finally:
        settings.DATA_DIR = orig_data
