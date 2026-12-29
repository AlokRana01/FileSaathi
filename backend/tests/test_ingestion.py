from __future__ import annotations

import json
from pathlib import Path

import fitz
import pytest
from docx import Document as DocxDoc
from openpyxl import Workbook
from PIL import Image
from pptx import Presentation

from app.core.security import sanitize_filename, validate_upload_bytes
from app.services.ingestion.chunker import CHUNKING_STRATEGIES, chunk_extracted_document
from app.services.ingestion.extractors import extract_document


def _make_pdf(path: Path) -> None:
    doc = fitz.open()
    p1 = doc.new_page()
    p1.insert_text((72, 72), "Annual Financial Report\n\nRevenue reached $12.4 million in Q4 2025 due to enterprise expansion.")
    p2 = doc.new_page()
    p2.insert_text((72, 72), "Risk Assessment\n\nCloud infrastructure costs rose by 8% year-over-year.")
    doc.save(str(path))
    doc.close()


def _make_docx(path: Path) -> None:
    d = DocxDoc()
    d.add_heading("Project Architecture", level=1)
    d.add_paragraph("DocuMind uses hybrid retrieval combining Qdrant vectors and BM25 lexical search.")
    tbl = d.add_table(rows=2, cols=2)
    tbl.cell(0, 0).text = "Module"
    tbl.cell(0, 1).text = "Latency"
    tbl.cell(1, 0).text = "Retriever"
    tbl.cell(1, 1).text = "42ms"
    d.save(str(path))


def _make_xlsx(path: Path) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Revenue"
    ws.append(["Quarter", "Region", "Revenue_USD"])
    ws.append(["Q1", "North America", 450000])
    ws.append(["Q2", "Europe", 520000])
    ws2 = wb.create_sheet("Expenses")
    ws2.append(["Category", "Amount"])
    ws2.append(["Compute", 95000])
    wb.save(str(path))


def _make_pptx(path: Path) -> None:
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Q4 Strategy Overview"
    slide.placeholders[1].text = "Target ARR growth is 45% in 2026."
    slide.notes_slide.notes_text_frame.text = "Speaker note: emphasize enterprise tier."
    prs.save(str(path))


def test_security_validation_blocks_executables_and_traversal() -> None:
    assert sanitize_filename("../../etc/passwd") == "passwd"
    with pytest.raises(ValueError, match="Executable"):
        validate_upload_bytes("malware.txt", b"MZ\x90\x00fake_exe_payload", 10)
    with pytest.raises(ValueError, match="signature"):
        validate_upload_bytes("fake.pdf", b"not-a-real-pdf-header", 10)
    with pytest.raises(ValueError, match="Unsupported"):
        validate_upload_bytes("payload.exe", b"hello", 10)


def test_multiformat_extraction_and_metadata(tmp_path: Path) -> None:
    pdf_path = tmp_path / "report.pdf"
    _make_pdf(pdf_path)
    pdf_doc = extract_document(pdf_path, "pdf")
    assert pdf_doc.page_count == 2
    assert "12.4 million" in pdf_doc.full_text
    assert pdf_doc.segments[0].page_number == 1
    assert pdf_doc.segments[1].page_number == 2

    docx_path = tmp_path / "arch.docx"
    _make_docx(docx_path)
    docx_doc = extract_document(docx_path, "docx")
    assert docx_doc.table_count == 1
    assert "hybrid retrieval" in docx_doc.full_text

    xlsx_path = tmp_path / "sales.xlsx"
    _make_xlsx(xlsx_path)
    xlsx_doc = extract_document(xlsx_path, "xlsx")
    assert xlsx_doc.sheets == ["Revenue", "Expenses"]
    assert any(s.sheet_name == "Revenue" and "520000" in s.text for s in xlsx_doc.segments)

    pptx_path = tmp_path / "deck.pptx"
    _make_pptx(pptx_path)
    pptx_doc = extract_document(pptx_path, "pptx")
    assert pptx_doc.page_count == 1
    assert pptx_doc.segments[0].slide_number == 1
    assert "Speaker Notes" in pptx_doc.full_text

    json_path = tmp_path / "data.json"
    json_path.write_text(json.dumps({"service": "DocuMind", "uptime": "99.95%"}), encoding="utf-8")
    json_doc = extract_document(json_path, "json")
    assert "99.95%" in json_doc.full_text

    html_path = tmp_path / "page.html"
    html_path.write_text("<html><body><h1>Policy</h1><p>Retention is 30 days.</p><script>alert(1)</script></body></html>", encoding="utf-8")
    html_doc = extract_document(html_path, "html")
    assert "Retention is 30 days." in html_doc.full_text
    assert "alert(1)" not in html_doc.full_text

    xml_path = tmp_path / "config.xml"
    xml_path.write_text("<config><timeout>45</timeout></config>", encoding="utf-8")
    xml_doc = extract_document(xml_path, "xml")
    assert "45" in xml_doc.full_text

    img_path = tmp_path / "scan.png"
    Image.new("RGB", (120, 60), color="white").save(img_path)
    img_doc = extract_document(img_path, "png")
    assert img_doc.page_count == 1


def test_all_chunking_strategies_preserve_metadata(tmp_path: Path) -> None:
    md_path = tmp_path / "guide.md"
    md_path.write_text(
        "# Overview\nDocuMind indexes documents.\n\n## Retrieval\nHybrid retrieval uses Qdrant and BM25. Reranking refines the top results.\n",
        encoding="utf-8",
    )
    extracted = extract_document(md_path, "md")
    for strat in CHUNKING_STRATEGIES:
        chunks = chunk_extracted_document(extracted, strategy=strat, chunk_size=120, chunk_overlap=20)
        assert len(chunks) >= 1
        assert all(c.page_number == 1 for c in chunks)
        assert all(c.section_heading for c in chunks)


def test_pdf_ocr_merge_preserves_short_native_text(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Issue M: When a PDF page has <40 chars of native text and OCR succeeds, do not discard the native text."""
    from app.services.ingestion import extractors as ext_mod

    pdf = fitz.open()
    p = pdf.new_page()
    p.insert_text((72, 72), "Header Ref: INV-42")
    pdf_path = tmp_path / "partial_scan.pdf"
    pdf.save(str(pdf_path))
    pdf.close()

    monkeypatch.setattr(ext_mod, "ocr_pil_image", lambda img: ("Total due is $500.00.", True))
    doc = extract_document(pdf_path, "pdf")
    assert doc.ocr_used is True
    assert "INV-42" in doc.full_text
    assert "$500.00" in doc.full_text
