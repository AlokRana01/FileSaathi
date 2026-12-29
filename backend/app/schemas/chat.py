from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


CitationVerificationStatus = Literal["verified", "unsupported", "contradicted", "not_checked"]


class CitationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: Optional[str] = None
    document_id: Optional[str] = None
    chunk_id: str
    citation_label: str
    citation_tag: str
    filename: str
    file_type: str
    page_number: Optional[int] = None
    slide_number: Optional[int] = None
    sheet_name: Optional[str] = None
    row_range: Optional[str] = None
    section_heading: Optional[str] = None
    quoted_passage: str
    char_start: int = 0
    char_end: int = 0
    confidence: float = 0.0
    verified: bool = False
    verification_status: CitationVerificationStatus = "not_checked"
    verification_reason: Optional[str] = None
    verification_method: Optional[str] = None


class ConversationCreate(BaseModel):
    title: str = Field(default="New Document Chat", min_length=1, max_length=255)
    document_ids: List[str] = Field(default_factory=list, max_length=50)


class ConversationUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    document_ids: Optional[List[str]] = Field(default=None, max_length=50)


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    document_ids: List[str]
    created_at: datetime
    updated_at: datetime


class ChatMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    conversation_id: str
    role: str
    content: str
    model_used: Optional[str] = None
    rewritten_query: Optional[str] = None
    verification_summary: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    citations: List[CitationOut] = Field(default_factory=list)

    @model_validator(mode="after")
    def hydrate_citation_statuses(self) -> "ChatMessageOut":
        status_map = (self.verification_summary or {}).get("citation_statuses")
        if not isinstance(status_map, dict):
            for cit in self.citations:
                if cit.verification_status == "not_checked" and cit.verified:
                    cit.verification_status = "verified"
            return self
        allowed = {"verified", "unsupported", "contradicted", "not_checked"}
        for cit in self.citations:
            entry = status_map.get(cit.citation_tag)
            if isinstance(entry, dict):
                raw_status = str(entry.get("status") or "").lower()
                if raw_status in allowed:
                    cit.verification_status = raw_status  # type: ignore[assignment]
                    cit.verified = raw_status == "verified"
                reason = entry.get("reason")
                method = entry.get("method")
                cit.verification_reason = str(reason) if reason else None
                cit.verification_method = str(method) if method else None
            elif not cit.verified:
                cit.verification_status = "not_checked"
        return self


class AskRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000)
    document_ids: Optional[List[str]] = Field(default=None, max_length=50)
    explanation_mode: Literal["standard", "beginner", "detailed", "technical"] = "standard"
    top_k: Optional[int] = Field(default=None, ge=1, le=20)
    allow_general_knowledge: bool = False

    @field_validator("query")
    @classmethod
    def query_must_not_be_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Query must not be empty.")
        return v


class AskResponse(BaseModel):
    user_message: ChatMessageOut
    assistant_message: ChatMessageOut
