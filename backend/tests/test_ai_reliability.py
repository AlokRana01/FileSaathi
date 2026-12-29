from __future__ import annotations

import io

import fitz
import httpx
import pytest
from ebooklib import epub
from fastapi.testclient import TestClient
from odf.opendocument import OpenDocumentText
from odf.text import H as OdfH, P as OdfP
from openpyxl import Workbook
from pptx import Presentation

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.services.llm.citation_verifier import verify_and_bind_citations
from app.services.llm.prompts import INSUFFICIENT_EVIDENCE_MSG
from app.services.llm.provider import LLMProviderService
from app.services.rag.retriever import hybrid_retriever


@pytest.fixture(autouse=True)
def clean_rate_limit() -> None:
    rate_limiter._hits.clear()
    yield
    rate_limiter._hits.clear()


def _make_epub_bytes() -> bytes:
    book = epub.EpubBook()
    book.set_identifier("filesaathi-eval-epub")
    book.set_title("Distributed Storage Guide")
    book.add_author("QA Lab")
    c1 = epub.EpubHtml(title="Consensus", file_name="chap_01.xhtml", lang="en")
    c1.content = "<html><body><h1>Consensus Protocol</h1><p>Raft requires a majority quorum of N/2 + 1 nodes.</p></body></html>"
    book.add_item(c1)
    book.spine = ["nav", c1]
    buf = io.BytesIO()
    epub.write_epub(buf, book)
    return buf.getvalue()


