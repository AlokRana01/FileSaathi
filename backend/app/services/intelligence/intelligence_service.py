from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session, selectinload

from app.core.security import neutralize_prompt_injection
from app.db.models import Document, DocumentChunk, UserSetting
from app.db.session import SessionLocal
from app.schemas.intelligence import (
    CompareRequest,
    ExplainRequest,
    ExtractRequest,
    IntelligenceResponse,
    StudyRequest,
    SummarizeRequest,
)
from app.services.llm.citation_verifier import verify_and_bind_citations
from app.services.llm.provider import llm_provider
from app.services.rag.context_builder import build_rag_context
from app.services.rag.retriever import hybrid_retriever


class ResourceNotFoundError(ValueError):
    """Raised when a requested document or resource does not exist for the current user."""


def _load_tagged_chunks_for_docs(
    db: Session,
    user_id: str,
    document_ids: List[str],
    max_chunks_per_doc: int = 8,
    max_context_chars: int = 14000,
) -> tuple[List[Dict[str, Any]], str, List[Dict[str, Any]]]:
    unique_ids = list(dict.fromkeys(document_ids))
    docs = (
        db.query(Document)
        .options(selectinload(Document.metadata_record))
        .filter(Document.user_id == user_id, Document.id.in_(unique_ids))
        .all()
    )
    if len(docs) != len(unique_ids):
        raise ResourceNotFoundError("One or more requested documents were not found.")

    not_indexed = [d.filename for d in docs if d.status != "indexed"]
    if not_indexed:
        raise ValueError(f"Documents are not indexed yet: {', '.join(not_indexed)}")

    doc_snapshots: List[Dict[str, Any]] = []
    raw_chunks: List[Dict[str, Any]] = []
    for doc in docs:
        meta = doc.metadata_record
        doc_snapshots.append(
            {
                "id": doc.id,
                "filename": doc.filename,
                "file_type": doc.file_type,
                "page_count": doc.page_count,
                "word_count": doc.word_count,
                "table_count": doc.table_count,
                "top_keywords": list(meta.top_keywords) if meta and meta.top_keywords else [],
                "extracted_tables": list(meta.extracted_tables) if meta and meta.extracted_tables else [],
            }
        )
        chunks = (
            db.query(DocumentChunk)
            .filter(DocumentChunk.document_id == doc.id)
            .order_by(DocumentChunk.chunk_index.asc())
            .limit(max_chunks_per_doc)
            .all()
        )
        for ch in chunks:
            raw_chunks.append(
                {
                    "document_id": doc.id,
                    "chunk_id": ch.id,
                    "chunk_index": ch.chunk_index,
                    "filename": doc.filename,
                    "file_type": doc.file_type,
                    "page_number": ch.page_number,
                    "slide_number": ch.slide_number,
                    "sheet_name": ch.sheet_name,
                    "row_range": ch.row_range,
                    "section_heading": ch.section_heading,
                    "char_start": ch.char_start,
                    "char_end": ch.char_end,
                    "text": ch.text,
                    "semantic_score": 0.85,
                }
            )
    context_text, tagged = build_rag_context(raw_chunks, max_context_chars=max_context_chars)
    return doc_snapshots, context_text, tagged


def _get_user_pref(db: Session, user_id: str) -> tuple[Optional[str], Optional[str]]:
    pref = db.query(UserSetting).filter(UserSetting.user_id == user_id).first()
    if not pref:
        return None, None
    return pref.llm_provider, pref.llm_model or None


def _prepare_summarize_sync(user_id: str, req: SummarizeRequest) -> Dict[str, Any]:
    with SessionLocal() as db:
        docs, context_text, tagged = _load_tagged_chunks_for_docs(
            db, user_id, req.document_ids, max_chunks_per_doc=10
        )
        prov, model = _get_user_pref(db, user_id)
    return {"docs": docs, "context_text": context_text, "tagged": tagged, "prov": prov, "model": model}


