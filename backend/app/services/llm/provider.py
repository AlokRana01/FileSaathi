from __future__ import annotations

import asyncio
import json
from typing import AsyncIterator, Dict, List, Optional

import httpx

from app.core.config import settings
from app.core.logging import logger
from app.schemas.settings import ProviderStatus


_TRANSIENT_STATUS_CODES = {429, 502, 503, 504}
_PROVIDER_ORDER = ("gemini", "openai", "groq", "nvidia", "anthropic")
_ORIG_HTTPX_ASYNC_CLIENT = httpx.AsyncClient


class LLMProviderError(RuntimeError):
    def __init__(self, category: str, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.category = category
        self.retryable = retryable


class LLMProviderService:
    """Unified async LLM abstraction with connection pooling, retries, failover, and SSE token streaming."""

    def __init__(self) -> None:
        self._client: Optional[httpx.AsyncClient] = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or getattr(self._client, "is_closed", False):
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(connect=5.0, read=60.0, write=15.0, pool=5.0),
                limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
            )
        return self._client

    async def aclose(self) -> None:
        if self._client is not None and not self._client.is_closed:
            await self._client.aclose()
        self._client = None

    def _api_key_for(self, provider: str) -> str:
        mapping = {
            "gemini": settings.GEMINI_API_KEY,
            "openai": settings.OPENAI_API_KEY,
            "groq": settings.GROQ_API_KEY,
            "nvidia": settings.NVIDIA_API_KEY,
            "anthropic": settings.ANTHROPIC_API_KEY,
        }
        return (mapping.get(provider) or "").strip()

    def _default_model_for(self, provider: str) -> str:
        mapping = {
            "gemini": settings.GEMINI_MODEL,
            "openai": settings.OPENAI_MODEL,
            "groq": settings.GROQ_MODEL,
            "nvidia": settings.NVIDIA_MODEL,
            "anthropic": settings.ANTHROPIC_MODEL,
            "ollama": settings.OLLAMA_MODEL,
        }
        return mapping.get(provider, "local-grounded-extractive-v1")

    def get_provider_statuses(self) -> List[ProviderStatus]:
        return [
            ProviderStatus(
                name="gemini",
                configured=bool(settings.GEMINI_API_KEY.strip()),
                model=settings.GEMINI_MODEL,
                requires_api_key=True,
                env_var="GEMINI_API_KEY",
            ),
            ProviderStatus(
                name="openai",
                configured=bool(settings.OPENAI_API_KEY.strip()),
                model=settings.OPENAI_MODEL,
                requires_api_key=True,
                env_var="OPENAI_API_KEY",
            ),
            ProviderStatus(
                name="groq",
                configured=bool(settings.GROQ_API_KEY.strip()),
                model=settings.GROQ_MODEL,
                requires_api_key=True,
                env_var="GROQ_API_KEY",
            ),
            ProviderStatus(
                name="nvidia",
                configured=bool(settings.NVIDIA_API_KEY.strip()),
                model=settings.NVIDIA_MODEL,
                requires_api_key=True,
                env_var="NVIDIA_API_KEY",
            ),
            ProviderStatus(
                name="anthropic",
                configured=bool(settings.ANTHROPIC_API_KEY.strip()),
                model=settings.ANTHROPIC_MODEL,
                requires_api_key=True,
                env_var="ANTHROPIC_API_KEY",
            ),
            ProviderStatus(
                name="ollama",
                configured=False,
                model=settings.OLLAMA_MODEL,
                requires_api_key=False,
                env_var="OLLAMA_BASE_URL",
            ),
            ProviderStatus(
                name="extractive",
                configured=True,
                model="local-grounded-extractive-v1",
                requires_api_key=False,
                env_var=None,
            ),
        ]

    def resolve_provider(
        self,
        preferred_provider: Optional[str] = None,
        preferred_model: Optional[str] = None,
    ) -> tuple[str, str]:
        prov = (preferred_provider or settings.LLM_PROVIDER or "auto").lower()
        if prov == "auto":
            for cand in _PROVIDER_ORDER:
                if self._api_key_for(cand):
                    return cand, preferred_model or self._default_model_for(cand)
            return "extractive", "local-grounded-extractive-v1"

        if prov in _PROVIDER_ORDER and self._api_key_for(prov):
            return prov, preferred_model or self._default_model_for(prov)
        if prov == "ollama":
            return "ollama", preferred_model or settings.OLLAMA_MODEL
        return "extractive", "local-grounded-extractive-v1"

    def _candidate_chain(
        self,
        preferred_provider: Optional[str],
        preferred_model: Optional[str],
    ) -> List[tuple[str, str]]:
        prov, model = self.resolve_provider(preferred_provider, preferred_model)
        if prov == "extractive":
            return [("extractive", "local-grounded-extractive-v1")]
        chain = [(prov, model)]
        pref_mode = (preferred_provider or settings.LLM_PROVIDER or "auto").lower()
        if pref_mode == "auto":
            for cand in _PROVIDER_ORDER:
                if cand != prov and self._api_key_for(cand):
                    chain.append((cand, self._default_model_for(cand)))
        return chain

    async def _post_with_retry(
        self,
        url: str,
        *,
        headers: Dict[str, str],
        payload: Dict[str, object],
        max_retries: int = 2,
    ) -> Dict[str, object]:
        last_err: Optional[Exception] = None
        # Check if httpx.AsyncClient was monkeypatched in tests
        patched_client = httpx.AsyncClient is not _ORIG_HTTPX_ASYNC_CLIENT
        for attempt in range(max_retries + 1):
            try:
                if patched_client:
                    async with httpx.AsyncClient(timeout=60.0) as tmp_client:
                        resp = await tmp_client.post(url, headers=headers, json=payload)
                else:
                    client = self._get_client()
                    resp = await client.post(url, headers=headers, json=payload)

                if resp.status_code in _TRANSIENT_STATUS_CODES:
                    cat = "rate_limited" if resp.status_code == 429 else "server_error"
                    raise LLMProviderError(cat, f"Upstream HTTP {resp.status_code}", retryable=True)
                if resp.status_code in {401, 403}:
                    raise LLMProviderError("auth_error", f"Provider authentication failed ({resp.status_code})", retryable=False)
                if 400 <= resp.status_code < 500:
                    raise LLMProviderError("client_error", f"Provider rejected request ({resp.status_code})", retryable=False)
                resp.raise_for_status()
                try:
                    data = resp.json()
                except Exception as exc:
                    raise LLMProviderError("malformed_response", f"Invalid JSON from provider: {exc}", retryable=False) from exc
                if not isinstance(data, dict):
                    raise LLMProviderError("malformed_response", "Provider response was not a JSON object.", retryable=False)
                return data
            except LLMProviderError as exc:
                last_err = exc
                if not exc.retryable or attempt >= max_retries:
                    raise
            except (httpx.TimeoutException, httpx.ConnectError) as exc:
                last_err = LLMProviderError("timeout", str(exc), retryable=True)
                if attempt >= max_retries:
                    raise last_err from exc
            await asyncio.sleep(0.15 * (2**attempt))
        raise last_err or LLMProviderError("unknown", "Request failed")

    async def generate(
        self,
        messages: List[Dict[str, str]],
        preferred_provider: Optional[str] = None,
        preferred_model: Optional[str] = None,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> tuple[str, str]:
        chain = self._candidate_chain(preferred_provider, preferred_model)
        temp = settings.LLM_TEMPERATURE if temperature is None else temperature
        m_tok = settings.LLM_MAX_TOKENS if max_tokens is None else max_tokens

        if chain[0][0] == "extractive":
            return "", "local-grounded-extractive-v1"

        first_provider = chain[0][0]
        for idx, (provider, model) in enumerate(chain):
            try:
                text = await self._dispatch_once(
                    provider=provider,
                    model=model,
                    messages=messages,
                    temperature=temp,
                    max_tokens=m_tok,
                )
                if text:
                    return text, f"{provider}:{model}"
                raise LLMProviderError("malformed_response", f"Provider '{provider}' returned empty text.", retryable=False)
            except LLMProviderError as exc:
                logger.warning(
                    f"LLM provider '{provider}' failed [category={exc.category}] ({exc}); "
                    + ("failing over to next configured provider." if idx + 1 < len(chain) else "falling back to grounded extractive mode.")
                )
            except Exception as exc:
                logger.warning(f"LLM provider '{provider}' unexpected failure ({exc}); falling back.")

        return "", f"{first_provider}:error-fallback"

    async def _dispatch_once(
        self,
        *,
        provider: str,
        model: str,
        messages: List[Dict[str, str]],
        temperature: float,
        max_tokens: int,
    ) -> str:
        if provider == "openai":
            return await self._call_openai_compat(
                base_url="https://api.openai.com/v1",
                api_key=settings.OPENAI_API_KEY,
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
            )
        if provider == "groq":
            return await self._call_openai_compat(
                base_url="https://api.groq.com/openai/v1",
                api_key=settings.GROQ_API_KEY,
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
            )
        if provider == "nvidia":
            return await self._call_openai_compat(
                base_url="https://integrate.api.nvidia.com/v1",
                api_key=settings.NVIDIA_API_KEY,
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
            )
        if provider == "ollama":
            return await self._call_openai_compat(
                base_url=settings.OLLAMA_BASE_URL.rstrip("/"),
                api_key="ollama",
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
            )
        if provider == "gemini":
            return await self._call_gemini(
                api_key=settings.GEMINI_API_KEY,
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
            )
        if provider == "anthropic":
            return await self._call_anthropic(
                api_key=settings.ANTHROPIC_API_KEY,
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
            )
        return ""

    async def stream_openai_compat(
        self,
        base_url: str,
        api_key: str,
        model: str,
        messages: List[Dict[str, str]],
        temperature: float,
        max_tokens: int,
    ) -> AsyncIterator[str]:
        url = f"{base_url}/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": True,
        }
        patched_client = httpx.AsyncClient is not _ORIG_HTTPX_ASYNC_CLIENT
        if patched_client:
            async with httpx.AsyncClient(timeout=httpx.Timeout(connect=5.0, read=60.0, write=15.0, pool=5.0)) as client:
                async with client.stream("POST", url, headers=headers, json=payload) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if data_str == "[DONE]":
                            break
                        try:
                            chunk = json.loads(data_str)
                            delta = (chunk.get("choices") or [{}])[0].get("delta") or {}
                            piece = delta.get("content")
                            if isinstance(piece, str) and piece:
                                yield piece
                        except Exception as exc:
                            logger.warning(f"Skipping malformed SSE chunk from {url}: {exc}")
                            continue
        else:
            client = self._get_client()
            async with client.stream("POST", url, headers=headers, json=payload) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    data_str = line[5:].strip()
                    if data_str == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data_str)
                        delta = (chunk.get("choices") or [{}])[0].get("delta") or {}
                        piece = delta.get("content")
                        if isinstance(piece, str) and piece:
                            yield piece
                    except Exception as exc:
                        logger.warning(f"Skipping malformed SSE chunk from {url}: {exc}")
                        continue

    async def stream_text_tokens(self, text: str, chunk_words: int = 4) -> AsyncIterator[str]:
        words = text.split(" ")
        for i in range(0, len(words), chunk_words):
            piece = " ".join(words[i : i + chunk_words])
            if i + chunk_words < len(words):
                piece += " "
            yield piece
            await asyncio.sleep(0.01)

    async def _call_openai_compat(
        self,
        base_url: str,
        api_key: str,
        model: str,
        messages: List[Dict[str, str]],
        temperature: float,
        max_tokens: int,
    ) -> str:
        url = f"{base_url}/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        data = await self._post_with_retry(url, headers=headers, payload=payload)
        choices = data.get("choices")
        if not isinstance(choices, list) or not choices:
            raise LLMProviderError("malformed_response", "OpenAI-compat response contained no choices.")
        msg = choices[0].get("message") if isinstance(choices[0], dict) else None
        content = msg.get("content") if isinstance(msg, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise LLMProviderError("malformed_response", "OpenAI-compat response returned empty/null content.")
        return content.strip()

    async def _call_gemini(
        self,
        api_key: str,
        model: str,
        messages: List[Dict[str, str]],
        temperature: float,
        max_tokens: int,
    ) -> str:
        system_parts = [m["content"] for m in messages if m["role"] == "system"]
        contents = []
        for m in messages:
            if m["role"] == "system":
                continue
            role = "model" if m["role"] == "assistant" else "user"
            contents.append({"role": role, "parts": [{"text": m["content"]}]})

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}
        payload: Dict[str, object] = {
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if system_parts:
            payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_parts)}]}

        data = await self._post_with_retry(url, headers=headers, payload=payload)
        candidates = data.get("candidates") or []
        if not candidates or not isinstance(candidates, list):
            raise LLMProviderError("malformed_response", f"Gemini returned no candidates: {json.dumps(data)[:250]}")
        parts = (candidates[0].get("content") or {}).get("parts") or []
        return "".join(str(p.get("text") or "") for p in parts if isinstance(p, dict)).strip()

    async def _call_anthropic(
        self,
        api_key: str,
        model: str,
        messages: List[Dict[str, str]],
        temperature: float,
        max_tokens: int,
    ) -> str:
        system_text = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
        chat_msgs = [
            {"role": m["role"], "content": m["content"]}
            for m in messages
            if m["role"] in {"user", "assistant"}
        ]
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        payload = {
            "model": model,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "system": system_text,
            "messages": chat_msgs,
        }
        data = await self._post_with_retry("https://api.anthropic.com/v1/messages", headers=headers, payload=payload)
        blocks = data.get("content") or []
        if not isinstance(blocks, list):
            raise LLMProviderError("malformed_response", "Anthropic returned invalid content blocks.")
        return "".join(str(b.get("text") or "") for b in blocks if isinstance(b, dict) and b.get("type") == "text").strip()


llm_provider = LLMProviderService()
