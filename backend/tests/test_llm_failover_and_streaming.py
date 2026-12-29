from __future__ import annotations

import httpx
import pytest

from app.core.config import settings
from app.core.rate_limit import InMemoryRateLimiter
from app.services.llm.provider import LLMProviderService
from app.services.llm.token_budget import count_tokens, max_context_tokens_for_model
from app.services.rag.context_builder import build_rag_context


@pytest.mark.asyncio
async def test_llm_retry_failover_and_null_content_handling(monkeypatch: pytest.MonkeyPatch) -> None:
    svc = LLMProviderService()
    calls: list[str] = []

    class _MockResponse:
        def __init__(self, status_code: int, payload: dict) -> None:
            self.status_code = status_code
            self._payload = payload

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return self._payload

    class _MockAsyncClient:
        def __init__(self, *args, **kwargs) -> None:
            self.is_closed = False

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url: str, headers=None, json=None):
            calls.append(url)
            # First two attempts on OpenAI return transient 429 then null content -> triggers Groq failover
            if "api.openai.com" in url:
                if len([c for c in calls if "api.openai.com" in c]) == 1:
                    return _MockResponse(429, {"error": "rate limit"})
                return _MockResponse(200, {"choices": [{"message": {"content": None}}]})
            if "api.groq.com" in url:
                return _MockResponse(200, {"choices": [{"message": {"content": "Recovered via Groq [C1]"}}]})
            return _MockResponse(500, {})

        async def aclose(self) -> None:
            self.is_closed = True

    monkeypatch.setattr(settings, "LLM_PROVIDER", "auto")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-openai-key")
    monkeypatch.setattr(settings, "GROQ_API_KEY", "gsk-test-groq-key")
    monkeypatch.setattr(settings, "NVIDIA_API_KEY", "")
    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "")
    svc._client = _MockAsyncClient()  # bypasses real network completely

    text, model_used = await svc.generate(
        messages=[{"role": "user", "content": "Summarize key findings"}],
        preferred_provider="auto",
    )
    assert "Recovered via Groq" in text
    assert model_used.startswith("groq:")
    # Verify OpenAI retried on 429 before failing over on null content
    assert len([c for c in calls if "api.openai.com" in c]) == 2


@pytest.mark.asyncio
async def test_llm_openai_compat_sse_streaming(monkeypatch: pytest.MonkeyPatch) -> None:
    svc = LLMProviderService()

    class _FakeStreamResp:
        def raise_for_status(self) -> None:
            return None

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def aiter_lines(self):
            yield 'data: {"choices":[{"delta":{"content":"Hello "}}]}'
            yield 'data: {"choices":[{"delta":{"content":"world [C1]"}}]}'
            yield "data: [DONE]"

    class _FakeStreamClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method, url, headers=None, json=None):
            return _FakeStreamResp()

    monkeypatch.setattr(httpx, "AsyncClient", _FakeStreamClient)
    tokens = []
    async for piece in svc.stream_openai_compat(
        base_url="https://api.openai.com/v1",
        api_key="sk-test",
        model="gpt-4o-mini",
        messages=[{"role": "user", "content": "hi"}],
        temperature=0.1,
        max_tokens=100,
    ):
        tokens.append(piece)

    assert "".join(tokens) == "Hello world [C1]"


def test_token_budgeting_cjk_and_rate_limiter_lru_bound() -> None:
    # Multilingual / CJK & ASCII token counting
    ascii_toks = count_tokens("Encryption key rotation happens every ninety days.")
    cjk_toks = count_tokens("暗号鍵のローテーションは90日ごとに実施されます。")
    assert ascii_toks >= 5
    assert cjk_toks >= 10
    assert max_context_tokens_for_model("gpt-4o-mini") >= 4000

    # Context builder trims cleanly within tight token budget
    huge_chunks = [
        {"chunk_id": f"c{i}", "document_id": "d1", "filename": "big.md", "file_type": "md", "text": ("policy rule detail " * 200)}
        for i in range(6)
    ]
    ctx, tagged = build_rag_context(huge_chunks, max_context_tokens=400)
    assert len(tagged) >= 1
    assert len(tagged) < 6
    assert "untrusted_document_evidence" in ctx

    # Rate limiter bounds unique client entries via LRU eviction
    rl = InMemoryRateLimiter(max_requests_per_minute=10, max_clients=3, namespace="test")
    for ip in ("1.1.1.1", "2.2.2.2", "3.3.3.3", "4.4.4.4"):
        rl.check(ip)
    assert len(rl._hits) <= 3
    assert "1.1.1.1" not in rl._hits


def test_stream_mid_failure_emits_reset_event_before_retry_answer(client, monkeypatch: pytest.MonkeyPatch) -> None:
    """Issue H: If live SSE streaming fails after emitting partial tokens, emit 'event: reset' before retry tokens."""
    from app.api.routes import chat as chat_route
    from app.services.llm.provider import llm_provider

    up = client.post(
        "/api/documents/upload",
        files=[("files", ("sse_retry.md", b"# Policy\nBackup retention is 30 days.", "text/markdown"))],
        data={"sync": "true"},
    )
    assert up.status_code == 200
    doc_id = up.json()["uploaded"][0]["document"]["id"]
    conv = client.post("/api/chat/conversations", json={"title": "SSE Retry", "document_ids": [doc_id]}).json()

    async def _failing_stream(*args, **kwargs):
        yield "Partial broken "
        raise RuntimeError("mid-stream disconnect")

    async def _fallback_generate(*args, **kwargs):
        return "Backup retention is 30 days [C1].", "openai:fallback-recovered"

    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-sse-retry")
    monkeypatch.setattr(settings, "LLM_PROVIDER", "openai")
    monkeypatch.setattr(llm_provider, "resolve_provider", lambda pref_p, pref_m: ("openai", "gpt-4o-mini"))
    monkeypatch.setattr(llm_provider, "stream_openai_compat", _failing_stream)
    monkeypatch.setattr(llm_provider, "generate", _fallback_generate)
    _ = chat_route

    try:
        res = client.post(
            f"/api/chat/conversations/{conv['id']}/stream",
            json={"query": "What is the backup retention?", "document_ids": [doc_id], "explanation_mode": "standard"},
        )
        assert res.status_code == 200
        body = res.text
        assert "Partial broken " in body
        assert "event: reset" in body, f"Expected 'event: reset' before fallback tokens, got:\n{body}"
        reset_idx = body.index("event: reset")
        after_reset = body[reset_idx:]
        assert "Backup retention is 30 days" in after_reset
    finally:
        client.delete(f"/api/chat/conversations/{conv['id']}")
        client.delete(f"/api/documents/{doc_id}")