async def run_summarize(user_id: str, req: SummarizeRequest) -> IntelligenceResponse:
    prep = await run_in_threadpool(_prepare_summarize_sync, user_id, req)
    docs = prep["docs"]
    context_text = prep["context_text"]
    tagged = prep["tagged"]
    mode_prompts = {
        "short": "Write a concise 4-6 sentence summary with inline [C#] citations.",
        "detailed": "Write a comprehensive multi-section summary covering every key point with inline [C#] citations.",
        "executive": "Write an executive summary including Overview, Key Findings, Important Data Points, and Conclusion, citing [C#] throughout.",
        "chapter": "Provide a chapter-by-chapter or page-by-page breakdown with inline [C#] citations.",
        "section": "Provide a section-by-section structured summary with inline [C#] citations.",
        "takeaways": "List the top key takeaways and conclusions as crisp bullet points with inline [C#] citations.",
    }
    instruction = mode_prompts.get(req.mode, mode_prompts["executive"])
    raw, model_used = await llm_provider.generate(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are FileSaathi AI Summarizer. Summarize strictly from the provided <untrusted_document_evidence> passages. "
                    "Cite every claim using [C#] tags. Never fabricate facts or citations."
                ),
            },
            {"role": "user", "content": f"Task: {instruction}\n\nEvidence:\n{context_text}"},
        ],
        preferred_provider=prep["prov"],
        preferred_model=prep["model"],
    )
    if not raw:
        raw = _extractive_summary(tagged, req.mode)
    ver = verify_and_bind_citations(raw, tagged)
    filenames = [d["filename"] for d in docs]
    return IntelligenceResponse(
        title=f"{req.mode.title()} Summary ({', '.join(filenames)})",
        mode=req.mode,
        content=ver.cleaned_answer,
        structured_data={"documents": filenames, "verification": ver.summary},
        citations=ver.citations,
        model_used=model_used,
    )


def _extractive_summary(tagged: List[Dict[str, Any]], mode: str) -> str:
    if not tagged:
        return "No indexed content available to summarize."
    lines = [f"### {mode.title()} Summary\n"]
    limit = 4 if mode == "short" else min(len(tagged), 8)
    for ch in tagged[:limit]:
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", ch["text"]) if len(s.strip()) > 20]
        snippet = sentences[0] if sentences else ch["text"][:220].strip()
        heading = ch.get("section_heading") or ch.get("sheet_name") or "Section"
        lines.append(f"- **{heading}**: {snippet} {ch['citation_tag']}")
    return "\n".join(lines)


def _prepare_explain_sync(user_id: str, req: ExplainRequest) -> Dict[str, Any]:
    with SessionLocal() as db:
        docs, fallback_ctx, fallback_tagged = _load_tagged_chunks_for_docs(
            db, user_id, [req.document_id], max_chunks_per_doc=6
        )
        prov, model = _get_user_pref(db, user_id)

    clean_focus = neutralize_prompt_injection(req.topic_or_passage) if req.topic_or_passage else None
    if clean_focus:
        res = hybrid_retriever.retrieve(query=clean_focus, document_ids=[req.document_id], top_k=5)
        tagged = res.chunks or fallback_tagged
        context_text = res.context_text if res.chunks else fallback_ctx
    else:
        tagged = fallback_tagged
        context_text = fallback_ctx
    return {
        "docs": docs,
        "context_text": context_text,
        "tagged": tagged,
        "clean_focus": clean_focus,
        "prov": prov,
        "model": model,
    }


