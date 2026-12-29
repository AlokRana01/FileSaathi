from __future__ import annotations

import csv
import io
import json
import zipfile
from pathlib import Path

import fitz
import httpx
import pytest
from docx import Document as DocxDoc
from fastapi.testclient import TestClient
from openpyxl import Workbook
from pptx import Presentation

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.db.models import ChatMessage, CitationRecord, Document, DocumentChunk, DocumentMetadata, ProcessingJob
from app.db.session import SessionLocal
from app.services.llm.provider import LLMProviderService
from app.services.rag.bm25_store import bm25_store
from app.services.rag.vector_store import vector_store


@pytest.fixture(autouse=True)
def reset_rate_limiter_window() -> None:
    rate_limiter._hits.clear()
    yield
    rate_limiter._hits.clear()


def _build_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


def _build_docx_bytes(heading: str, body: str) -> bytes:
    buf = io.BytesIO()
    d = DocxDoc()
    d.add_heading(heading, level=1)
    d.add_paragraph(body)
    d.save(buf)
    return buf.getvalue()


def _build_xlsx_bytes() -> bytes:
    buf = io.BytesIO()
    wb = Workbook()
    ws = wb.active
    ws.title = "Metrics"
    ws.append(["Quarter", "ARR_USD", "Customers"])
    ws.append(["Q1_2025", 1200000, 140])
    ws.append(["Q2_2025", 1550000, 178])
    wb.save(buf)
    return buf.getvalue()


def _build_pptx_bytes() -> bytes:
    buf = io.BytesIO()
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Platform Roadmap"
    slide.placeholders[1].text = "Phase 2 launches distributed Qdrant clustering in Q3 2026."
    prs.save(buf)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# File Processing & Database / Vector / BM25 / Disk Integration
# ---------------------------------------------------------------------------


