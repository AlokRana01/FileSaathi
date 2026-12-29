from __future__ import annotations

import math
import re
import threading
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from app.core.config import settings
from app.core.logging import logger
from app.schemas.chat import CitationOut
from app.services.llm.prompts import INSUFFICIENT_EVIDENCE_MSG


_TAG_RE = re.compile(r"\[C(\d+)\]")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?!\[C\d+\])|(?<=\])\s+(?!\[C\d+\])|\n+")
_NUMBER_RE = re.compile(r"(?<![A-Za-z0-9])(\d[\d,]*(?:\.\d+)?%?)")
_NEGATION_RE = re.compile(
    r"\b(?:not|no|never|none|neither|nor|cannot|can't|won't|wouldn't|shouldn't|couldn't|"
    r"don't|doesn't|didn't|isn't|aren't|wasn't|weren't|hasn't|haven't|hadn't|without|"
    r"forbidden|prohibited|disallowed|banned|unable)\b",
    re.I,
)
_PRECEDING_NEGATION_RE = re.compile(
    r"(?:\bnot|\bno|\bnever|\bwithout|\bcannot|\bcan't|\bdon't|\bdoesn't|\bdidn't|\bwon't)\s+$",
    re.I,
)
_CONDITION_RE = re.compile(
    r"\b(only\s+(?:if|after|when|for|with|under)|unless|except(?:\s+(?:for|when|during|if))?|"
    r"provided\s+that|subject\s+to|excluding|contingent\s+on|as\s+long\s+as)\b",
    re.I,
)
_LEADING_MARKDOWN_RE = re.compile(r"^(?:[-*•]\s+|\d+[.)]\s+|#{1,6}\s+)")

# Keep negation terms OUT of stopwords so polarity differences are never erased.
_STOPWORDS = {
    "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
    "have", "has", "had", "but", "can", "will", "into", "their", "they",
    "what", "when", "where", "which", "who", "how", "why", "is", "in", "on", "of",
    "to", "a", "an", "as", "by", "or", "be", "at", "it", "must", "should", "shall",
    "every", "each", "all", "any", "some", "many", "more", "most", "very", "also",
    "per", "only", "up", "about", "there", "these", "those",
}

_STATUS_SEVERITY = {
    "verified": 0,
    "not_checked": 1,
    "unsupported": 2,
    "contradicted": 3,
}

NLICheckFn = Callable[[str, str], Optional[Tuple[str, float]]]


class NLICitationVerifier:
    """
    Thread-safe local NLI cross-encoder verifier.
    Strictly loads from local cache (local_files_only=True) so no unapproved weights are downloaded.
    Returns None when unavailable so callers report 'not_checked', never 'verified'.
    """

    def __init__(self) -> None:
        self._model = None
        self._init_attempted = False
        self._label_order: List[str] = ["contradiction", "entailment", "neutral"]
        self._lock = threading.Lock()

    @property
    def available(self) -> bool:
        self._ensure_loaded()
        return self._model is not None

    def reset(self) -> None:
        with self._lock:
            self._model = None
            self._init_attempted = False

    def _ensure_loaded(self) -> None:
        if self._init_attempted:
            return
        with self._lock:
            if self._init_attempted:
                return
            if not settings.NLI_VERIFIER_ENABLED:
                self._init_attempted = True
                return
            try:
                from sentence_transformers import CrossEncoder

                model = CrossEncoder(settings.NLI_MODEL, local_files_only=True)
                id2label = getattr(getattr(model, "model", None), "config", None)
                id2label_map = getattr(id2label, "id2label", None)
                if isinstance(id2label_map, dict) and id2label_map:
                    self._label_order = [
                        str(id2label_map[i]).strip().lower() for i in sorted(id2label_map.keys())
                    ]
                self._model = model
                logger.info(f"Loaded local NLI citation verifier '{settings.NLI_MODEL}'.")
            except Exception as exc:
                self._model = None
                logger.info(
                    f"Local NLI citation verifier '{settings.NLI_MODEL}' unavailable ({exc}); "
                    "non-verbatim citations without deterministic contradiction/unrelated signals will be marked 'not_checked'."
                )
            finally:
                self._init_attempted = True

    def check(self, premise: str, hypothesis: str) -> Optional[Tuple[str, float]]:
        self._ensure_loaded()
        if self._model is None or not premise.strip() or not hypothesis.strip():
            return None
        try:
            raw = self._model.predict([(premise[:1400], hypothesis[:600])])
            logits = raw[0]
            if hasattr(logits, "tolist"):
                logits = logits.tolist()
            vals = [float(x) for x in logits]
            if len(vals) < 3:
                return None
            max_v = max(vals)
            exps = [math.exp(v - max_v) for v in vals]
            total = sum(exps) or 1.0
            probs = [e / total for e in exps]
            best_idx = max(range(len(probs)), key=lambda i: probs[i])
            raw_label = self._label_order[best_idx] if best_idx < len(self._label_order) else "neutral"
            if "entail" in raw_label:
                label = "entailment"
            elif "contradict" in raw_label:
                label = "contradiction"
            else:
                label = "neutral"
            return label, float(probs[best_idx])
        except Exception as exc:
            logger.warning(f"NLI citation check failed: {exc}")
            return None