async def run_explain(user_id: str, req: ExplainRequest) -> IntelligenceResponse:
    prep = await run_in_threadpool(_prepare_explain_sync, user_id, req)
    tagged = prep["tagged"]
    context_text = prep["context_text"]
    clean_focus = prep["clean_focus"]

    mode_map = {
        "beginner": "Explain the concepts as if to a complete beginner using clear analogies grounded in the text.",
        "simple": "Explain in plain, simple English with short sentences.",
        "technical": "Provide a deep technical explanation preserving exact terminology, metrics, and mechanisms.",
        "step_by_step": "Break down the concepts or process step-by-step in numbered order.",
        "terminology": "Identify and clearly define all difficult or specialized terms found in the evidence.",
        "examples": "Explain the core concepts using concrete examples derived from or aligned with the document.",
        "passage": "Explain the selected passage/topic in depth, clarifying its meaning and implications.",
    }
    guide = mode_map.get(req.mode, mode_map["beginner"])
    target_desc = f"Focus topic/passage: {clean_focus}\n\n" if clean_focus else ""
    raw, model_used = await llm_provider.generate(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are FileSaathi AI Explainer. Explain strictly from the provided <untrusted_document_evidence> passages "
                    "and cite sources with [C#]."
                ),
            },
            {"role": "user", "content": f"Mode: {guide}\n{target_desc}Evidence:\n{context_text}"},
        ],
        preferred_provider=prep["prov"],
        preferred_model=prep["model"],
    )
    if not raw:
        raw = _extractive_explain(tagged, req.mode, clean_focus)
    ver = verify_and_bind_citations(raw, tagged)
    return IntelligenceResponse(
        title=f"AI Explanation ({req.mode.replace('_', ' ').title()})",
        mode=req.mode,
        content=ver.cleaned_answer,
        structured_data={"verification": ver.summary},
        citations=ver.citations,
        model_used=model_used,
    )


def _extractive_explain(tagged: List[Dict[str, Any]], mode: str, focus: Optional[str]) -> str:
    if not tagged:
        return "No indexed content found for this document."
    header = f"### {mode.replace('_', ' ').title()} Explanation"
    if focus:
        header += f" — Focus: *{focus}*"
    steps = [header]
    for i, ch in enumerate(tagged[:4], start=1):
        snippet = ch["text"][:300].replace("\n", " ").strip()
        steps.append(f"{i}. **Point {i}**: {snippet} {ch['citation_tag']}")
    return "\n\n".join(steps)


def _deterministic_entity_extraction(tagged: List[Dict[str, Any]], doc_snapshot: Dict[str, Any]) -> Dict[str, Any]:
    full = "\n".join(ch["text"] for ch in tagged)
    dates = sorted(
        set(
            re.findall(
                r"\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}|Q[1-4]\s+\d{4}|\b(?:19|20)\d{2}\b)",
                full,
            )
        )
    )[:20]
    numbers = sorted(set(re.findall(r"(?:\$|€|£|₹)?\b\d[\d,]*(?:\.\d+)?%?", full)))[:25]
    financial = sorted(
        set(re.findall(r"(?:[\$€£₹]\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|M|B|K))?|\b\d+(?:\.\d+)?%)", full, re.I))
    )[:20]
    orgs = sorted(
        set(
            re.findall(
                r"\b[A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+){0,3}\s+(?:Inc\.?|Corp\.?|LLC|Ltd\.?|University|Institute|Bank|Group|Technologies|Systems|Labs)(?=\s|[.,;!?)]|$)",
                full,
            )
        )
    )[:15]
    proper_names = sorted(set(re.findall(r"\b[A-Z][a-z]+\s+[A-Z][a-z]+\b", full)))[:20]

    keywords = (doc_snapshot.get("top_keywords") or [])[:15]
    tables = (doc_snapshot.get("extracted_tables") or [])[:10]
    return {
        "names": proper_names,
        "dates": dates,
        "organizations": orgs,
        "numbers": numbers,
        "financial": financial,
        "keywords": keywords,
        "tables": tables,
    }


def _prepare_extract_sync(user_id: str, req: ExtractRequest) -> Dict[str, Any]:
    with SessionLocal() as db:
        docs, context_text, tagged = _load_tagged_chunks_for_docs(
            db, user_id, [req.document_id], max_chunks_per_doc=12
        )
        prov, model = _get_user_pref(db, user_id)
    doc_snapshot = docs[0]
    structured = _deterministic_entity_extraction(tagged, doc_snapshot)
    clean_cats = [neutralize_prompt_injection(str(c)[:64]) for c in req.categories]
    return {
        "doc": doc_snapshot,
        "structured": structured,
        "context_text": context_text,
        "tagged": tagged,
        "categories": clean_cats,
        "prov": prov,
        "model": model,
    }


