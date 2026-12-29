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


def test_citation_verifier_catches_negation_wrong_numbers_unrelated_and_uncheckable() -> None:
    chunks = [
        {
            "document_id": "doc-1",
            "chunk_id": "chunk-1",
            "citation_tag": "[C1]",
            "citation_label": "[Policy.md, Page 1]",
            "filename": "Policy.md",
            "file_type": "md",
            "page_number": 1,
            "text": "Employees must rotate passwords every 90 days. Remote work is allowed up to 3 days per week.",
            "semantic_score": 0.9,
        }
    ]

    # 1. Negation flip must never be marked verified
    neg = verify_and_bind_citations(
        "Employees must NOT rotate passwords every 90 days [C1].",
        chunks,
    )
    assert len(neg.citations) == 1
    assert neg.citations[0].verified is False
    assert neg.citations[0].verification_status == "contradicted"
    assert neg.summary["verified_count"] == 0
    assert neg.summary["contradicted_count"] == 1

    # 2. Wrong number must never be marked verified
    num = verify_and_bind_citations(
        "Employees must rotate passwords every 30 days [C1].",
        chunks,
    )
    assert len(num.citations) == 1
    assert num.citations[0].verified is False
    assert num.citations[0].verification_status == "contradicted"
    assert num.summary["verified_count"] == 0
    assert num.summary["contradicted_count"] == 1

    # 3. Unrelated claim must never be marked verified (unsupported when semantic similarity is low)
    unrel = verify_and_bind_citations(
        "The cafeteria serves blueberry pancakes every Friday [C1].",
        chunks,
        nli_checker=lambda premise, hypothesis: None,
        semantic_sim_fn=lambda claim, premise: 0.45,
    )
    assert len(unrel.citations) == 1
    assert unrel.citations[0].verified is False
    assert unrel.citations[0].verification_status == "unsupported"
    assert unrel.summary["verified_count"] == 0

    # 4. Paraphrased claim when NLI/judge cannot run must show "not_checked", never "verified"
    para = verify_and_bind_citations(
        "Staff members have to update login credentials each quarter [C1].",
        chunks,
        nli_checker=lambda premise, hypothesis: None,
        semantic_sim_fn=lambda claim, premise: 0.71,
    )
    assert len(para.citations) == 1
    assert para.citations[0].verified is False
    assert para.citations[0].verification_status == "not_checked"
    assert para.summary["verified_count"] == 0
    assert para.summary["not_checked_count"] == 1

    # 4b. When NEITHER NLI nor semantic similarity can run, never claim 'verified'
    uncheckable = verify_and_bind_citations(
        "Staff members have to update login credentials each quarter [C1].",
        chunks,
        nli_checker=lambda premise, hypothesis: None,
        semantic_sim_fn=lambda claim, premise: None,
    )
    assert uncheckable.citations[0].verified is False
    assert uncheckable.citations[0].verification_status == "not_checked"

    # 5. Exact verbatim quote from chunk IS provably supported
    exact = verify_and_bind_citations(
        "- Employees must rotate passwords every 90 days. [C1]",
        chunks,
        nli_checker=lambda premise, hypothesis: None,
    )
    assert len(exact.citations) == 1
    assert exact.citations[0].verified is True
    assert exact.citations[0].verification_status == "verified"
    assert exact.summary["verified_count"] == 1

    # 6. Real NLI checker results map faithfully to verified / contradicted / unsupported
    ent = verify_and_bind_citations(
        "Staff update passwords quarterly [C1].",
        chunks,
        nli_checker=lambda premise, hypothesis: ("entailment", 0.94),
    )
    assert ent.citations[0].verified is True
    assert ent.citations[0].verification_status == "verified"

    con = verify_and_bind_citations(
        "Remote work is forbidden [C1].",
        chunks,
        nli_checker=lambda premise, hypothesis: ("contradiction", 0.92),
    )
    assert con.citations[0].verified is False
    assert con.citations[0].verification_status == "contradicted"

    neu = verify_and_bind_citations(
        "Employees enjoy rooftop yoga [C1].",
        chunks,
        nli_checker=lambda premise, hypothesis: ("neutral", 0.81),
    )
    assert neu.citations[0].verified is False
    assert neu.citations[0].verification_status == "unsupported"


def test_partial_quote_dropping_negation_or_condition_is_never_exact_verified() -> None:
    """Critical: A partial substring that drops leading negation or trailing condition must NOT pass exact_quote."""
    cases = [
        (
            "Under no circumstances should service account keys be stored in source repositories.",
            "service account keys be stored in source repositories.",
        ),
        (
            "Refunds are issued only if the sealed package is returned within 30 days.",
            "Refunds are issued.",
        ),
        (
            "Beta features are enabled for production workloads unless disabled by the compliance officer.",
            "Beta features are enabled for production workloads.",
        ),
        (
            "Overtime pay applies to hourly technicians except during paid holiday shutdowns.",
            "Overtime pay applies to hourly technicians.",
        ),
        (
            "International wire transfers are waived of fees provided that the amount exceeds $5,000.",
            "International wire transfers are waived of fees.",
        ),
    ]
    for src, claim in cases:
        chunks = [
            {
                "document_id": "doc-1",
                "chunk_id": "chunk-1",
                "citation_tag": "[C1]",
                "citation_label": "[Policy.md, Page 1]",
                "filename": "Policy.md",
                "file_type": "md",
                "page_number": 1,
                "text": src,
                "semantic_score": 0.9,
            }
        ]
        # With NLI unavailable, partial quote MUST NOT return 'verified' via exact_quote shortcut
        res = verify_and_bind_citations(
            f"{claim} [C1]",
            chunks,
            nli_checker=lambda premise, hypothesis: None,
            semantic_sim_fn=lambda c, p: 0.75,
        )
        assert res.citations[0].verified is False, f"Falsely verified partial quote: {claim!r} from {src!r}"
        assert res.citations[0].verification_method != "exact_quote"

