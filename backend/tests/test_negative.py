from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.rate_limit import rate_limiter


@pytest.fixture(autouse=True)
def clean_rate_limiter() -> None:
    rate_limiter._hits.clear()
    yield
    rate_limiter._hits.clear()


# ---------------------------------------------------------------------------
# Upload & File Validation Negative Tests
# ---------------------------------------------------------------------------


def test_negative_upload_empty_missing_invalid_and_disguised_files(client: TestClient) -> None:
    # Missing files field
    assert client.post("/api/documents/upload").status_code == 422

    # 0-byte file
    res_empty = client.post(
        "/api/documents/upload",
        files=[("files", ("empty.txt", b"", "text/plain"))],
    )
    assert res_empty.status_code == 400
    assert "empty" in res_empty.json()["detail"].lower()

    # Unsupported extension
    res_unsup = client.post(
        "/api/documents/upload",
        files=[("files", ("script.py", b"print('hi')", "text/x-python"))],
    )
    assert res_unsup.status_code == 400

    # Disguised executable inside .txt
    res_mz = client.post(
        "/api/documents/upload",
        files=[("files", ("notes.txt", b"MZ\x90\x00binary_payload", "text/plain"))],
    )
    assert res_mz.status_code == 400

    # Disguised shell script inside .md
    res_sh = client.post(
        "/api/documents/upload",
        files=[("files", ("readme.md", b"#!/bin/sh\necho pwn", "text/markdown"))],
    )
    assert res_sh.status_code == 400

    # Invalid PDF magic header
    res_pdf = client.post(
        "/api/documents/upload",
        files=[("files", ("broken.pdf", b"plain text pretending to be pdf", "application/pdf"))],
    )
    assert res_pdf.status_code == 400

    # Unexpected type for chunk_size form field
    res_type = client.post(
        "/api/documents/upload",
        files=[("files", ("ok.txt", b"valid text", "text/plain"))],
        data={"chunk_size": "not_an_int"},
    )
    assert res_type.status_code == 422


def test_negative_whitespace_only_and_malformed_json_xxe_xml_ingestion(client: TestClient) -> None:
    # Whitespace-only TXT passes byte check, fails gracefully in ingestion pipeline -> status='failed'
    ws = client.post(
        "/api/documents/upload",
        files=[("files", ("blank_spaces.txt", b"   \n\t   ", "text/plain"))],
        data={"sync": "true"},
    )
    assert ws.status_code == 200
    ws_doc = ws.json()["uploaded"][0]["document"]
    assert ws_doc["status"] == "failed"
    assert ws_doc["error_message"]
    assert client.delete(f"/api/documents/{ws_doc['id']}").status_code == 200

    # Malformed JSON marks document failed cleanly
    bad_json = client.post(
        "/api/documents/upload",
        files=[("files", ("corrupt.json", b"{invalid: json", "application/json"))],
        data={"sync": "true"},
    )
    assert bad_json.status_code == 200
    j_doc = bad_json.json()["uploaded"][0]["document"]
    assert j_doc["status"] == "failed"
    assert client.delete(f"/api/documents/{j_doc['id']}").status_code == 200

    # XXE XML payload blocked by defusedxml -> status='failed'
    xxe = b'<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><root>&xxe;</root>'
    bad_xml = client.post(
        "/api/documents/upload",
        files=[("files", ("xxe.xml", xxe, "application/xml"))],
        data={"sync": "true"},
    )
    assert bad_xml.status_code == 200
    x_doc = bad_xml.json()["uploaded"][0]["document"]
    assert x_doc["status"] == "failed"
    assert client.delete(f"/api/documents/{x_doc['id']}").status_code == 200


# ---------------------------------------------------------------------------
# 404 Nonexistent Resource & Query Validation Negative Tests
# ---------------------------------------------------------------------------


def test_negative_nonexistent_ids_and_invalid_pagination(client: TestClient) -> None:
    fake_id = "00000000-0000-0000-0000-999999999999"

    assert client.get(f"/api/documents/{fake_id}").status_code == 404
    assert client.get(f"/api/documents/{fake_id}/content").status_code == 404
    assert client.get(f"/api/documents/{fake_id}/file").status_code == 404
    assert client.post(f"/api/documents/{fake_id}/reindex", json={}).status_code == 404
    assert client.delete(f"/api/documents/{fake_id}").status_code == 404

    assert client.patch(f"/api/chat/conversations/{fake_id}", json={"title": "X"}).status_code == 404
    assert client.delete(f"/api/chat/conversations/{fake_id}").status_code == 404
    assert client.get(f"/api/chat/conversations/{fake_id}/messages").status_code == 404
    assert client.get(f"/api/chat/conversations/{fake_id}/suggestions").status_code == 404
    assert client.post(f"/api/chat/conversations/{fake_id}/ask", json={"query": "hello"}).status_code == 404
    assert client.post(f"/api/chat/conversations/{fake_id}/stream", json={"query": "hello"}).status_code == 404

    assert client.get(f"/api/intelligence/analytics/{fake_id}").status_code == 404
    assert client.get(f"/api/exports/{fake_id}/download").status_code == 404

    # Out-of-bounds pagination
    assert client.get("/api/documents", params={"page": 0}).status_code == 422
    assert client.get("/api/documents", params={"page_size": 500}).status_code == 422