nli_verifier = NLICitationVerifier()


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


def _normalize_for_exact(text: str) -> str:
    cleaned = _TAG_RE.sub("", text)
    cleaned = _LEADING_MARKDOWN_RE.sub("", cleaned.strip())
    cleaned = re.sub(r"\*\*|\*|`", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip().lower()
    cleaned = cleaned.rstrip(" .;:!?")
    return cleaned


def _extract_numbers(text: str) -> Set[str]:
    found: Set[str] = set()
    for m in _NUMBER_RE.findall(text):
        norm = m.replace(",", "").rstrip(".")
        if norm:
            found.add(norm)
    return found


def _has_negation(text: str) -> bool:
    return bool(_NEGATION_RE.search(text))


def _best_supporting_sentences(claim: str, chunk_text: str) -> List[str]:
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(chunk_text) if s.strip()]
    if not sentences:
        return [chunk_text.strip()] if chunk_text.strip() else []
    claim_toks = _content_tokens(claim)
    if not claim_toks:
        return sentences[:1]
    return sorted(
        sentences,
        key=lambda s: (len(claim_toks & _content_tokens(s)) / max(len(claim_toks), 1), len(s)),
        reverse=True,
    )


def _best_supporting_passage(claim: str, chunk_text: str, max_len: int = 280) -> str:
    scored = _best_supporting_sentences(claim, chunk_text)
    if not scored:
        return chunk_text[:max_len].strip()
    claim_toks = _content_tokens(claim)
    if not claim_toks:
        return scored[0][:max_len]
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


def _strip_claim_formatting(claim: str) -> str:
    text = _TAG_RE.sub("", claim).strip()
    text = _LEADING_MARKDOWN_RE.sub("", text).strip()
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    return text.strip()


def _clause_for_tag(sentence: str, tag: str) -> str:
    """When a sentence cites multiple distinct tags (e.g. '... [C1], while ... [C2].'), extract the local clause for `tag`."""
    all_tags = _TAG_RE.findall(sentence)
    if len(set(all_tags)) <= 1:
        return sentence
    pos = sentence.find(tag)
    if pos < 0:
        return sentence
    # Find the end of the previous different tag before `pos`
    prev_end = 0
    for m in _TAG_RE.finditer(sentence):
        if m.end() <= pos and m.group(0) != tag:
            prev_end = max(prev_end, m.end())
    clause = sentence[prev_end:pos].lstrip(" ,;:-—–")
    return clause.strip() or sentence


