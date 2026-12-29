from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, selectinload

from app.core.auth import get_current_user
from app.core.config import settings
from app.db.models import ChatMessage, CitationRecord, Conversation, Document, User, UserSetting
from app.db.session import SessionLocal, get_db
from app.schemas.chat import (
    AskRequest,
    AskResponse,
    ChatMessageOut,
    ConversationCreate,
    ConversationOut,
    ConversationUpdate,
)
from app.services.llm.citation_verifier import (
    synthesize_extractive_answer,
    verify_and_bind_citations,
)
from app.services.llm.prompts import INSUFFICIENT_EVIDENCE_MSG, build_chat_messages
from app.services.llm.provider import llm_provider
from app.services.rag.retriever import hybrid_retriever

router = APIRouter(prefix="/chat", tags=["AI Chat"])


def _owned_doc_ids_filter(db: Session, user_id: str, requested_ids: Optional[List[str]]) -> List[str]:
    if requested_ids is not None:
        if not requested_ids:
            return []
        owned = (
            db.query(Document.id)
            .filter(Document.user_id == user_id, Document.id.in_(requested_ids))
            .all()
        )
        owned_set = {row[0] for row in owned}
        if len(owned_set) != len(set(requested_ids)):
            raise HTTPException(status_code=404, detail="One or more referenced documents were not found.")
        return [d for d in requested_ids if d in owned_set]

    indexed = (
        db.query(Document.id)
        .filter(Document.user_id == user_id, Document.status == "indexed")
        .all()
    )
    return [row[0] for row in indexed]


def _get_owned_conv(db: Session, conversation_id: str, user_id: str, *, with_messages: bool = False) -> Conversation:
    q = db.query(Conversation)
    if with_messages:
        q = q.options(selectinload(Conversation.messages).selectinload(ChatMessage.citations))
    conv = q.filter(Conversation.id == conversation_id, Conversation.user_id == user_id).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conv


@router.get("/conversations", response_model=List[ConversationOut])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[ConversationOut]:
    convs = (
        db.query(Conversation)
        .filter(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc())
        .all()
    )
    return [ConversationOut.model_validate(c) for c in convs]


