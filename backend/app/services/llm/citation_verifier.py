from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Set

from app.schemas.chat import CitationOut
from app.services.llm.prompts import INSUFFICIENT_EVIDENCE_MSG


_TAG_RE = re.compile(r"\[C(\d+)\]")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?!\[C\d+\])|(?<=\])\s+(?!\[C\d+\])|\n+")
_STOPWORDS = {
    "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
    "have", "has", "had", "not", "but", "can", "will", "into", "their", "they",
    "what", "when", "where", "which", "who", "how", "why", "is", "in", "on", "of",
    "to", "a", "an", "as", "by", "or", "be", "at", "it",
}


@dataclass
class VerificationResult:
    cleaned_answer: str
    citations: List[CitationOut]
    summary: Dict[str, Any] = field(default_factory=dict)


def _content_tokens(text: str) -> Set[str]:
    return {
        t for t in re.findall(r"[a-z0-9]+", text.lower())
        if (len(t) > 2 or t.isdigit()) and t not in _STOPWORDS
    }


def _best_supporting_passage(claim: str, chunk_text: str, max_len: int = 280) -> str:
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(chunk_text) if s.strip()]
    if not sentences:
        return chunk_text[:max_len].strip()
    claim_toks = _content_tokens(claim)
    if not claim_toks:
        return sentences[0][:max_len]
    scored = sorted(
        sentences,
        key=lambda s: (len(claim_toks & _content_tokens(s)) / max(len(claim_toks), 1), len(s)),
        reverse=True,
    )
    selected: List[str] = []
    cur_len = 0
    for cand in scored:
        sep = 3 if selected else 0
        if not selected:
            piece = cand[: max_len - 3].rstrip() + "..." if len(cand) > max_len else cand
            selected.append(piece)
            cur_len = len(piece)
        elif cur_len + sep + len(cand) <= max_len and (claim_toks & _content_tokens(cand)):
            selected.append(cand)
            cur_len += sep + len(cand)
        if cur_len >= max_len - 15:
            break
    return " ; ".join(selected)


