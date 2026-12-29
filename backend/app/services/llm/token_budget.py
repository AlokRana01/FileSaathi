from __future__ import annotations

import functools
from typing import Dict

import tiktoken


_MODEL_CONTEXT_WINDOWS: Dict[str, int] = {
    "gpt-4o-mini": 128_000,
    "gpt-4o": 128_000,
    "gemini-2.5-flash": 128_000,
    "gemini-2.5-pro": 128_000,
    "llama-3.3-70b-versatile": 32_768,
    "meta/llama-3.1-70b-instruct": 32_768,
    "claude-3-5-sonnet-latest": 128_000,
    "llama3.1": 16_384,
}


@functools.lru_cache(maxsize=4)
def _encoding_for_model(model_name: str):
    name = (model_name or "").lower()
    try:
        if "gpt-4o" in name:
            return tiktoken.get_encoding("o200k_base")
    except Exception:
        pass
    try:
        return tiktoken.get_encoding("cl100k_base")
    except Exception:
        return None


def count_tokens(text: str, model: str = "") -> int:
    """Model-aware token counter with safe non-ASCII/CJK character-ratio fallback."""
    if not text:
        return 0
    enc = _encoding_for_model(model)
    if enc is not None:
        try:
            return len(enc.encode(text, disallowed_special=()))
        except Exception:
            pass
    # Conservative fallback: ~2 chars per token handles dense multilingual/CJK safely
    ascii_chars = sum(1 for c in text if ord(c) < 128)
    non_ascii = len(text) - ascii_chars
    return max(1, (ascii_chars // 4) + ((non_ascii + 1) // 2))


def max_context_tokens_for_model(model: str = "", reserved_answer_tokens: int = 2048) -> int:
    window = _MODEL_CONTEXT_WINDOWS.get((model or "").strip().lower(), 16_384)
    # Reserve space for system instructions, conversation history, and completion tokens
    return max(1500, min(12_000, window - reserved_answer_tokens - 1500))