def _semantic_similarity_if_loaded(claim: str, chunk_text: str) -> Optional[float]:
    """Uses the already-loaded neural embedding model (never forces a lazy load) to spot unrelated claims."""
    try:
        from app.services.rag.embeddings import embedding_service

        if embedding_service._model is None or embedding_service.is_fallback:
            return None
        vecs = embedding_service._model.encode(
            [claim[:500], chunk_text[:1000]],
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        return float(sum(float(a) * float(b) for a, b in zip(vecs[0], vecs[1])))
    except Exception:
        return None


def _verify_claim_against_chunk(
    claim: str,
    chunk_text: str,
    *,
    nli_checker: Optional[NLICheckFn] = None,
    semantic_sim_fn: Optional[Callable[[str, str], Optional[float]]] = None,
) -> Tuple[str, str, str, float]:
    """
    Returns (status, method, reason, score).
    status is one of: 'verified', 'unsupported', 'contradicted', 'not_checked'.
    Never returns 'verified' unless backed by exact quote match or passing NLI entailment.
    """
    clean_claim = _strip_claim_formatting(claim)
    norm_claim = _normalize_for_exact(clean_claim)
    norm_chunk = _normalize_for_exact(chunk_text)
    if not norm_claim or not norm_chunk:
        return "not_checked", "unavailable", "Empty claim or source passage.", 0.0

    # 1. Exact full-sentence/line match (never accept partial substrings that may drop negation or conditions)
    if len(norm_claim) >= 8 and len(norm_claim.split()) >= 2:
        source_units = {
            _normalize_for_exact(s)
            for s in _SENTENCE_SPLIT_RE.split(chunk_text)
            if s.strip()
        }
        if norm_claim in source_units:
            return "verified", "exact_quote", "Exact sentence matched in source passage.", 1.0

    ranked_sents = _best_supporting_sentences(clean_claim, chunk_text)
    best_sent = ranked_sents[0] if ranked_sents else chunk_text
    premise_window = " ".join(ranked_sents[:2]) if ranked_sents else chunk_text

    claim_toks = _content_tokens(clean_claim)
    sent_toks = _content_tokens(best_sent)

    non_num_claim = {t for t in claim_toks if not t.isdigit()}
    non_num_sent = {t for t in sent_toks if not t.isdigit()}
    non_num_overlap = (
        len(non_num_claim & non_num_sent) / max(len(non_num_claim), 1)
        if non_num_claim
        else 0.0
    )

    # 2. Deterministic negation polarity flip guard
    if non_num_overlap >= 0.50 and len(non_num_claim & non_num_sent) >= 2:
        if _has_negation(clean_claim) != _has_negation(best_sent):
            return (
                "contradicted",
                "negation_guard",
                "Claim reverses negation relative to the cited source passage.",
                0.0,
            )

    # 3. Deterministic numeric consistency guard
    claim_nums = _extract_numbers(clean_claim)
    if claim_nums and non_num_overlap >= 0.35 and len(non_num_claim & non_num_sent) >= 2:
        chunk_nums = _extract_numbers(chunk_text)
        sent_nums = _extract_numbers(best_sent)
        missing_nums = sorted(claim_nums - chunk_nums)
        if missing_nums and sent_nums:
            return (
                "contradicted",
                "numeric_guard",
                f"Claim figure(s) {', '.join(missing_nums)} conflict with source figure(s) {', '.join(sorted(sent_nums))}.",
                0.0,
            )

    # 3b. Deterministic dropped-condition guard (NLI models frequently over-score truncated conditional rules)
    cond_match = _CONDITION_RE.search(best_sent)
    if cond_match and not _CONDITION_RE.search(clean_claim):
        cond_tail = best_sent[cond_match.end() :]
        cond_toks = _content_tokens(cond_tail)
        if non_num_overlap >= 0.50 and len(non_num_claim & non_num_sent) >= 2 and cond_toks:
            if len(claim_toks & cond_toks) / max(len(cond_toks), 1) < 0.35:
                return (
                    "unsupported",
                    "condition_guard",
                    f"Claim omits qualifying condition ('{cond_match.group(1)}') from the source passage.",
                    0.0,
                )

    # 4. Real NLI entailment check (if custom checker provided or local NLI model is cached)
    checker = nli_checker if nli_checker is not None else nli_verifier.check
    nli_out = checker(premise_window, clean_claim)
    if nli_out is not None:
        label, prob = nli_out
        if label == "entailment" and prob >= 0.60:
            return "verified", "nli_model", f"Source entails claim (NLI {prob:.2f}).", round(prob, 3)
        if label == "contradiction" and prob >= 0.55:
            return "contradicted", "nli_model", f"Source contradicts claim (NLI {prob:.2f}).", round(1.0 - prob, 3)
        return "unsupported", "nli_model", f"Source does not entail claim (NLI {label}, {prob:.2f}).", round(1.0 - prob, 3)

    # 5. Verifier unavailable: use already-loaded neural embeddings ONLY to catch clearly unrelated claims;
    #    otherwise report 'not_checked' (never 'verified'!).
    sim_fn = semantic_sim_fn if semantic_sim_fn is not None else _semantic_similarity_if_loaded
    sim = sim_fn(clean_claim, premise_window)
    if sim is not None and sim < 0.55:
        return (
            "unsupported",
            "semantic_guard",
            f"Claim is semantically unrelated to the cited source passage (similarity {sim:.2f}).",
            round(max(0.0, sim), 3),
        )

    return (
        "not_checked",
        "unavailable",
        "Claim could not be verified automatically (local NLI model not installed).",
        0.0,
    )


def verify_and_bind_citations(
    raw_answer: str,
    tagged_chunks: List[Dict[str, Any]],
    *,
    nli_checker: Optional[NLICheckFn] = None,
    semantic_sim_fn: Optional[Callable[[str, str], Optional[float]]] = None,
) -> VerificationResult:
    """
    Validates every [C#] citation against retrieved chunks:
    - rejects fabricated tags
    - checks exact verbatim match, negation polarity, numeric consistency, and local NLI entailment
    - never marks a citation 'verified' when the support check cannot run ('not_checked')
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
                "contradicted_count": 0,
                "unsupported_count": 0,
                "not_checked_count": 0,
                "rejected_tags": [],
                "unsupported_claims": 0,
                "citation_coverage": 0.0,
                "citation_statuses": {},
                "verifier_available": nli_checker is not None or nli_verifier.available,
                "grounded": False,
            },
        )

    if INSUFFICIENT_EVIDENCE_MSG.lower() in raw_answer.lower():
        return VerificationResult(
            cleaned_answer=INSUFFICIENT_EVIDENCE_MSG,
            citations=[],
            summary={
                "verified_count": 0,
                "contradicted_count": 0,
                "unsupported_count": 0,
                "not_checked_count": 0,
                "rejected_tags": [],
                "unsupported_claims": 0,
                "citation_coverage": 0.0,
                "citation_statuses": {},
                "verifier_available": nli_checker is not None or nli_verifier.available,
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
    tag_check_results: Dict[str, List[Tuple[str, str, str, float]]] = {}

    for sent in sentences:
        tags_in_sent = [f"[C{m}]" for m in _TAG_RE.findall(sent)]
        sent_clean = _strip_claim_formatting(sent)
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
        sent_has_bad = False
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

            clause_for_tag = _clause_for_tag(sent, t)
            status, method, reason, score = _verify_claim_against_chunk(
                clause_for_tag,
                chunk["text"],
                nli_checker=nli_checker,
                semantic_sim_fn=semantic_sim_fn,
            )
            tag_check_results.setdefault(t, []).append((status, method, reason, score))
            if status in {"contradicted", "unsupported"}:
                sent_has_bad = True

        claim_overlaps.append(best_overlap)
        if sent_has_bad or (best_overlap < 0.12 and len(sent_toks) >= 5):
            unsupported_claims += 1
        elif len(sent_toks) >= 4 and not sent_clean.endswith(":"):
            cited_claim_count += 1

    citations: List[CitationOut] = []
    citation_statuses: Dict[str, Dict[str, Any]] = {}
    counts = {"verified": 0, "contradicted": 0, "unsupported": 0, "not_checked": 0}

    for tag in valid_tags_seen:
        ch = chunk_by_tag[tag]
        claim_for_tag = tag_to_best_claim.get(tag, "")
        quoted = _best_supporting_passage(claim_for_tag, ch["text"])
        conf = float(ch.get("rerank_score") or ch.get("semantic_score") or ch.get("bm25_score") or 0.75)

        checks = tag_check_results.get(tag, [])
        if not checks:
            c_status, c_method, c_reason, c_score = (
                "not_checked",
                "unavailable",
                "No claim text attached to this citation.",
                0.0,
            )
        else:
            c_status, c_method, c_reason, c_score = max(
                checks, key=lambda item: _STATUS_SEVERITY.get(item[0], 1)
            )

        counts[c_status] += 1
        citation_statuses[tag] = {
            "status": c_status,
            "method": c_method,
            "reason": c_reason,
            "score": round(float(c_score), 3),
        }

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
                verified=(c_status == "verified"),
                verification_status=c_status,  # type: ignore[arg-type]
                verification_reason=c_reason,
                verification_method=c_method,
            )
        )

    avg_grounding = round(sum(claim_overlaps) / len(claim_overlaps), 3) if claim_overlaps else 0.0
    coverage = round(cited_claim_count / max(total_claim_count, 1), 3) if total_claim_count else (1.0 if citations else 0.0)
    conflict_note = detect_numeric_conflicts(tagged_chunks)

    return VerificationResult(
        cleaned_answer=cleaned,
        citations=citations,
        summary={
            "verified_count": counts["verified"],
            "contradicted_count": counts["contradicted"],
            "unsupported_count": counts["unsupported"],
            "not_checked_count": counts["not_checked"],
            "rejected_tags": rejected_tags,
            "unsupported_claims": unsupported_claims,
            "citation_coverage": coverage,
            "avg_grounding_overlap": avg_grounding,
            "conflict_detected": bool(conflict_note),
            "conflict_note": conflict_note,
            "citation_statuses": citation_statuses,
            "verifier_available": nli_checker is not None or nli_verifier.available,
            "grounded": counts["verified"] > 0 and counts["contradicted"] == 0,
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