def test_multiformat_upload_async_and_sync_persistence_and_atomic_delete(client: TestClient) -> None:
    pdf_bytes = _build_pdf_bytes("NovaCloud SLA guarantees 99.99% uptime for enterprise clusters.")
    docx_bytes = _build_docx_bytes("Security Architecture", "All data at rest uses AES-256-GCM encryption.")
    xlsx_bytes = _build_xlsx_bytes()
    pptx_bytes = _build_pptx_bytes()

    # Upload async (BackgroundTasks run by Starlette TestClient before response completes)
    up = client.post(
        "/api/documents/upload",
        files=[
            ("files", ("sla_guide.pdf", pdf_bytes, "application/pdf")),
            ("files", ("security_arch.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
            ("files", ("metrics.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
            ("files", ("roadmap.pptx", pptx_bytes, "application/vnd.openxmlformats-officedocument.presentationml.presentation")),
        ],
    )
    assert up.status_code == 200
    items = up.json()["uploaded"]
    assert len(items) == 4
    doc_ids = [it["document"]["id"] for it in items]

    # Verify DB rows, Qdrant vectors, BM25 records, and disk files exist for every uploaded doc
    with SessionLocal() as db:
        for did in doc_ids:
            detail = client.get(f"/api/documents/{did}")
            assert detail.status_code == 200
            doc_data = detail.json()["document"]
            assert doc_data["status"] == "indexed"
            assert detail.json()["latest_job"]["status"] == "completed"

            db_doc = db.get(Document, did)
            assert db_doc is not None
            assert Path(db_doc.storage_path).exists()
            chunk_cnt = db.query(DocumentChunk).filter(DocumentChunk.document_id == did).count()
            assert chunk_cnt == doc_data["chunk_count"] > 0
            assert vector_store.count_document_points(did) == chunk_cnt
            assert bm25_store.count_document_chunks(did) == chunk_cnt

    # Filtering & pagination integration
    listed = client.get("/api/documents", params={"q": "metrics", "file_type": "xlsx", "status": "indexed"})
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["items"][0]["filename"] == "metrics.xlsx"

    paged = client.get("/api/documents", params={"page": 1, "page_size": 2})
    assert paged.status_code == 200
    assert len(paged.json()["items"]) == 2
    assert paged.json()["total"] >= 4

    # Cleanup & verify atomic deletion across SQLite, Qdrant, BM25, and disk
    with SessionLocal() as db:
        paths = {did: Path(db.get(Document, did).storage_path) for did in doc_ids}
    for did in doc_ids:
        res = client.delete(f"/api/documents/{did}")
        assert res.status_code == 200 and res.json()["deleted"] is True
        assert vector_store.count_document_points(did) == 0
        assert bm25_store.count_document_chunks(did) == 0
        assert not paths[did].exists()
        with SessionLocal() as db:
            assert db.get(Document, did) is None
            assert db.query(DocumentChunk).filter(DocumentChunk.document_id == did).count() == 0
            assert db.query(DocumentMetadata).filter(DocumentMetadata.document_id == did).count() == 0
            assert db.query(ProcessingJob).filter(ProcessingJob.document_id == did).count() == 0


def test_mixed_batch_upload_partial_success(client: TestClient) -> None:
    up = client.post(
        "/api/documents/upload",
        files=[
            ("files", ("valid_note.txt", b"Quarterly audit passed with zero findings.", "text/plain")),
            ("files", ("bad_payload.exe", b"MZ\x90\x00bad", "application/octet-stream")),
        ],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    body = up.json()
    assert len(body["uploaded"]) == 1
    assert len(body["errors"]) == 1
    assert body["errors"][0]["filename"] == "bad_payload.exe"

    did = body["uploaded"][0]["document"]["id"]
    assert client.delete(f"/api/documents/{did}").status_code == 200


# ---------------------------------------------------------------------------
# Chat, Multi-Turn Follow-up & SSE Streaming Integration
# ---------------------------------------------------------------------------


def test_chat_multiturn_streaming_suggestions_and_cascade_delete(client: TestClient) -> None:
    doc_bytes = (
        b"# Helios Reactor Telemetry\n\n"
        b"Helios-4 operates at 680 Celsius core temperature and generates 450 MW thermal output.\n\n"
        b"## Cooling Loop\n"
        b"Primary coolant flow rate is 12,400 liters per minute using molten salt.\n"
    )
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("helios_spec.md", doc_bytes, "text/markdown"))],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    doc_id = up.json()["uploaded"][0]["document"]["id"]

    # Create default-titled conversation
    conv = client.post("/api/chat/conversations", json={"title": "   ", "document_ids": [doc_id]}).json()
    assert conv["title"] == "New Document Chat"
    conv_id = conv["id"]

    # Suggestions with attached indexed document
    sug = client.get(f"/api/chat/conversations/{conv_id}/suggestions")
    assert sug.status_code == 200
    assert len(sug.json()["suggestions"]) >= 1

    # Turn 1 via SSE stream; verifies auto-title + SSE event sequence
    stream = client.post(
        f"/api/chat/conversations/{conv_id}/stream",
        json={"query": "What is the Helios-4 core temperature?"},
    )
    assert stream.status_code == 200
    raw_sse = stream.text
    assert "event: meta" in raw_sse
    assert "event: token" in raw_sse
    assert "event: citations" in raw_sse
    assert "event: done" in raw_sse

    # Extract done payload
    done_blocks = [b for b in raw_sse.split("\n\n") if "event: done" in b]
    assert len(done_blocks) == 1
    done_data_line = next(l[6:] for l in done_blocks[0].splitlines() if l.startswith("data: "))
    done_msg = json.loads(done_data_line)["assistant_message"]
    assert "680" in done_msg["content"]
    assert len(done_msg["citations"]) >= 1

    # Verify auto-title updated from first query
    convs = client.get("/api/chat/conversations").json()
    this_conv = next(c for c in convs if c["id"] == conv_id)
    assert "Helios-4" in this_conv["title"]

    # Turn 2 follow-up using pronoun ("its")
    follow = client.post(
        f"/api/chat/conversations/{conv_id}/ask",
        json={"query": "What coolant does it use?", "explanation_mode": "detailed"},
    )
    assert follow.status_code == 200
    follow_msg = follow.json()["assistant_message"]
    assert "Helios-4" in (follow_msg["rewritten_query"] or "")
    assert "molten salt" in follow_msg["content"].lower() or "12,400" in follow_msg["content"]

    # Verify message & citation persistence
    msgs = client.get(f"/api/chat/conversations/{conv_id}/messages")
    assert msgs.status_code == 200
    assert len(msgs.json()) == 4

    # Delete conversation and verify DB cascade of ChatMessage & CitationRecord
    assert client.delete(f"/api/chat/conversations/{conv_id}").status_code == 200
    with SessionLocal() as db:
        assert db.query(ChatMessage).filter(ChatMessage.conversation_id == conv_id).count() == 0
        assert db.query(CitationRecord).filter(CitationRecord.document_id == doc_id).count() == 0

    assert client.delete(f"/api/documents/{doc_id}").status_code == 200


# ---------------------------------------------------------------------------
# Intelligence Suite, Exports & Settings Persistence Integration
# ---------------------------------------------------------------------------


def test_intelligence_all_modes_exports_and_settings_roundtrip(client: TestClient) -> None:
    doc1_bytes = (
        b"# AlphaCorp FY2025 Report\n\n"
        b"AlphaCorp Inc. recorded $24.5 million revenue on 2025-11-15 with 18% net margin.\n"
        b"Lead architect Jane Doe deployed Kubernetes clusters in Frankfurt.\n"
    )
    doc2_bytes = (
        b"# AlphaCorp Audit Addendum\n\n"
        b"Independent audit confirmed $24.2 million recognized revenue and 17% net margin.\n"
    )
    up = client.post(
        "/api/documents/upload",
        files=[
            ("files", ("alpha_report.md", doc1_bytes, "text/markdown")),
            ("files", ("alpha_audit.md", doc2_bytes, "text/markdown")),
        ],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    d1 = up.json()["uploaded"][0]["document"]["id"]
    d2 = up.json()["uploaded"][1]["document"]["id"]

    # Dashboard metrics
    dash = client.get("/api/intelligence/dashboard")
    assert dash.status_code == 200
    assert dash.json()["stats"]["indexed_documents"] >= 2

    # All Summarize modes
    for mode in ("short", "detailed", "executive", "chapter", "section", "takeaways"):
        res = client.post("/api/intelligence/summarize", json={"document_ids": [d1], "mode": mode})
        assert res.status_code == 200
        assert len(res.json()["citations"]) >= 1

    # All Explain modes
    for mode in ("beginner", "simple", "technical", "step_by_step", "terminology", "examples", "passage"):
        res = client.post(
            "/api/intelligence/explain",
            json={"document_id": d1, "mode": mode, "topic_or_passage": "Kubernetes clusters"},
        )
        assert res.status_code == 200
        assert res.json()["mode"] == mode

    # Extract structured entities
    ext = client.post("/api/intelligence/extract", json={"document_id": d1})
    assert ext.status_code == 200
    sdata = ext.json()["structured_data"]
    assert "2025-11-15" in sdata["dates"]
    assert any("24.5" in str(x) for x in sdata["financial"])
    assert any("AlphaCorp" in o for o in sdata["organizations"])
    assert "Jane Doe" in sdata["names"]

    # Compare with focus
    cmp_res = client.post("/api/intelligence/compare", json={"document_ids": [d1, d2], "focus": "revenue"})
    assert cmp_res.status_code == 200
    assert len(cmp_res.json()["structured_data"]["documents"]) == 2

    # All Study modes
    for mode in ("exam_notes", "short_qa", "long_qa", "mcq", "flashcards", "practice_test", "topics", "revision"):
        stu = client.post(
            "/api/intelligence/study",
            json={"document_ids": [d1], "mode": mode, "difficulty": "advanced", "answer_length": "detailed", "num_items": 2},
        )
        assert stu.status_code == 200
        assert stu.json()["mode"] == mode

    # Export validation across all 6 formats (verify real binary signatures & history)
    sum_payload = client.post("/api/intelligence/summarize", json={"document_ids": [d1], "mode": "short"}).json()
    for fmt in ("pdf", "docx", "md", "txt", "csv", "xlsx"):
        gen = client.post(
            "/api/exports/generate",
            json={
                "title": "Alpha Report Export",
                "export_type": "summary",
                "format": fmt,
                "content": sum_payload["content"],
                "citations": sum_payload["citations"],
                "source_ids": [d1],
            },
        )
        assert gen.status_code == 200
        dl = client.get(gen.json()["download_url"])
        assert dl.status_code == 200
        if fmt == "pdf":
            assert dl.content.startswith(b"%PDF-")
        elif fmt in {"docx", "xlsx"}:
            assert dl.content.startswith(b"PK")
            assert zipfile.is_zipfile(io.BytesIO(dl.content))
        elif fmt == "csv":
            rows = list(csv.reader(io.StringIO(dl.text)))
            assert len(rows) >= 2
        else:
            assert "Alpha Report Export" in dl.text

    history = client.get("/api/exports/history")
    assert history.status_code == 200 and len(history.json()) >= 6

    # Settings roundtrip (and restore original)
    orig = client.get("/api/settings").json()
    try:
        # Ensure secret keys are never leaked in settings response
        raw_settings_str = json.dumps(orig)
        assert "gsk_" not in raw_settings_str
        assert "nvapi-" not in raw_settings_str

        upd = client.put(
            "/api/settings",
            json={"retrieval_top_k": 9, "hybrid_alpha": 0.75, "reranker_enabled": False},
        )
        assert upd.status_code == 200
        assert upd.json()["retrieval_top_k"] == 9
        assert upd.json()["hybrid_alpha"] == 0.75
        assert upd.json()["reranker_enabled"] is False
    finally:
        client.put(
            "/api/settings",
            json={
                "llm_provider": orig["llm_provider"],
                "llm_model": orig["llm_model"],
                "retrieval_top_k": orig["retrieval_top_k"],
                "similarity_threshold": orig["similarity_threshold"],
                "hybrid_alpha": orig["hybrid_alpha"],
                "reranker_enabled": orig["reranker_enabled"],
                "chunking_strategy": orig["chunking_strategy"],
                "chunk_size": orig["chunk_size"],
                "chunk_overlap": orig["chunk_overlap"],
            },
        )

    assert client.delete(f"/api/documents/{d1}").status_code == 200
    assert client.delete(f"/api/documents/{d2}").status_code == 200


# ---------------------------------------------------------------------------
# External LLM HTTP Protocol & Error-Fallback Integration
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_llm_provider_http_integrations_and_error_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    captured_requests: list[dict[str, object]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(
            {
                "url": str(request.url),
                "headers": dict(request.headers),
                "body": json.loads(request.content.decode("utf-8")),
            }
        )
        if "generativelanguage.googleapis.com" in str(request.url):
            return httpx.Response(
                200,
                json={"candidates": [{"content": {"parts": [{"text": "Gemini verified [C1]."}]}}]},
            )
        if "api.anthropic.com" in str(request.url):
            return httpx.Response(
                200,
                json={"content": [{"type": "text", "text": "Anthropic verified [C1]."}]},
            )
        if "fail.example" in str(request.url) or "api.groq.com" in str(request.url):
            if request.headers.get("authorization") == "Bearer gsk_bad_key_123456":
                return httpx.Response(500, json={"error": "upstream failure"})
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "OpenAI-compat verified [C1]."}}]},
        )

    transport = httpx.MockTransport(handler)
    orig_async_client = httpx.AsyncClient

    class PatchedAsyncClient(orig_async_client):
        def __init__(self, *args, **kwargs):
            kwargs["transport"] = transport
            super().__init__(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", PatchedAsyncClient)
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-openai-key-123456")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "AIzaTestGeminiKey1234567890")
    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "sk-ant-test-key-1234567890")
    monkeypatch.setattr(settings, "GROQ_API_KEY", "gsk_bad_key_123456")

    svc = LLMProviderService()
    msgs = [{"role": "system", "content": "Be grounded."}, {"role": "user", "content": "Summarize."}]

    txt_oai, model_oai = await svc.generate(msgs, preferred_provider="openai")
    assert txt_oai == "OpenAI-compat verified [C1]." and model_oai.startswith("openai:")

    txt_gem, model_gem = await svc.generate(msgs, preferred_provider="gemini")
    assert txt_gem == "Gemini verified [C1]." and model_gem.startswith("gemini:")

    txt_ant, model_ant = await svc.generate(msgs, preferred_provider="anthropic")
    assert txt_ant == "Anthropic verified [C1]." and model_ant.startswith("anthropic:")
    assert any(r["headers"].get("x-api-key") == "sk-ant-test-key-1234567890" for r in captured_requests)

    # Error fallback returns empty text + error-fallback marker without raising
    txt_err, model_err = await svc.generate(msgs, preferred_provider="groq")
    assert txt_err == "" and model_err == "groq:error-fallback"
