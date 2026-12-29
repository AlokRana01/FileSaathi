from __future__ import annotations

import re
from collections import Counter
from typing import Any, Dict, List

STOPWORDS = {
    "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
    "have", "has", "had", "not", "but", "can", "will", "into", "their", "they",
    "been", "being", "about", "which", "when", "where", "what", "who", "whom",
    "whose", "how", "why", "all", "any", "each", "more", "most", "other", "some",
    "such", "than", "too", "very", "also", "its", "our", "your", "out", "use",
    "used", "using", "may", "might", "must", "should", "would", "could", "there",
    "these", "those", "then", "only", "over", "under", "between", "after", "before",
    "row", "sheet", "page", "slide", "table", "section", "document",
}


def compute_keywords_and_topics(text: str, outline: List[Dict[str, Any]], top_n: int = 15) -> tuple[List[Dict[str, Any]], List[str]]:
    tokens = [
        t for t in re.findall(r"[a-zA-Z][a-zA-Z0-9_\-]{2,}", text.lower())
        if t not in STOPWORDS
    ]
    counts = Counter(tokens)
    top_keywords = [{"keyword": k, "count": v} for k, v in counts.most_common(top_n)]

    topics: List[str] = []
    for item in outline:
        h = str(item.get("heading") or "").strip()
        if h and h not in topics and len(topics) < 10:
            topics.append(h)
    if not topics:
        topics = [kw["keyword"].title() for kw in top_keywords[:6]]
    return top_keywords, topics
