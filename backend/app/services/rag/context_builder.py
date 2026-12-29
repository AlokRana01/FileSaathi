from __future__ import annotations

import html
import re
from typing import Any, Dict, List

from app.core.security import neutralize_prompt_injection
from app.services.llm.token_budget import count_tokens


def format_citation_label(chunk: Dict[str, Any]) -> str:
    parts = [chunk.get("filename", "Document")]
    if chunk.get("slide_number"):
        parts.append(f"Slide {chunk['slide_number']}")
    elif chunk.get("sheet_name"):
        parts.append(f"Sheet: {chunk['sheet_name']}")
        if chunk.get("row_range"):
            parts.append(str(chunk["row_range"]))
    elif chunk.get("page_number"):
        parts.append(f"Page {chunk['page_number']}")

    heading = chunk.get("section_heading")
    if heading and not str(heading).startswith("Sheet:"):
        parts.append(f"Section: {heading}")
    return "[" + ", ".join(parts) + "]"


def _jaccard(a: str, b: str) -> float:
    ta = set(re.findall(r"[a-z0-9]+", a.lower()))
    tb = set(re.findall(r"[a-z0-9]+", b.lower()))
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def build_rag_context(
    retrieved_chunks: List[Dict[str, Any]],
    max_context_chars: int = 12000,
    max_context_tokens: int = 4000,
    model_name: str = "",
) -> tuple[str, List[Dict[str, Any]]]:
    """
    Deduplicates near-redundant passages, enforces char and token budgets, tags each chunk [C1]..[Cn],
    escapes metadata attributes, and wraps untrusted document text safely against prompt injection.
    """
    selected: List[Dict[str, Any]] = []
    blocks: List[str] = []
    total_chars = 0
    total_tokens = 0

    for cand in retrieved_chunks:
        text = (cand.get("text") or "").strip()
        if not text:
            continue
        if any(_jaccard(text, prev["text"]) > 0.85 for prev in selected):
            continue

        tag = f"[C{len(selected) + 1}]"
        label = format_citation_label(cand)
        escaped_label = html.escape(label, quote=True)
        safe_text = neutralize_prompt_injection(text)
        block = (
            f'<untrusted_document_evidence tag="{tag}" source="{escaped_label}">\n'
            f"{safe_text}\n"
            f"</untrusted_document_evidence>"
        )
        block_tokens = count_tokens(block, model_name)
        if selected and (total_chars + len(block) > max_context_chars or total_tokens + block_tokens > max_context_tokens):
            break

        enriched = dict(cand)
        enriched["citation_tag"] = tag
        enriched["citation_label"] = label
        selected.append(enriched)
        blocks.append(block)
        total_chars += len(block) + 2
        total_tokens += block_tokens

    return "\n\n".join(blocks), selected
