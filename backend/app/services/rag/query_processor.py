from __future__ import annotations

import re
from typing import List, Optional, Tuple


_FOLLOWUP_PRONOUNS = re.compile(r"\b(it|its|they|their|them|this|that|these|those|above|previous|same)\b", re.I)


def resolve_conversational_query(
    query: str,
    recent_messages: Optional[List[Tuple[str, str]]] = None,
) -> tuple[str, List[str]]:
    """
    Resolves conversational context for follow-up queries and produces multi-query variants.
    Returns (rewritten_query, expanded_queries).
    """
    cleaned = query.strip()
    rewritten = cleaned

    if recent_messages:
        last_user = next((content for role, content in reversed(recent_messages) if role == "user"), None)
        last_assistant = next((content for role, content in reversed(recent_messages) if role == "assistant"), None)

        needs_context = len(cleaned.split()) <= 6 or bool(_FOLLOWUP_PRONOUNS.search(cleaned))
        if needs_context and last_user:
            # Extract key nouns/terms from previous turn to anchor follow-up retrieval
            prev_terms = [
                t for t in re.findall(r"[A-Za-z0-9_\-]{3,}", last_user)
                if t.lower() not in {"what", "when", "where", "which", "does", "explain", "tell", "about", "from", "with", "that", "this"}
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