def test_negative_chat_intelligence_export_settings_validation(client: TestClient) -> None:
    # Malformed JSON body
    bad_raw = client.post(
        "/api/chat/conversations",
        content=b"{not valid json",
        headers={"Content-Type": "application/json"},
    )
    assert bad_raw.status_code == 422

    conv = client.post("/api/chat/conversations", json={"title": "Neg Chat", "document_ids": []}).json()
    cid = conv["id"]

    # Empty query & missing query & whitespace-only query
    assert client.post(f"/api/chat/conversations/{cid}/ask", json={}).status_code == 422
    assert client.post(f"/api/chat/conversations/{cid}/ask", json={"query": ""}).status_code == 422
    assert client.post(f"/api/chat/conversations/{cid}/ask", json={"query": "   "}).status_code == 422
    assert client.post(f"/api/chat/conversations/{cid}/ask", json={"query": "x" * 4001}).status_code == 422
    assert client.post(f"/api/chat/conversations/{cid}/ask", json={"query": "hello", "top_k": 0}).status_code == 422

    assert client.delete(f"/api/chat/conversations/{cid}").status_code == 200

    # Intelligence negative cases
    assert client.post("/api/intelligence/summarize", json={"document_ids": []}).status_code == 422
    assert client.post("/api/intelligence/summarize", json={"document_ids": ["nonexistent"]}).status_code == 404
    assert client.post("/api/intelligence/explain", json={"document_id": "nonexistent", "topic_or_passage": "x"}).status_code == 404
    assert client.post("/api/intelligence/extract", json={"document_id": "nonexistent"}).status_code == 404
    assert client.post("/api/intelligence/compare", json={"document_ids": ["only-one"]}).status_code == 422
    assert client.post("/api/intelligence/study", json={"document_ids": ["d1"], "num_items": 0}).status_code == 422
    assert client.post("/api/intelligence/study", json={"document_ids": ["d1"], "num_items": 21}).status_code == 422

    # Compare with duplicate identical ID must reject with 400 (< 2 unique docs)
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("single.txt", b"Single doc text for compare negative test.", "text/plain"))],
        data={"sync": "true"},
    )
    did = up.json()["uploaded"][0]["document"]["id"]
    dup_cmp = client.post("/api/intelligence/compare", json={"document_ids": [did, did]})
    assert dup_cmp.status_code == 400
    assert client.delete(f"/api/documents/{did}").status_code == 200

    # Export invalid format & path-traversal title containment
    bad_exp = client.post("/api/exports/generate", json={"title": "Bad", "format": "exe", "content": "hi"})
    assert bad_exp.status_code == 400

    trav_exp = client.post(
        "/api/exports/generate",
        json={"title": "../../outside_secret", "format": "txt", "content": "safe"},
    )
    assert trav_exp.status_code == 200
    dl = client.get(trav_exp.json()["download_url"])
    assert dl.status_code == 200
    assert "outside_secret" in dl.text

    # Settings validation boundaries & unexpected types
    assert client.put("/api/settings", json={"retrieval_top_k": 0}).status_code == 422
    assert client.put("/api/settings", json={"retrieval_top_k": 21}).status_code == 422
    assert client.put("/api/settings", json={"similarity_threshold": -0.1}).status_code == 422
    assert client.put("/api/settings", json={"similarity_threshold": 1.1}).status_code == 422
    assert client.put("/api/settings", json={"hybrid_alpha": 2.0}).status_code == 422
    assert client.put("/api/settings", json={"chunk_size": 100}).status_code == 422
    assert client.put("/api/settings", json={"chunk_overlap": "bad"}).status_code == 422


# ---------------------------------------------------------------------------
# Rate Limiting & Secret Leakage Negative Tests
# ---------------------------------------------------------------------------


def test_negative_rate_limit_enforcement_and_no_secret_exposure(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rate_limiter, "max_requests", 5)
    rate_limiter._hits.clear()

    for _ in range(5):
        assert client.get("/api/settings").status_code == 200

    blocked = client.get("/api/settings")
    assert blocked.status_code == 429
    assert "Rate limit exceeded" in blocked.json()["detail"]

    # Secret non-exposure in health & settings even when keys are configured
    monkeypatch.setattr(settings, "GROQ_API_KEY", "gsk_secret_do_not_leak_999999")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-secret-do-not-leak-999999")
    rate_limiter._hits.clear()

    health_text = json.dumps(client.get("/api/health").json())
    settings_text = json.dumps(client.get("/api/settings").json())
    assert "gsk_secret_do_not_leak_999999" not in health_text
    assert "sk-secret-do-not-leak_999999" not in health_text
    assert "gsk_secret_do_not_leak_999999" not in settings_text
    assert "sk-secret-do-not-leak_999999" not in settings_text
