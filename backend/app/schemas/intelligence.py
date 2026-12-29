from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

from app.schemas.chat import CitationOut


class SummarizeRequest(BaseModel):
    document_ids: List[str] = Field(min_length=1, max_length=25)
    mode: Literal["short", "detailed", "executive", "chapter", "section", "takeaways"] = "executive"


class ExplainRequest(BaseModel):
    document_id: str = Field(min_length=1, max_length=64)
    mode: Literal[
        "beginner", "simple", "technical", "step_by_step", "terminology", "examples", "passage"
    ] = "beginner"
    topic_or_passage: Optional[str] = Field(default=None, max_length=2000)


class ExtractRequest(BaseModel):
    document_id: str = Field(min_length=1, max_length=64)
    categories: List[str] = Field(
        default_factory=lambda: ["names", "dates", "organizations", "numbers", "keywords", "tables", "financial", "findings"],
        max_length=20,
    )


class CompareRequest(BaseModel):
    document_ids: List[str] = Field(min_length=2, max_length=10)
    focus: Optional[str] = Field(default=None, max_length=1000)


class StudyRequest(BaseModel):
    document_ids: List[str] = Field(min_length=1, max_length=25)
    mode: Literal[
        "exam_notes", "short_qa", "long_qa", "mcq", "flashcards", "practice_test", "topics", "revision"
    ] = "exam_notes"
    difficulty: Literal["beginner", "intermediate", "advanced"] = "intermediate"
    answer_length: Literal["short", "medium", "detailed"] = "medium"
    num_items: int = Field(default=5, ge=1, le=20)


class IntelligenceResponse(BaseModel):
    title: str
    mode: str
    content: str
    structured_data: Dict[str, Any] = Field(default_factory=dict)
    citations: List[CitationOut] = Field(default_factory=list)
    model_used: str


class ExportRequest(BaseModel):
    title: str = Field(default="FileSaathi Export", min_length=1, max_length=255)
    export_type: Literal["summary", "notes", "answer", "content", "tables", "comparison", "extract", "explain"] = "summary"
    format: str = Field(default="pdf", min_length=1, max_length=16)
    content: str = Field(default="", max_length=500_000)
    tables: List[Dict[str, Any]] = Field(default_factory=list, max_length=50)
    citations: List[CitationOut] = Field(default_factory=list, max_length=200)
    source_ids: List[str] = Field(default_factory=list, max_length=50)