@router.post("/conversations", response_model=ConversationOut)
def create_conversation(
    req: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationOut:
    validated_docs = _owned_doc_ids_filter(db, current_user.id, req.document_ids)
    conv = Conversation(
        user_id=current_user.id,
        title=req.title.strip() or "New Document Chat",
        document_ids=validated_docs,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return ConversationOut.model_validate(conv)


@router.patch("/conversations/{conversation_id}", response_model=ConversationOut)
def update_conversation(
    conversation_id: str,
    req: ConversationUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationOut:
    conv = _get_owned_conv(db, conversation_id, current_user.id)
    if req.title is not None:
        conv.title = req.title.strip() or conv.title
    if req.document_ids is not None:
        conv.document_ids = _owned_doc_ids_filter(db, current_user.id, req.document_ids)
    conv.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(conv)
    return ConversationOut.model_validate(conv)


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    conv = _get_owned_conv(db, conversation_id, current_user.id)
    db.delete(conv)
    db.commit()
    return {"deleted": True, "conversation_id": conversation_id}


@router.get("/conversations/{conversation_id}/messages", response_model=List[ChatMessageOut])
def get_messages(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[ChatMessageOut]:
    conv = _get_owned_conv(db, conversation_id, current_user.id, with_messages=True)
    return [ChatMessageOut.model_validate(m) for m in conv.messages]


@router.get("/conversations/{conversation_id}/suggestions")
def get_suggested_questions(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    conv = _get_owned_conv(db, conversation_id, current_user.id)
    docs_q = (
        db.query(Document)
        .options(selectinload(Document.metadata_record))
        .filter(Document.user_id == current_user.id, Document.status == "indexed")
    )
    if conv.document_ids:
        docs_q = docs_q.filter(Document.id.in_(conv.document_ids))
    docs = docs_q.order_by(Document.created_at.desc()).limit(4).all()
    if not docs:
        return {
            "suggestions": [
                "Upload a PDF, Word doc, spreadsheet, or slide deck to begin asking questions.",
            ]
        }

    suggestions: List[str] = []
    for d in docs[:2]:
        topics = (d.metadata_record.topics if d.metadata_record else []) or []
        if topics:
            suggestions.append(f"What does {d.filename} say about {topics[0]}?")
        if d.table_count > 0:
            suggestions.append(f"Summarize the key numbers and tables in {d.filename}.")
        else:
            suggestions.append(f"Provide an executive summary with citations for {d.filename}.")
    if len(docs) >= 2:
        suggestions.append(f"Compare the main findings between {docs[0].filename} and {docs[1].filename}.")
    return {"suggestions": suggestions[:5]}


def _prepare_rag_turn_sync(conversation_id: str, user_id: str, req: AskRequest) -> Dict[str, Any]:
    """Short-lived SQL + CPU/ML retrieval executed in worker thread before async LLM awaits."""
    with SessionLocal() as db:
        conv = _get_owned_conv(db, conversation_id, user_id, with_messages=True)
        requested_docs = req.document_ids if req.document_ids is not None else (conv.document_ids or None)
        if requested_docs:
            # Verify ownership only against user's existing indexed docs
            target_doc_ids = [
                row[0]
                for row in db.query(Document.id)
                .filter(
                    Document.user_id == user_id,
                    Document.status == "indexed",
                    Document.id.in_(requested_docs),
                )
                .all()
            ]
        else:
            target_doc_ids = [
                row[0]
                for row in db.query(Document.id)
                .filter(Document.user_id == user_id, Document.status == "indexed")
                .all()
            ]

        if conv.title == "New Document Chat" and len(conv.messages) == 0:
            conv.title = req.query[:60].strip()

        user_msg = ChatMessage(
            conversation_id=conv.id,
            role="user",
            content=req.query.strip(),
        )
        db.add(user_msg)
        conv.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(user_msg)

        recent_pairs = [(m.role, m.content) for m in conv.messages[-6:] if m.id != user_msg.id]
        pref = db.query(UserSetting).filter(UserSetting.user_id == user_id).first()
        top_k = req.top_k or (pref.retrieval_top_k if pref else 6)
        threshold = pref.similarity_threshold if pref else 0.15
        alpha = pref.hybrid_alpha if pref else 0.6
        rerank_on = pref.reranker_enabled if pref else True
        pref_prov = pref.llm_provider if pref else None
        pref_model = pref.llm_model if pref else None
        user_msg_out = ChatMessageOut.model_validate(user_msg)

    if not target_doc_ids:
        with SessionLocal() as db:
            conv = _get_owned_conv(db, conversation_id, user_id)
            assistant_msg = ChatMessage(
                conversation_id=conv.id,
                role="assistant",
                content=INSUFFICIENT_EVIDENCE_MSG,
                model_used="rag-guard",
                rewritten_query=req.query,
                verification_summary={"verified_count": 0, "grounded": False, "reason": "no_indexed_documents"},
            )
            db.add(assistant_msg)
            conv.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(assistant_msg)
            return {"done": True, "user_msg": user_msg_out, "assistant_msg": ChatMessageOut.model_validate(assistant_msg)}

    retrieval = hybrid_retriever.retrieve(
        query=req.query,
        document_ids=target_doc_ids,
        recent_messages=recent_pairs,
        top_k=top_k,
        similarity_threshold=threshold,
        hybrid_alpha=alpha,
        reranker_enabled=rerank_on,
    )

    if not retrieval.chunks:
        with SessionLocal() as db:
            conv = _get_owned_conv(db, conversation_id, user_id)
            assistant_msg = ChatMessage(
                conversation_id=conv.id,
                role="assistant",
                content=INSUFFICIENT_EVIDENCE_MSG,
                model_used="rag-guard",
                rewritten_query=retrieval.rewritten_query,
                verification_summary={"verified_count": 0, "grounded": False, "reason": "no_matching_chunks"},
            )
            db.add(assistant_msg)
            conv.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(assistant_msg)
            return {"done": True, "user_msg": user_msg_out, "assistant_msg": ChatMessageOut.model_validate(assistant_msg)}

    history_dicts = [{"role": r, "content": c} for r, c in recent_pairs]
    messages = build_chat_messages(
        query=req.query,
        context_text=retrieval.context_text,
        history=history_dicts,
        explanation_mode=req.explanation_mode,
        allow_general_knowledge=req.allow_general_knowledge,
    )
    return {
        "done": False,
        "user_msg": user_msg_out,
        "retrieval": retrieval,
        "messages": messages,
        "pref_prov": pref_prov,
        "pref_model": pref_model,
    }


def _finalize_rag_turn_sync(
    conversation_id: str,
    user_id: str,
    *,
    raw_answer: str,
    model_used: str,
    retrieval,
    explanation_mode: str,
) -> ChatMessageOut:
    if not raw_answer:
        raw_answer = synthesize_extractive_answer(
            query=retrieval.rewritten_query,
            tagged_chunks=retrieval.chunks,
            explanation_mode=explanation_mode,
        )

    verification = verify_and_bind_citations(raw_answer, retrieval.chunks)

    with SessionLocal() as db:
        conv = _get_owned_conv(db, conversation_id, user_id)
        assistant_msg = ChatMessage(
            conversation_id=conv.id,
            role="assistant",
            content=verification.cleaned_answer,
            model_used=model_used,
            rewritten_query=retrieval.rewritten_query,
            verification_summary=verification.summary,
        )
        db.add(assistant_msg)
        db.flush()

        for cit in verification.citations:
            db.add(
                CitationRecord(
                    message_id=assistant_msg.id,
                    document_id=cit.document_id,
                    chunk_id=cit.chunk_id,
                    citation_label=cit.citation_label,
                    citation_tag=cit.citation_tag,
                    filename=cit.filename,
                    file_type=cit.file_type,
                    page_number=cit.page_number,
                    slide_number=cit.slide_number,
                    sheet_name=cit.sheet_name,
                    row_range=cit.row_range,
                    section_heading=cit.section_heading,
                    quoted_passage=cit.quoted_passage,
                    char_start=cit.char_start,
                    char_end=cit.char_end,
                    confidence=cit.confidence,
                    verified=cit.verified,
                )
            )

        conv.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(assistant_msg)
        _ = assistant_msg.citations
        return ChatMessageOut.model_validate(assistant_msg)


async def _run_rag_turn(
    user_id: str,
    conversation_id: str,
    req: AskRequest,
) -> tuple[ChatMessageOut, ChatMessageOut]:
    prep = await run_in_threadpool(_prepare_rag_turn_sync, conversation_id, user_id, req)
    if prep["done"]:
        return prep["user_msg"], prep["assistant_msg"]

    raw_answer, model_used = await llm_provider.generate(
        messages=prep["messages"],
        preferred_provider=prep["pref_prov"],
        preferred_model=prep["pref_model"],
    )
    assistant_out = await run_in_threadpool(
        _finalize_rag_turn_sync,
        conversation_id,
        user_id,
        raw_answer=raw_answer,
        model_used=model_used,
        retrieval=prep["retrieval"],
        explanation_mode=req.explanation_mode,
    )
    return prep["user_msg"], assistant_out


@router.post("/conversations/{conversation_id}/ask", response_model=AskResponse)
async def ask_question(
    conversation_id: str,
    req: AskRequest,
    current_user: User = Depends(get_current_user),
) -> AskResponse:
    user_out, assistant_out = await _run_rag_turn(current_user.id, conversation_id, req)
    return AskResponse(user_message=user_out, assistant_message=assistant_out)


@router.post("/conversations/{conversation_id}/stream")
async def stream_question(
    conversation_id: str,
    req: AskRequest,
    current_user: User = Depends(get_current_user),
) -> StreamingResponse:
    prep = await run_in_threadpool(_prepare_rag_turn_sync, conversation_id, current_user.id, req)

    async def event_stream():
        user_out_json = prep["user_msg"].model_dump(mode="json")
        if prep["done"]:
            assistant_out = prep["assistant_msg"].model_dump(mode="json")
            yield (
                "event: meta\n"
                f"data: {json.dumps({'user_message': user_out_json, 'rewritten_query': assistant_out.get('rewritten_query'), 'model_used': assistant_out.get('model_used')})}\n\n"
            )
            async for tok in llm_provider.stream_text_tokens(assistant_out["content"]):
                yield f"event: token\ndata: {json.dumps({'token': tok})}\n\n"
            yield f"event: citations\ndata: {json.dumps({'citations': assistant_out['citations'], 'verification_summary': assistant_out['verification_summary']})}\n\n"
            yield f"event: done\ndata: {json.dumps({'assistant_message': assistant_out})}\n\n"
            return

        prov, model = llm_provider.resolve_provider(prep["pref_prov"], prep["pref_model"])
        yield (
            "event: meta\n"
            f"data: {json.dumps({'user_message': user_out_json, 'rewritten_query': prep['retrieval'].rewritten_query, 'model_used': f'{prov}:{model}'})}\n\n"
        )

        # True incremental SSE token streaming when OpenAI-compatible provider active
        raw_accum: List[str] = []
        streamed_live = False
        stream_interrupted = False
        openai_compat_urls = {
            "openai": ("https://api.openai.com/v1", llm_provider._api_key_for("openai")),
            "groq": ("https://api.groq.com/openai/v1", llm_provider._api_key_for("groq")),
            "nvidia": ("https://integrate.api.nvidia.com/v1", llm_provider._api_key_for("nvidia")),
        }
        if prov in openai_compat_urls and openai_compat_urls[prov][1]:
            base_url, api_key = openai_compat_urls[prov]
            try:
                async for piece in llm_provider.stream_openai_compat(
                    base_url=base_url,
                    api_key=api_key,
                    model=model,
                    messages=prep["messages"],
                    temperature=settings.LLM_TEMPERATURE,
                    max_tokens=settings.LLM_MAX_TOKENS,
                ):
                    raw_accum.append(piece)
                    streamed_live = True
                    yield f"event: token\ndata: {json.dumps({'token': piece})}\n\n"
            except Exception:
                stream_interrupted = streamed_live
                raw_accum.clear()
                streamed_live = False

        if streamed_live and "".join(raw_accum).strip():
            raw_answer = "".join(raw_accum).strip()
            model_used = f"{prov}:{model}"
        else:
            raw_answer, model_used = await llm_provider.generate(
                messages=prep["messages"],
                preferred_provider=prep["pref_prov"],
                preferred_model=prep["pref_model"],
            )

        assistant_msg_out = await run_in_threadpool(
            _finalize_rag_turn_sync,
            conversation_id,
            current_user.id,
            raw_answer=raw_answer,
            model_used=model_used,
            retrieval=prep["retrieval"],
            explanation_mode=req.explanation_mode,
        )
        assistant_out = assistant_msg_out.model_dump(mode="json")

        if not streamed_live:
            if stream_interrupted:
                yield f"event: reset\ndata: {json.dumps({'reason': 'stream_retry'})}\n\n"
            async for tok in llm_provider.stream_text_tokens(assistant_out["content"]):
                yield f"event: token\ndata: {json.dumps({'token': tok})}\n\n"

        yield (
            "event: citations\n"
            f"data: {json.dumps({'citations': assistant_out['citations'], 'verification_summary': assistant_out['verification_summary']})}\n\n"
        )
        yield f"event: done\ndata: {json.dumps({'assistant_message': assistant_out})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")