def verify_and_bind_citations(
    raw_answer: str,
    tagged_chunks: List[Dict[str, Any]],
) -> VerificationResult:
    """
    Validates every [C#] citation against retrieved chunks, rejects fabricated tags,
    measures claim-to-chunk lexical grounding & citation coverage, and binds CitationOut items.
    """
    chunk_by_tag: Dict[str, Dict[str, Any]] = {
        c["citation_tag"]: c for c in tagged_chunks if "citation_tag" in c
    }

    if not raw_answer or not tagged_chunks:
        return VerificationResult(
            cleaned_answer=INSUFFICIENT_EVIDENCE_MSG,
            citations=[],
            summary={
                "verified_count": 0,
                "rejected_tags": [],
                "unsupported_claims": 0,
                "citation_coverage": 0.0,
                "grounded": False,
            },
        )

    if INSUFFICIENT_EVIDENCE_MSG.lower() in raw_answer.lower():
        return VerificationResult(
            cleaned_answer=INSUFFICIENT_EVIDENCE_MSG,
            citations=[],
            summary={
                "verified_count": 0,
                "rejected_tags": [],
                "unsupported_claims": 0,
                "citation_coverage": 0.0,
                "grounded": False,
            },
        )

    rejected_tags: List[str] = []
    valid_tags_seen: List[str] = []

    def _replace_tag(match: re.Match[str]) -> str:
        tag = f"[C{match.group(1)}]"
        if tag in chunk_by_tag:
            if tag not in valid_tags_seen:
                valid_tags_seen.append(tag)
            return tag
        rejected_tags.append(tag)
        return ""

    cleaned = _TAG_RE.sub(_replace_tag, raw_answer)
    cleaned = re.sub(r" {2,}", " ", cleaned).strip()

    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(cleaned) if s.strip()]
    unsupported_claims = 0
    cited_claim_count = 0
    total_claim_count = 0
    claim_overlaps: List[float] = []
    tag_to_best_claim: Dict[str, str] = {}

    for sent in sentences:
        tags_in_sent = [f"[C{m}]" for m in _TAG_RE.findall(sent)]
        sent_clean = _TAG_RE.sub("", sent).strip()
        sent_toks = _content_tokens(sent_clean)
        if not sent_toks:
            continue
        if len(sent_toks) >= 4 and not sent_clean.endswith(":"):
            total_claim_count += 1
        if not tags_in_sent:
            if len(sent_toks) >= 6 and not sent_clean.endswith(":"):
                unsupported_claims += 1
            continue

        best_overlap = 0.0
        for t in tags_in_sent:
            chunk = chunk_by_tag.get(t)
            if not chunk:
                continue
            chunk_toks = _content_tokens(chunk["text"])
            overlap = len(sent_toks & chunk_toks) / max(len(sent_toks), 1)
            best_overlap = max(best_overlap, overlap)
            if t not in tag_to_best_claim:
                tag_to_best_claim[t] = sent_clean
            else:
                tag_to_best_claim[t] = f"{tag_to_best_claim[t]} {sent_clean}"
        claim_overlaps.append(best_overlap)
        if best_overlap < 0.12 and len(sent_toks) >= 5:
            unsupported_claims += 1
        elif len(sent_toks) >= 4 and not sent_clean.endswith(":"):
            cited_claim_count += 1

    citations: List[CitationOut] = []
    for tag in valid_tags_seen:
        ch = chunk_by_tag[tag]
        claim_for_tag = tag_to_best_claim.get(tag, "")
        quoted = _best_supporting_passage(claim_for_tag, ch["text"])
        conf = float(ch.get("rerank_score") or ch.get("semantic_score") or ch.get("bm25_score") or 0.75)
        citations.append(
            CitationOut(
                document_id=ch["document_id"],
                chunk_id=ch["chunk_id"],
                citation_label=ch["citation_label"],
                citation_tag=tag,
                filename=ch["filename"],
                file_type=ch.get("file_type", "pdf"),
                page_number=ch.get("page_number"),
                slide_number=ch.get("slide_number"),
                sheet_name=ch.get("sheet_name"),
                row_range=ch.get("row_range"),
                section_heading=ch.get("section_heading"),
                quoted_passage=quoted,
                char_start=int(ch.get("char_start", 0)),
                char_end=int(ch.get("char_end", 0)),
                confidence=round(min(max(conf, 0.0), 1.0), 3),
                verified=True,
            )
        )

    avg_grounding = round(sum(claim_overlaps) / len(claim_overlaps), 3) if claim_overlaps else 0.0
    coverage = round(cited_claim_count / max(total_claim_count, 1), 3) if total_claim_count else (1.0 if citations else 0.0)
    conflict_note = detect_numeric_conflicts(tagged_chunks)

    return VerificationResult(
        cleaned_answer=cleaned,
        citations=citations,
        summary={
            "verified_count": len(citations),
            "rejected_tags": rejected_tags,
            "unsupported_claims": unsupported_claims,
            "citation_coverage": coverage,
            "avg_grounding_overlap": avg_grounding,
            "conflict_detected": bool(conflict_note),
            "conflict_note": conflict_note,
            "grounded": len(citations) > 0,
        },
    )


def detect_numeric_conflicts(tagged_chunks: List[Dict[str, Any]]) -> str:
    """Checks if different documents report differing numbers for overlapping keywords."""
    if len({c.get("document_id") for c in tagged_chunks}) < 2:
        return ""
    doc_numbers: Dict[str, Set[str]] = {}
    for ch in tagged_chunks:
        nums = set(re.findall(r"\b\d+(?:[.,]\d+)?%?\b", ch["text"]))
        if nums:
            doc_numbers.setdefault(ch["filename"], set()).update(nums)
    if len(doc_numbers) >= 2:
        files = list(doc_numbers.keys())[:2]
        diff = doc_numbers[files[0]] ^ doc_numbers[files[1]]
        if diff and (doc_numbers[files[0]] & doc_numbers[files[1]] or len(diff) >= 2):
            return f"Multiple documents referenced ({files[0]}, {files[1]}); verify differing figures if comparing values."
    return ""