async def run_extract(user_id: str, req: ExtractRequest) -> IntelligenceResponse:
    prep = await run_in_threadpool(_prepare_extract_sync, user_id, req)
    doc = prep["doc"]
    structured = prep["structured"]
    tagged = prep["tagged"]
    context_text = prep["context_text"]

    raw, model_used = await llm_provider.generate(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are FileSaathi Smart Information Extractor. Extract requested entities, dates, numbers, "
                    "financial figures, tables, and key findings strictly from <untrusted_document_evidence> with [C#] citations."
                ),
            },
            {
                "role": "user",
                "content": f"Extract categories: {', '.join(prep['categories'])}\n\nEvidence:\n{context_text}",
            },
        ],
        preferred_provider=prep["prov"],
        preferred_model=prep["model"],
    )
    if not raw:
        lines = [f"### Extracted Intelligence for `{doc['filename']}`"]
        for cat in ("organizations", "names", "dates", "financial", "numbers"):
            vals = structured.get(cat) or []
            if vals:
                tag = tagged[0]["citation_tag"] if tagged else ""
                lines.append(f"- **{cat.title()}**: {', '.join(str(v) for v in vals[:12])} {tag}")
        if structured["keywords"]:
            kw_str = ", ".join(f"{k['keyword']} ({k['count']})" for k in structured["keywords"][:10])
            lines.append(f"- **Top Keywords**: {kw_str}")
        if structured["tables"]:
            lines.append(f"- **Extracted Tables**: {len(structured['tables'])} table(s) preserved in structured output.")
        raw = "\n".join(lines)

    ver = verify_and_bind_citations(raw, tagged)
    return IntelligenceResponse(
        title=f"Extracted Information — {doc['filename']}",
        mode="extract",
        content=ver.cleaned_answer,
        structured_data=structured,
        citations=ver.citations,
        model_used=model_used,
    )


def _prepare_compare_sync(user_id: str, req: CompareRequest) -> Dict[str, Any]:
    with SessionLocal() as db:
        docs, context_text, tagged = _load_tagged_chunks_for_docs(
            db, user_id, req.document_ids, max_chunks_per_doc=6, max_context_chars=15000
        )
        if len(docs) < 2:
            raise ValueError("Please select at least 2 distinct indexed documents to compare.")
        prov, model = _get_user_pref(db, user_id)
    clean_focus = neutralize_prompt_injection(req.focus) if req.focus else None
    return {
        "docs": docs,
        "context_text": context_text,
        "tagged": tagged,
        "focus": clean_focus,
        "prov": prov,
        "model": model,
    }


async def run_compare(user_id: str, req: CompareRequest) -> IntelligenceResponse:
    prep = await run_in_threadpool(_prepare_compare_sync, user_id, req)
    docs = prep["docs"]
    tagged = prep["tagged"]
    context_text = prep["context_text"]
    focus = prep["focus"]

    focus_str = f"Comparison focus: {focus}\n" if focus else ""
    raw, model_used = await llm_provider.generate(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are FileSaathi Multi-Document Comparator. Compare the documents strictly using <untrusted_document_evidence>. "
                    "Structure your report into: 1) Similarities, 2) Key Differences, 3) Conflicting Statements or Numerical Discrepancies, "
                    "and 4) Summary Comparison. Cite every point with [C#] tags from both documents."
                ),
            },
            {"role": "user", "content": f"{focus_str}Documents: {', '.join(d['filename'] for d in docs)}\n\nEvidence:\n{context_text}"},
        ],
        preferred_provider=prep["prov"],
        preferred_model=prep["model"],
    )
    if not raw:
        raw = _extractive_compare(docs, tagged)

    ver = verify_and_bind_citations(raw, tagged)
    doc_stats = [
        {
            "id": d["id"],
            "filename": d["filename"],
            "file_type": d["file_type"],
            "page_count": d["page_count"],
            "word_count": d["word_count"],
            "table_count": d["table_count"],
        }
        for d in docs
    ]
    return IntelligenceResponse(
        title="Multi-Document Comparison Report",
        mode="compare",
        content=ver.cleaned_answer,
        structured_data={"documents": doc_stats, "verification": ver.summary},
        citations=ver.citations,
        model_used=model_used,
    )