def _make_odt_bytes() -> bytes:
    doc = OpenDocumentText()
    doc.text.addElement(OdfH(outlinelevel=1, text="Backup Policy"))
    doc.text.addElement(OdfP(text="Immutable snapshots are retained for 180 days in cold storage."))
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_ai_rag_multiformat_citation_accuracy_and_claim_grounding(client: TestClient) -> None:
    # Multi-page PDF with distinct facts on Page 1 and Page 2
    pdf = fitz.open()
    p1 = pdf.new_page()
    p1.insert_text((72, 72), "Page One Overview\n\nOrion Reactor nominal output is 750 megawatts.")
    p2 = pdf.new_page()
    p2.insert_text((72, 72), "Page Two Cooling\n\nSecondary loop pressure limit is 14.2 megapascals.")
    pdf_bytes = pdf.tobytes()
    pdf.close()

    # Multi-sheet XLSX
    wb = Workbook()
    ws1 = wb.active
    ws1.title = "Sales"
    ws1.append(["Year", "Quarter", "Revenue"])
    ws1.append([2025, "Q3", 8900000])
    ws2 = wb.create_sheet("Headcount")
    ws2.append(["Department", "Engineers"])
    ws2.append(["Platform", 42])
    xlsx_buf = io.BytesIO()
    wb.save(xlsx_buf)

    # PPTX with Slide 1 and Slide 2 + notes
    prs = Presentation()
    s1 = prs.slides.add_slide(prs.slide_layouts[1])
    s1.shapes.title.text = "Architecture"
    s1.placeholders[1].text = "Gateway latency target is 18 milliseconds."
    s2 = prs.slides.add_slide(prs.slide_layouts[1])
    s2.shapes.title.text = "Rollout"
    s2.placeholders[1].text = "Canary deployment covers 5 percent of traffic."
    s2.notes_slide.notes_text_frame.text = "Speaker note: monitor error budget closely."
    pptx_buf = io.BytesIO()
    prs.save(pptx_buf)

    files = [
        ("files", ("reactor.pdf", pdf_bytes, "application/pdf")),
        ("files", ("finance.xlsx", xlsx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
        ("files", ("deck.pptx", pptx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.presentationml.presentation")),
        ("files", ("storage.epub", _make_epub_bytes(), "application/epub+zip")),
        ("files", ("backup.odt", _make_odt_bytes(), "application/vnd.oasis.opendocument.text")),
    ]
    up = client.post("/api/documents/upload", files=files, data={"sync": "true"})
    assert up.status_code == 200
    docs = {item["document"]["filename"]: item["document"] for item in up.json()["uploaded"]}
    assert all(d["status"] == "indexed" for d in docs.values())

    doc_ids = [d["id"] for d in docs.values()]
    conv = client.post("/api/chat/conversations", json={"title": "AI Accuracy Audit", "document_ids": doc_ids}).json()
    cid = conv["id"]

    checks = [
        ("What is the secondary loop pressure limit?", "14.2", "reactor.pdf", {"page_number": 2}),
        ("How many Platform engineers are in Headcount?", "42", "finance.xlsx", {"sheet_name": "Headcount"}),
        ("What percentage of traffic does canary deployment cover?", "5 percent", "deck.pptx", {"slide_number": 2}),
        ("What quorum does Raft require?", "N/2 + 1", "storage.epub", {"page_number": 1}),
        ("How long are immutable snapshots retained?", "180 days", "backup.odt", {"page_number": 1}),
    ]

    for query, expected_fact, expected_file, expected_loc in checks:
        res = client.post(f"/api/chat/conversations/{cid}/ask", json={"query": query, "document_ids": [docs[expected_file]["id"]]})
        assert res.status_code == 200
        msg = res.json()["assistant_message"]
        assert expected_fact.lower() in msg["content"].lower()
        assert len(msg["citations"]) >= 1
        top_cit = msg["citations"][0]
        assert top_cit["filename"] == expected_file
        assert top_cit["verified"] is True
        # Verify quoted passage actually supports the fact
        assert any(expected_fact.lower() in c["quoted_passage"].lower() for c in msg["citations"]), (
            f"Missing '{expected_fact}' in quoted_passage for {expected_file}: "
            f"{[c['quoted_passage'] for c in msg['citations']]} | answer={msg['content']!r}"
        )
        for k, v in expected_loc.items():
            assert top_cit[k] == v

    # Reproducibility check: identical query produces identical grounded citations and answer
    r1 = client.post(f"/api/chat/conversations/{cid}/ask", json={"query": "What is the secondary loop pressure limit?", "document_ids": [docs["reactor.pdf"]["id"]]})
    r2 = client.post(f"/api/chat/conversations/{cid}/ask", json={"query": "What is the secondary loop pressure limit?", "document_ids": [docs["reactor.pdf"]["id"]]})
    assert r1.json()["assistant_message"]["content"] == r2.json()["assistant_message"]["content"]

    # Unanswerable / out-of-scope question must refuse cleanly rather than hallucinating
    unans = client.post(
        f"/api/chat/conversations/{cid}/ask",
        json={"query": "Who won the 1998 FIFA World Cup final?"},
    )
    assert unans.status_code == 200
    assert INSUFFICIENT_EVIDENCE_MSG in unans.json()["assistant_message"]["content"]
    assert unans.json()["assistant_message"]["citations"] == []

    # Cleanup
    client.delete(f"/api/chat/conversations/{cid}")
    for did in doc_ids:
        client.delete(f"/api/documents/{did}")


def test_ai_corrupted_files_and_large_document_precision(client: TestClient) -> None:
    # Corrupted PDF (valid %PDF- header, garbage body), corrupted DOCX (valid PK header, invalid zip)
    up_bad = client.post(
        "/api/documents/upload",
        files=[
            ("files", ("corrupt.pdf", b"%PDF-1.4\n%%CORRUPT_BINARY_GARBAGE", "application/pdf")),
            ("files", ("corrupt.docx", b"PK\x03\x04not_a_real_docx_zip", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
        ],
        data={"sync": "true"},
    )
    assert up_bad.status_code == 200
    for item in up_bad.json()["uploaded"]:
        d = item["document"]
        assert d["status"] == "failed"
        assert d["error_message"]
        client.delete(f"/api/documents/{d['id']}")

    # Large document (200 distinct sections) retrieval needle-in-haystack accuracy
    sections = []
    for i in range(200):
        if i == 137:
            sections.append(f"## Section {i}\nProject Zephyr encryption cipher is ChaCha20-Poly1305 with 256-bit keys.")
        else:
            sections.append(f"## Section {i}\nRoutine operational metric for subsystem {i} shows nominal baseline status {i * 3}.")
    large_md = "\n\n".join(sections).encode("utf-8")

    up_lg = client.post(
        "/api/documents/upload",
        files=[("files", ("large_manual.md", large_md, "text/markdown"))],
        data={"sync": "true", "chunking_strategy": "heading_based", "chunk_size": "300", "chunk_overlap": "30"},
    )
    assert up_lg.status_code == 200
    lg_doc = up_lg.json()["uploaded"][0]["document"]
    assert lg_doc["chunk_count"] >= 40

    try:
        ret = hybrid_retriever.retrieve(
            query="What encryption cipher does Project Zephyr use?",
            document_ids=[lg_doc["id"]],
            top_k=5,
        )
        assert any("ChaCha20-Poly1305" in c["text"] for c in ret.chunks)
    finally:
        client.delete(f"/api/documents/{lg_doc['id']}")


@pytest.mark.asyncio
async def test_ai_provider_timeouts_malformed_json_and_citation_hallucination_guard(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def failing_handler(request: httpx.Request) -> httpx.Response:
        if "timeout" in request.headers.get("x-test-mode", ""):
            raise httpx.ReadTimeout("Simulated upstream timeout", request=request)
        return httpx.Response(200, content=b"{not-json")

    transport = httpx.MockTransport(failing_handler)
    orig_client = httpx.AsyncClient

    class PatchedClient(orig_client):
        def __init__(self, *args, **kwargs):
            kwargs["transport"] = transport
            super().__init__(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", PatchedClient)
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-timeout-123456")

    svc = LLMProviderService()
    text, model = await svc.generate([{"role": "user", "content": "hi"}], preferred_provider="openai")
    assert text == ""
    assert model == "openai:error-fallback"

    # Citation verifier rejects fabricated tags and measures unsupported claims
    chunks = [
        {
            "document_id": "d1",
            "chunk_id": "c1",
            "citation_tag": "[C1]",
            "citation_label": "[Spec.pdf, Page 1]",
            "filename": "Spec.pdf",
            "file_type": "pdf",
            "page_number": 1,
            "text": "Database backups run nightly at 02:00 UTC.",
            "semantic_score": 0.9,
        }
    ]
    ver = verify_and_bind_citations(
        "Database backups run nightly at 02:00 UTC [C1]. Secret hidden profit reached 999 billion dollars [C42].",
        chunks,
    )
    assert "[C42]" not in ver.cleaned_answer
    assert ver.summary["rejected_tags"] == ["[C42]"]
    assert ver.summary["unsupported_claims"] >= 1
    assert len(ver.citations) == 1
