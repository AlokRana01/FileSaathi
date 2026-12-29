from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator


class DocumentMetadataOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    title: Optional[str] = None
    author: Optional[str] = None
    ocr_used: bool = False
    sheets: List[str] = Field(default_factory=list)
    top_keywords: List[Dict[str, Any]] = Field(default_factory=list)
    topics: List[str] = Field(default_factory=list)
    structure_outline: List[Dict[str, Any]] = Field(default_factory=list)
    extracted_tables: List[Dict[str, Any]] = Field(default_factory=list)
    extra_meta: Dict[str, Any] = Field(default_factory=dict)


class ProcessingJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    status: str
    stage: str
    progress: int
    error_message: Optional[str] = None
    started_at: datetime
    completed_at: Optional[datetime] = None


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    original_filename: str
    file_type: str
    file_size: int
    sha256_hash: str
    status: str
    error_message: Optional[str] = None
    page_count: int
    word_count: int
    char_count: int
    section_count: int
    table_count: int
    chunk_count: int
    chunking_strategy: str
    chunk_size: int
    chunk_overlap: int
    created_at: datetime
    updated_at: datetime
    metadata_record: Optional[DocumentMetadataOut] = None


class DocumentListResponse(BaseModel):
    items: List[DocumentOut]
    total: int
    page: int
    page_size: int


class DocumentUploadItem(BaseModel):
    document: DocumentOut
    duplicate: bool = False
    message: str


class BatchUploadResponse(BaseModel):
    uploaded: List[DocumentUploadItem]
    errors: List[Dict[str, str]] = Field(default_factory=list)


class DocumentChunkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    document_id: str
    chunk_index: int
    text: str
    page_number: Optional[int] = None
    slide_number: Optional[int] = None
    sheet_name: Optional[str] = None
    row_range: Optional[str] = None
    section_heading: Optional[str] = None
    char_start: int
    char_end: int
    token_count: int


class DocumentContentResponse(BaseModel):
    document: DocumentOut
    chunks: List[DocumentChunkOut]
    preview_url: Optional[str] = None


class ReindexRequest(BaseModel):
    chunking_strategy: Optional[Literal["structure_aware", "recursive", "fixed_size", "heading_based", "semantic"]] = None
    chunk_size: Optional[int] = Field(default=None, ge=150, le=3000)
    chunk_overlap: Optional[int] = Field(default=None, ge=0, le=600)

    @model_validator(mode="after")
    def validate_overlap(self) -> "ReindexRequest":
        if self.chunk_size is not None and self.chunk_overlap is not None and self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be less than chunk_size.")
        return self