def synthesize_extractive_answer(
    query: str,
    tagged_chunks: List[Dict[str, Any]],
    explanation_mode: str = "standard",
) -> str:
    """
    Deterministic, zero-hallucination grounded synthesis used when no external LLM API key is active.
    Applies calibrated evidence sufficiency guards for both neural CrossEncoder/BGE and hash fallback modes.
    """
    if not tagged_chunks:
        return INSUFFICIENT_EVIDENCE_MSG

    q_toks = _content_tokens(query)
    scored_lines: List[tuple[float, str, Dict[str, Any]]] = []

    for ch in tagged_chunks:
        sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(ch["text"]) if len(s.strip()) > 15]
        if not sentences:
            sentences = [ch["text"][:300].strip()]
        for sent in sentences:
            s_toks = _content_tokens(sent)
            overlap = len(q_toks & s_toks) / max(len(q_toks), 1) if q_toks else 0.0
            base_score = float(ch.get("rerank_score") or ch.get("semantic_score") or ch.get("bm25_score") or 0.0)
            combined = 0.65 * overlap + 0.35 * min(base_score, 1.0)
            scored_lines.append((combined, sent, ch))

    scored_lines.sort(key=lambda x: x[0], reverse=True)
    if not scored_lines:
        return INSUFFICIENT_EVIDENCE_MSG

    # Calibrated out-of-scope refusal guard:
    # Dense BGE embeddings can return ~0.45-0.65 cosine on unrelated text, while neural CrossEncoder
    # drops below ~0.01 on off-topic queries and answerable queries score > 0.50.
    top_overlap = len(q_toks & _content_tokens(" ".join(ch["text"] for ch in tagged_chunks))) / max(len(q_toks), 1)
    top_sem = max(float(ch.get("semantic_score") or 0.0) for ch in tagged_chunks)
    top_bm25 = max(float(ch.get("bm25_score") or 0.0) for ch in tagged_chunks)
    has_rerank = any(ch.get("rerank_score") is not None for ch in tagged_chunks)
    top_rerank = max((float(ch.get("rerank_score") or 0.0) for ch in tagged_chunks), default=0.0)

    from app.services.rag.reranker import reranker_service

    if q_toks:
        if has_rerank and not reranker_service.is_fallback and reranker_service._model is not None:
            if top_rerank < 0.03 and top_overlap < 0.25:
                return INSUFFICIENT_EVIDENCE_MSG
        elif top_overlap < 0.18 and top_bm25 < 0.25 and top_sem < 0.65:
            return INSUFFICIENT_EVIDENCE_MSG

    chosen: List[tuple[str, Dict[str, Any]]] = []
    seen_texts: Set[str] = set()
    limit = 5 if explanation_mode == "detailed" else 3
    for score, sent, ch in scored_lines:
        norm = sent.lower()[:80]
        if norm in seen_texts:
            continue
        seen_texts.add(norm)
        chosen.append((sent, ch))
        if len(chosen) >= limit:
            break

    if not chosen:
        return INSUFFICIENT_EVIDENCE_MSG

    prefix = ""
    if explanation_mode == "beginner":
        prefix = "Here is a straightforward breakdown directly from the uploaded documents:\n\n"
    elif explanation_mode == "technical":
        prefix = "Evidence-grounded technical summary from the source documents:\n\n"

    bullets = [f"- {sent} {ch['citation_tag']}" for sent, ch in chosen]
    note = "\n\n*(Grounded extractive mode active — configure an LLM API key in `.env` for full conversational synthesis.)*"
    return prefix + "\n".join(bullets) + note
