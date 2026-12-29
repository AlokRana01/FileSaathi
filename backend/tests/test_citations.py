from __future__ import annotations

from app.services.llm.citation_verifier import (
    synthesize_extractive_answer,
    verify_and_bind_citations,
)
from app.services.llm.prompts import INSUFFICIENT_EVIDENCE_MSG
from app.services.rag.context_builder import format_citation_label


def test_citation_label_formats() -> None:
    assert (
        format_citation_label(
            {"filename": "Annual_Report.pdf", "page_number": 12, "section_heading": "Financial Performance"}
        )
        == "[Annual_Report.pdf, Page 12, Section: Financial Performance]"
    )
    assert (
        format_citation_label(
            {"filename": "Sales_Data.xlsx", "sheet_name": "Revenue", "row_range": "Rows 10-15"}
        )
        == "[Sales_Data.xlsx, Sheet: Revenue, Rows 10-15]"
    )
    assert (
        format_citation_label({"filename": "Project_Report.pptx", "slide_number": 8})
        == "[Project_Report.pptx, Slide 8]"
    )


def test_citation_verification_rejects_fabricated_tags() -> None:
    tagged_chunks = [
        {
            "document_id": "doc-1",
            "chunk_id": "chunk-1",
            "citation_tag": "[C1]",
            "citation_label": "[Annual_Report.pdf, Page 12, Section: Revenue]",
            "filename": "Annual_Report.pdf",
            "file_type": "pdf",
            "page_number": 12,
            "section_heading": "Revenue",
            "text": "Annual recurring revenue reached $18.5 million in fiscal year 2025.",
            "char_start": 10,
            "char_end": 75,
            "semantic_score": 0.91,
        }
    ]
    raw = "Annual recurring revenue reached $18.5 million in fiscal year 2025 [C1]. Secret profit was $99B [C99]."
    ver = verify_and_bind_citations(raw, tagged_chunks)
    assert "[C1]" in ver.cleaned_answer
    assert "[C99]" not in ver.cleaned_answer
    assert ver.summary["rejected_tags"] == ["[C99]"]
    assert len(ver.citations) == 1
    assert ver.citations[0].page_number == 12
    assert "18.5 million" in ver.citations[0].quoted_passage


def test_insufficient_evidence_handled_honestly() -> None:
    tagged_chunks = [
        {
            "document_id": "doc-1",
            "chunk_id": "chunk-1",
            "citation_tag": "[C1]",
            "citation_label": "[Notes.txt, Page 1]",
            "filename": "Notes.txt",
            "file_type": "txt",
            "page_number": 1,
            "text": "PostgreSQL stores relational metadata and user settings.",
            "semantic_score": 0.05,
        }
    ]
    ans = synthesize_extractive_answer("What is the orbital velocity of Mars?", tagged_chunks)
    assert ans == INSUFFICIENT_EVIDENCE_MSG
