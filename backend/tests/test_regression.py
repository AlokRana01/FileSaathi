from __future__ import annotations

import fitz
from fastapi.testclient import TestClient

from app.core.rate_limit import rate_limiter
from app.db.models import DocumentChunk
from app.db.session import SessionLocal
from app.services.rag.bm25_store import bm25_store
from app.services.rag.embeddings import embedding_service
from app.services.rag.reranker import reranker_service
from app.services.rag.vector_store import vector_store


def test_regression_bm25_small_corpus_negative_idf(client: TestClient) -> None:
    """Regression: 1-2 chunk docs must still match when query terms appear in >=50% of chunks."""
    rate_limiter._hits.clear()
    doc_bytes = b"CobaltFlow turbine operates at 92% efficiency.\nCobaltFlow uses ceramic bearings."
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("cobalt_tiny.txt", doc_bytes, "text/plain"))],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    doc_id = up.json()["uploaded"][0]["document"]["id"]
    assert up.json()["uploaded"][0]["document"]["chunk_count"] == 1

    hits = bm25_store.search("CobaltFlow turbine efficiency", document_ids=[doc_id], top_k=5)
    assert len(hits) == 1
    assert hits[0]["score"] > 0

    conv = client.post("/api/chat/conversations", json={"title": "Tiny Doc", "document_ids": [doc_id]}).json()
    ask = client.post(
        f"/api/chat/conversations/{conv['id']}/ask",
        json={"query": "What efficiency does CobaltFlow achieve?"},
    )
    assert ask.status_code == 200
    assert "92%" in ask.json()["assistant_message"]["content"]

    assert client.delete(f"/api/chat/conversations/{conv['id']}").status_code == 200
    assert client.delete(f"/api/documents/{doc_id}").status_code == 200


def test_regression_pdf_export_unbroken_long_lines_and_unicode(client: TestClient) -> None:
    """Regression: fpdf2 must wrap unbroken long URLs/tokens and handle non-latin1 chars cleanly."""
    rate_limiter._hits.clear()
    long_unbroken = "https://example.com/" + ("averylongsegmentwithoutspaces" * 20)
    unicode_body = f"Summary with em-dash \u2014 rupee \u20b9100 and check \u2713.\n\n{long_unbroken}"
    ex = client.post(
        "/api/exports/generate",
        json={
            "title": "LongLineRegression \u2014 Test",
            "export_type": "summary",
            "format": "pdf",
            "content": unicode_body,
            "citations": [],
            "source_ids": [],
        },
    )
    assert ex.status_code == 200
    dl = client.get(ex.json()["download_url"])
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF-")

    # Verify PDF is readable by PyMuPDF
    pdf = fitz.open(stream=dl.content, filetype="pdf")
    assert len(pdf) >= 1
    pdf.close()


def test_regression_health_does_not_force_heavy_model_load(client: TestClient) -> None:
    """Regression: /api/health must not trigger SentenceTransformer or CrossEncoder loading."""
    rate_limiter._hits.clear()
    prev_emb = embedding_service._init_attempted
    prev_rerank = reranker_service._init_attempted
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert embedding_service._init_attempted == prev_emb
    assert reranker_service._init_attempted == prev_rerank


def test_regression_reindex_replaces_stale_chunks_across_all_stores(client: TestClient) -> None:
    """Regression: Reindexing must cleanly replace prior SQLite chunks, Qdrant vectors, and BM25 entries."""
    rate_limiter._hits.clear()
    paragraphs = "\n\n".join(
        f"Section {i}: Distributed consensus protocol requires quorum replication factor {i + 2}."
        for i in range(12)
    ).encode("utf-8")
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("consensus.txt", paragraphs, "text/plain"))],
        data={"sync": "true", "chunking_strategy": "fixed_size", "chunk_size": "250", "chunk_overlap": "20"},
    )
    assert up.status_code == 200
    doc = up.json()["uploaded"][0]["document"]
    doc_id = doc["id"]
    old_count = doc["chunk_count"]
    assert old_count >= 3

    re = client.post(
        f"/api/documents/{doc_id}/reindex?sync=true",
        json={"chunking_strategy": "recursive", "chunk_size": 1200, "chunk_overlap": 50},
    )
    assert re.status_code == 200
    new_count = re.json()["chunk_count"]
    assert new_count < old_count

    with SessionLocal() as db:
        db_chunks = db.query(DocumentChunk).filter(DocumentChunk.document_id == doc_id).count()
    assert db_chunks == new_count
    assert vector_store.count_document_points(doc_id) == new_count
    assert bm25_store.count_document_chunks(doc_id) == new_count

    assert client.delete(f"/api/documents/{doc_id}").status_code == 200


def test_regression_delete_referenced_document_keeps_chat_history_safe(client: TestClient) -> None:
    """Regression: Deleting a document that already has CitationRecords must cascade cleanly without breaking conversation reads."""
    rate_limiter._hits.clear()
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("cascade_doc.md", b"# Cascade\nRetention window is 45 days.", "text/markdown"))],
        data={"sync": "true"},
    )
    doc_id = up.json()["uploaded"][0]["document"]["id"]
    conv = client.post("/api/chat/conversations", json={"title": "Cascade Test", "document_ids": [doc_id]}).json()
    ask = client.post(
        f"/api/chat/conversations/{conv['id']}/ask",
        json={"query": "What is the retention window?"},
    )
    assert ask.status_code == 200
    assert len(ask.json()["assistant_message"]["citations"]) >= 1

    # Delete the referenced document
    assert client.delete(f"/api/documents/{doc_id}").status_code == 200

    # Dashboard & conversation messages remain readable without 500 errors
    assert client.get("/api/intelligence/dashboard").status_code == 200
    msgs = client.get(f"/api/chat/conversations/{conv['id']}/messages")
    assert msgs.status_code == 200
    assert client.delete(f"/api/chat/conversations/{conv['id']}").status_code == 200


def test_regression_startup_model_preload_does_not_crash(monkeypatch) -> None:
    """Issue D: MODEL_PRELOAD_ON_STARTUP=True must not crash with invalid rerank(top_k=1) kwarg."""
    import asyncio
    from app.core.config import settings
    from app.main import app, lifespan
    from app.services.rag.embeddings import embedding_service
    from app.services.rag.reranker import reranker_service

    monkeypatch.setattr(settings, "MODEL_PRELOAD_ON_STARTUP", True)
    monkeypatch.setattr(settings, "RERANKER_ENABLED", True)
    monkeypatch.setattr(embedding_service, "embed_query", lambda q: [0.1] * 384)
    # Keep real reranker_service.rerank signature check active (stub only _ensure_loaded/_model)
    monkeypatch.setattr(reranker_service, "_init_attempted", True)
    monkeypatch.setattr(reranker_service, "_model", None)

    async def _run() -> None:
        async with lifespan(app):
            pass

    asyncio.run(_run())

