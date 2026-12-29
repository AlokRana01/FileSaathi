from __future__ import annotations

from fastapi.testclient import TestClient


def test_end_to_end_document_chat_intelligence_export_and_delete(client: TestClient) -> None:
    # 1. Health check
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    # 2. Upload two Markdown/CSV documents synchronously
    doc1 = b"# Cloud Security Policy\n\nAll production databases must rotate encryption keys every 90 days.\nMulti-factor authentication is mandatory for all administrators.\n"
    doc2 = b"# Vendor Security Standard\n\nVendors must rotate encryption keys every 30 days and maintain SOC2 Type II compliance.\n"

    up = client.post(
        "/api/documents/upload",
        files=[
            ("files", ("security_policy.md", doc1, "text/markdown")),
            ("files", ("vendor_standard.md", doc2, "text/markdown")),
        ],
        data={"sync": "true", "chunking_strategy": "heading_based"},
    )
    assert up.status_code == 200
    payload = up.json()
    assert len(payload["uploaded"]) == 2
    d1_id = payload["uploaded"][0]["document"]["id"]
    d2_id = payload["uploaded"][1]["document"]["id"]
    assert payload["uploaded"][0]["document"]["status"] == "indexed"

    # 3. Duplicate detection
    dup = client.post(
        "/api/documents/upload",
        files=[("files", ("security_policy_copy.md", doc1, "text/markdown"))],
        data={"sync": "true"},
    )
    assert dup.status_code == 200
    assert dup.json()["uploaded"][0]["duplicate"] is True

    # 4. Create conversation & ask grounded question + follow-up
    conv_res = client.post(
        "/api/chat/conversations",
        json={"title": "Policy Review", "document_ids": [d1_id, d2_id]},
    )
    assert conv_res.status_code == 200
    conv_id = conv_res.json()["id"]

    ask_res = client.post(
        f"/api/chat/conversations/{conv_id}/ask",
        json={"query": "How often must encryption keys be rotated?"},
    )
    assert ask_res.status_code == 200
    assistant_msg = ask_res.json()["assistant_message"]
    assert "90 days" in assistant_msg["content"] or "30 days" in assistant_msg["content"]
    assert len(assistant_msg["citations"]) >= 1

    # 5. Streaming endpoint check
    stream_res = client.post(
        f"/api/chat/conversations/{conv_id}/stream",
        json={"query": "What about multi-factor authentication?"},
    )
    assert stream_res.status_code == 200
    assert "event: done" in stream_res.text

    # 6. Intelligence Suite: Summarize, Explain, Extract, Compare, Study, Analytics
    sum_res = client.post("/api/intelligence/summarize", json={"document_ids": [d1_id], "mode": "executive"})
    assert sum_res.status_code == 200
    assert len(sum_res.json()["citations"]) >= 1

    exp_res = client.post(
        "/api/intelligence/explain",
        json={"document_id": d1_id, "mode": "beginner", "topic_or_passage": "encryption keys"},
    )
    assert exp_res.status_code == 200

    ext_res = client.post("/api/intelligence/extract", json={"document_id": d1_id})
    assert ext_res.status_code == 200

    cmp_res = client.post("/api/intelligence/compare", json={"document_ids": [d1_id, d2_id]})
    assert cmp_res.status_code == 200
    assert "security_policy.md" in cmp_res.json()["content"]

    stu_res = client.post(
        "/api/intelligence/study",
        json={"document_ids": [d1_id], "mode": "mcq", "difficulty": "intermediate", "answer_length": "short", "num_items": 2},
    )
    assert stu_res.status_code == 200

    ana_res = client.get(f"/api/intelligence/analytics/{d1_id}")
    assert ana_res.status_code == 200
    assert ana_res.json()["analytics"]["word_count"] > 10

    # 7. Export Center (PDF, DOCX, MD, XLSX)
    for fmt in ("pdf", "docx", "md", "txt", "csv", "xlsx"):
        ex = client.post(
            "/api/exports/generate",
            json={
                "title": "Security Export",
                "export_type": "summary",
                "format": fmt,
                "content": sum_res.json()["content"],
                "citations": sum_res.json()["citations"],
                "source_ids": [d1_id],
            },
        )
        assert ex.status_code == 200
        dl = client.get(ex.json()["download_url"])
        assert dl.status_code == 200
        assert len(dl.content) > 10

    # 8. Delete documents and confirm full removal
    del1 = client.delete(f"/api/documents/{d1_id}")
    del2 = client.delete(f"/api/documents/{d2_id}")
    assert del1.status_code == 200 and del1.json()["deleted"] is True
    assert del2.status_code == 200 and del2.json()["deleted"] is True
    assert client.get(f"/api/documents/{d1_id}").status_code == 404


def test_spreadsheet_qa_viewer_and_error_handling(client: TestClient) -> None:
    csv_bytes = b"Department,Quarter,Budget_USD\nEngineering,Q1,320000\nMarketing,Q1,145000\n"
    up = client.post(
        "/api/documents/upload",
        files=[("files", ("budgets.csv", csv_bytes, "text/csv"))],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    doc_id = up.json()["uploaded"][0]["document"]["id"]

    # Viewer content + raw file endpoint
    content_res = client.get(f"/api/documents/{doc_id}/content")
    assert content_res.status_code == 200
    assert len(content_res.json()["chunks"]) >= 1
    assert content_res.json()["chunks"][0]["sheet_name"] == "CSV"

    file_res = client.get(f"/api/documents/{doc_id}/file")
    assert file_res.status_code == 200
    assert b"Engineering" in file_res.content

    # Re-index with recursive strategy
    re_res = client.post(f"/api/documents/{doc_id}/reindex?sync=true", json={"chunking_strategy": "recursive"})
    assert re_res.status_code == 200
    assert re_res.json()["chunking_strategy"] == "recursive"

    # Conversation rename & delete
    conv = client.post("/api/chat/conversations", json={"title": "Budget Chat", "document_ids": [doc_id]}).json()
    ren = client.patch(f"/api/chat/conversations/{conv['id']}", json={"title": "Q1 Budgets"})
    assert ren.status_code == 200 and ren.json()["title"] == "Q1 Budgets"
    ask = client.post(
        f"/api/chat/conversations/{conv['id']}/ask",
        json={"query": "What is the Engineering Q1 budget?"},
    )
    assert ask.status_code == 200
    assert "320000" in ask.json()["assistant_message"]["content"]
    assert client.delete(f"/api/chat/conversations/{conv['id']}").status_code == 200

    # Invalid file rejection
    bad = client.post(
        "/api/documents/upload",
        files=[("files", ("evil.exe", b"MZ\x90\x00bad", "application/octet-stream"))],
    )
    assert bad.status_code == 400

    # Cleanup
    assert client.delete(f"/api/documents/{doc_id}").status_code == 200

