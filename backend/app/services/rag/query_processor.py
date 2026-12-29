from __future__ import annotations

import re
from typing import List, Optional, Tuple


_FOLLOWUP_PRONOUNS = re.compile(
    r"\b(it|its|they|their|them|this|that|these|those|above|previous|same|former|latter|also)\b",
    re.I,
)
_FOLLOWUP_FRAGMENT_RE = re.compile(
    r"^\s*(and|but|or|also|what\s+about|how\s+about|more\s+(?:details|info)|elaborate|continue|why\??|how\??|when\??)\b",
    re.I,
)
_CONTEXT_STOPWORDS = {
    "what", "when", "where", "which", "does", "explain", "tell", "about",
    "from", "with", "that", "this", "have", "were", "your", "into", "could",
}


def _needs_conversational_context(query: str) -> bool:
    if _FOLLOWUP_PRONOUNS.search(query):
        return True
    if len(query.split()) <= 6 and _FOLLOWUP_FRAGMENT_RE.search(query):
        return True
    return False


def resolve_conversational_query(
    query: str,
    recent_messages: Optional[List[Tuple[str, str]]] = None,
) -> tuple[str, List[str]]:
    """
    Resolves conversational context for genuine follow-up queries and produces multi-query variants.
    Returns (rewritten_query, expanded_queries).
    """
    cleaned = query.strip()
    rewritten = cleaned

    if recent_messages:
        last_user = next((content for role, content in reversed(recent_messages) if role == "user"), None)
        last_assistant = next((content for role, content in reversed(recent_messages) if role == "assistant"), None)

        if _needs_conversational_context(cleaned) and last_user:
            prev_terms = [
                t for t in re.findall(r"[A-Za-z0-9_\-]{3,}", last_user)
                if t.lower() not in _CONTEXT_STOPWORDS
            ][:6]
            if prev_terms:
                rewritten = f"{cleaned} (context: {' '.join(prev_terms)})"
            elif last_assistant:
                snippet = " ".join(last_assistant.split()[:12])
                rewritten = f"{cleaned} ({snippet})"

    variants: List[str] = [rewritten]
    if rewritten != cleaned:
        variants.append(cleaned)

    # Keyword-focused expansion for exact entity/numeric retrieval
    keywords = re.findall(r"[A-Za-z0-9][A-Za-z0-9.\-_]{2,}", rewritten)
    if len(keywords) >= 3:
        kw_query = " ".join(dict.fromkeys(keywords))
        if kw_query.lower() != rewritten.lower():
            variants.append(kw_query)

    return rewritten, variants[:3]