def _extractive_compare(docs: List[Dict[str, Any]], tagged: List[Dict[str, Any]]) -> str:
    by_doc: Dict[str, List[Dict[str, Any]]] = {}
    for ch in tagged:
        by_doc.setdefault(ch["filename"], []).append(ch)

    lines = ["### Multi-Document Comparison\n", "#### Document Highlights"]
    for d in docs:
        chunks = by_doc.get(d["filename"], [])
        sample = chunks[0]["text"][:220].replace("\n", " ") if chunks else "No chunks."
        tag = chunks[0]["citation_tag"] if chunks else ""
        lines.append(f"- **{d['filename']}** ({d['word_count']} words, {d['page_count']} pages): {sample} {tag}")

    lines.append("\n#### Numerical & Quantitative Observations")
    for d in docs:
        chunks = by_doc.get(d["filename"], [])
        joined = " ".join(c["text"] for c in chunks)
        nums = re.findall(r"(?:\$|€|£)?\b\d[\d,]*(?:\.\d+)?%?", joined)[:8]
        tag = chunks[0]["citation_tag"] if chunks else ""
        lines.append(f"- **{d['filename']}** key figures: {', '.join(nums) if nums else 'None detected'} {tag}")
    return "\n".join(lines)


def _prepare_study_sync(user_id: str, req: StudyRequest) -> Dict[str, Any]:
    with SessionLocal() as db:
        docs, context_text, tagged = _load_tagged_chunks_for_docs(
            db, user_id, req.document_ids, max_chunks_per_doc=8
        )
        prov, model = _get_user_pref(db, user_id)
    return {"docs": docs, "context_text": context_text, "tagged": tagged, "prov": prov, "model": model}


async def run_study(user_id: str, req: StudyRequest) -> IntelligenceResponse:
    prep = await run_in_threadpool(_prepare_study_sync, user_id, req)
    docs = prep["docs"]
    tagged = prep["tagged"]
    context_text = prep["context_text"]

    raw, model_used = await llm_provider.generate(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are FileSaathi AI Study Assistant. Generate study material strictly grounded in <untrusted_document_evidence>. "
                    "Always cite source chunks using [C#]. Adapt depth to the requested difficulty and answer length."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Study Mode: {req.mode}\n"
                    f"Difficulty: {req.difficulty}\n"
                    f"Answer Length: {req.answer_length}\n"
                    f"Requested Items: {req.num_items}\n\n"
                    f"Evidence:\n{context_text}"
                ),
            },
        ],
        preferred_provider=prep["prov"],
        preferred_model=prep["model"],
    )
    if not raw:
        raw = _extractive_study(tagged, req)

    ver = verify_and_bind_citations(raw, tagged)
    return IntelligenceResponse(
        title=f"Study Assistant — {req.mode.replace('_', ' ').title()}",
        mode=req.mode,
        content=ver.cleaned_answer,
        structured_data={
            "difficulty": req.difficulty,
            "answer_length": req.answer_length,
            "documents": [d["filename"] for d in docs],
        },
        citations=ver.citations,
        model_used=model_used,
    )


def _extractive_study(tagged: List[Dict[str, Any]], req: StudyRequest) -> str:
    if not tagged:
        return "No indexed content found for study material generation."
    lines = [f"### {req.mode.replace('_', ' ').title()} ({req.difficulty.title()} | {req.answer_length.title()})"]
    for idx, ch in enumerate(tagged[: req.num_items], start=1):
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", ch["text"]) if len(s.strip()) > 20]
        fact = sentences[0] if sentences else ch["text"][:220].strip()
        heading = ch.get("section_heading") or f"Topic {idx}"
        if req.mode in {"flashcards"}:
            lines.append(
                f"**Card {idx}**\n- **Front:** Explain *{heading}* from `{ch['filename']}`.\n- **Back:** {fact} {ch['citation_tag']}"
            )
        elif req.mode in {"mcq", "practice_test"}:
            lines.append(
                f"**Q{idx}.** Which statement accurately reflects *{heading}* in `{ch['filename']}`?\n"
                f"- A) {fact} {ch['citation_tag']}\n"
                f"- B) None of the documented criteria apply.\n"
                f"- **Answer:** A {ch['citation_tag']}"
            )
        else:
            lines.append(f"{idx}. **{heading}**: {fact} {ch['citation_tag']}")
    return "\n\n".join(lines)
