from __future__ import annotations

import csv
import io
import json
import math
import re
import subprocess
import tempfile
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

import defusedxml.ElementTree as DefusedET
import pymupdf as fitz  # PyMuPDF
from bs4 import BeautifulSoup
from docx import Document as DocxDocument
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table as DocxTable
from docx.text.paragraph import Paragraph as DocxParagraph
from ebooklib import ITEM_DOCUMENT, epub
from odf import text as odf_text, table as odf_table
from odf.opendocument import load as load_odt
from openpyxl import load_workbook
from pptx import Presentation
from striprtf.striprtf import rtf_to_text
import xlrd

from app.core.config import settings
from app.core.logging import logger
from app.services.ingestion.ocr import ocr_image_bytes, ocr_pil_image


@dataclass
class ExtractedSegment:
    text: str
    page_number: Optional[int] = None
    slide_number: Optional[int] = None
    sheet_name: Optional[str] = None
    row_range: Optional[str] = None
    section_heading: Optional[str] = None
    char_start: int = 0
    char_end: int = 0
    is_table: bool = False


@dataclass
class ExtractedDocument:
    segments: List[ExtractedSegment] = field(default_factory=list)
    page_count: int = 1
    section_count: int = 0
    table_count: int = 0
    title: Optional[str] = None
    author: Optional[str] = None
    ocr_used: bool = False
    sheets: List[str] = field(default_factory=list)
    extracted_tables: List[Dict[str, Any]] = field(default_factory=list)
    structure_outline: List[Dict[str, Any]] = field(default_factory=list)
    extra_meta: Dict[str, Any] = field(default_factory=dict)

    @property
    def full_text(self) -> str:
        return "\n\n".join(seg.text for seg in self.segments if seg.text.strip())


def _normalize_whitespace(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _assign_char_offsets(doc: ExtractedDocument) -> ExtractedDocument:
    cursor = 0
    headings_seen = set()
    outline: List[Dict[str, Any]] = []
    for seg in doc.segments:
        seg.text = _normalize_whitespace(seg.text)
        seg.char_start = cursor
        seg.char_end = cursor + len(seg.text)
        cursor = seg.char_end + 2
        if seg.section_heading and seg.section_heading not in headings_seen:
            headings_seen.add(seg.section_heading)
            outline.append(
                {
                    "heading": seg.section_heading,
                    "page_number": seg.page_number,
                    "slide_number": seg.slide_number,
                    "sheet_name": seg.sheet_name,
                }
            )
    doc.segments = [s for s in doc.segments if s.text]
    doc.structure_outline = outline[:100]
    doc.section_count = len(headings_seen)
    return doc


def extract_document(file_path: Path, file_type: str) -> ExtractedDocument:
    ext = file_type.lower()

    if ext == "pdf":
        doc = _extract_pdf(file_path)
    elif ext == "docx":
        doc = _extract_docx(file_path)
    elif ext == "doc":
        doc = _extract_legacy_binary_office(file_path, "doc")
    elif ext in {"txt", "md"}:
        doc = _extract_text_or_markdown(file_path.read_bytes(), is_markdown=(ext == "md"))
    elif ext == "rtf":
        doc = _extract_rtf(file_path.read_bytes())
    elif ext == "odt":
        doc = _extract_odt(file_path)
    elif ext == "epub":
        doc = _extract_epub(file_path)
    elif ext == "csv":
        doc = _extract_csv(file_path.read_bytes())
    elif ext == "xlsx":
        doc = _extract_xlsx(file_path)
    elif ext == "xls":
        doc = _extract_xls(file_path)
    elif ext == "pptx":
        doc = _extract_pptx(file_path)
    elif ext == "ppt":
        doc = _extract_legacy_binary_office(file_path, "ppt")
    elif ext == "json":
        doc = _extract_json(file_path.read_bytes())
    elif ext == "xml":
        doc = _extract_xml(file_path.read_bytes())
    elif ext == "html":
        doc = _extract_html(file_path.read_bytes())
    elif ext in {"png", "jpg", "jpeg", "tiff", "webp"}:
        doc = _extract_image(file_path.read_bytes())
    else:
        raise ValueError(f"Unsupported file type: {file_type}")

    return _assign_char_offsets(doc)


def _extract_pdf(file_path: Path) -> ExtractedDocument:
    result = ExtractedDocument()
    with fitz.open(str(file_path)) as pdf:
        if pdf.needs_pass:
            raise ValueError("PDF is password-protected or encrypted and cannot be indexed.")
        if len(pdf) > settings.MAX_PDF_PAGES:
            raise ValueError(f"PDF page count ({len(pdf)}) exceeds maximum limit of {settings.MAX_PDF_PAGES} pages.")
        result.page_count = max(len(pdf), 1)
        meta = pdf.metadata or {}
        result.title = meta.get("title") or None
        result.author = meta.get("author") or None
        result.extra_meta = {k: str(v) for k, v in meta.items() if v}

        current_heading: Optional[str] = None
        for idx, page in enumerate(pdf, start=1):
            page_dict = page.get_text("dict")
            blocks_text: List[str] = []
            for block in page_dict.get("blocks", []):
                if block.get("type") != 0:
                    continue
                lines_text: List[str] = []
                max_font = 0.0
                for line in block.get("lines", []):
                    spans = line.get("spans", [])
                    line_str = "".join(sp.get("text", "") for sp in spans).strip()
                    for sp in spans:
                        max_font = max(max_font, float(sp.get("size", 0.0)))
                    if line_str:
                        lines_text.append(line_str)
                joined = " ".join(lines_text).strip()
                if not joined:
                    continue
                if max_font >= 13.5 and len(joined) <= 120:
                    current_heading = joined
                blocks_text.append(joined)

            page_text = "\n\n".join(blocks_text).strip()

            # Table extraction via PyMuPDF
            try:
                tables = page.find_tables()
                if tables and tables.tables:
                    for t_idx, tbl in enumerate(tables.tables, start=1):
                        rows = tbl.extract() or []
                        if rows:
                            result.table_count += 1
                            headers = [str(c or "").strip() for c in rows[0]]
                            formatted_rows = [" | ".join(str(c or "").strip() for c in r) for r in rows]
                            table_text = "\n".join(formatted_rows)
                            result.extracted_tables.append(
                                {
                                    "page_number": idx,
                                    "table_index": t_idx,
                                    "headers": headers,
                                    "rows": rows[:30],
                                }
                            )
                            result.segments.append(
                                ExtractedSegment(
                                    text=f"[Table on Page {idx}]\n{table_text}",
                                    page_number=idx,
                                    section_heading=current_heading,
                                    is_table=True,
                                )
                            )
            except Exception as exc:
                logger.warning(f"PDF table extraction failed on {file_path.name} page {idx}: {exc}")

            # OCR fallback for scanned / image-only pages with pixel area cap
            if len(page_text) < 40:
                rect = page.rect
                base_area = max(1.0, float(rect.width * rect.height))
                scale_for_200 = 200.0 / 72.0
                if base_area * (scale_for_200 ** 2) > settings.MAX_PDF_RENDER_PIXELS:
                    capped_scale = math.sqrt(settings.MAX_PDF_RENDER_PIXELS / base_area)
                    dpi = max(72, int(capped_scale * 72))
                else:
                    dpi = 200
                pix = page.get_pixmap(dpi=dpi)
                from PIL import Image
                img = Image.open(io.BytesIO(pix.tobytes("png")))
                ocr_text, ok = ocr_pil_image(img)
                if ok and ocr_text:
                    result.ocr_used = True
                    if page_text and page_text.lower() not in ocr_text.lower():
                        page_text = f"{page_text}\n\n{ocr_text}"
                    else:
                        page_text = ocr_text
                elif not page_text:
                    page_text = f"[Scanned Page {idx}: OCR unavailable — install Tesseract OCR to extract scanned image text.]"
                    result.extra_meta["ocr_warning"] = "Tesseract OCR not installed on host."

            if page_text:
                result.segments.append(
                    ExtractedSegment(
                        text=page_text,
                        page_number=idx,
                        section_heading=current_heading,
                    )
                )
    return result


def _extract_docx(file_path: Path) -> ExtractedDocument:
    doc = DocxDocument(str(file_path))
    result = ExtractedDocument()
    result.title = doc.core_properties.title or None
    result.author = doc.core_properties.author or None

    current_heading = "Document Body"
    buffer: List[str] = []
    logical_page = 1

    def flush_buffer() -> None:
        nonlocal buffer
        if buffer:
            result.segments.append(
                ExtractedSegment(
                    text="\n".join(buffer),
                    page_number=logical_page,
                    section_heading=current_heading,
                )
            )
            buffer = []

    for child in doc.element.body.iterchildren():
        if isinstance(child, CT_P):
            para = DocxParagraph(child, doc)
            text = para.text.strip()
            if not text:
                continue
            style_name = (para.style.name or "").lower() if para.style else ""
            if "heading" in style_name or style_name == "title":
                flush_buffer()
                current_heading = text
                buffer.append(text)
            else:
                buffer.append(text)
            if len("\n".join(buffer)) > 2200:
                flush_buffer()
                logical_page += 1
        elif isinstance(child, CT_Tbl):
            flush_buffer()
            tbl = DocxTable(child, doc)
            rows = [[cell.text.strip().replace("\n", " ") for cell in row.cells] for row in tbl.rows]
            if rows:
                result.table_count += 1
                result.extracted_tables.append(
                    {"page_number": logical_page, "headers": rows[0], "rows": rows[:30]}
                )
                table_str = "\n".join(" | ".join(r) for r in rows)
                result.segments.append(
                    ExtractedSegment(
                        text=table_str,
                        page_number=logical_page,
                        section_heading=current_heading,
                        is_table=True,
                    )
                )
    flush_buffer()
    result.page_count = max(logical_page, 1)
    return result


def _extract_text_or_markdown(raw_bytes: bytes, is_markdown: bool) -> ExtractedDocument:
    text = raw_bytes.decode("utf-8", errors="replace")
    result = ExtractedDocument(page_count=1)
    if not is_markdown:
        paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
        chunk: List[str] = []
        page = 1
        for p in paras:
            chunk.append(p)
            if sum(len(x) for x in chunk) > 2500:
                result.segments.append(ExtractedSegment(text="\n\n".join(chunk), page_number=page))
                chunk = []
                page += 1
        if chunk:
            result.segments.append(ExtractedSegment(text="\n\n".join(chunk), page_number=page))
        result.page_count = max(page, 1)
        return result

    current_heading = "Introduction"
    buffer: List[str] = []
    page = 1
    for line in text.splitlines():
        heading_match = re.match(r"^(#{1,6})\s+(.+)$", line.strip())
        if heading_match:
            if buffer:
                result.segments.append(
                    ExtractedSegment(
                        text="\n".join(buffer),
                        page_number=page,
                        section_heading=current_heading,
                    )
                )
                buffer = []
            current_heading = heading_match.group(2).strip()
            if result.title is None and len(heading_match.group(1)) == 1:
                result.title = current_heading
            buffer.append(line.strip())
        else:
            buffer.append(line)
            if "|" in line and re.match(r"^\s*\|.+\|\s*$", line):
                pass
    if buffer:
        result.segments.append(
            ExtractedSegment(
                text="\n".join(buffer),
                page_number=page,
                section_heading=current_heading,
            )
        )
    return result


def _extract_rtf(raw_bytes: bytes) -> ExtractedDocument:
    text = rtf_to_text(raw_bytes.decode("utf-8", errors="replace"))
    return ExtractedDocument(
        segments=[ExtractedSegment(text=text, page_number=1, section_heading="RTF Content")],
        page_count=1,
    )


def _extract_odt(file_path: Path) -> ExtractedDocument:
    odt = load_odt(str(file_path))
    result = ExtractedDocument(page_count=1)
    current_heading = "Document"
    buffer: List[str] = []

    def _node_text(node: Any) -> str:
        parts: List[str] = []
        if hasattr(node, "data"):
            parts.append(str(node.data))
        for child in getattr(node, "childNodes", []):
            parts.append(_node_text(child))
        return "".join(parts).strip()

    def _flush() -> None:
        nonlocal buffer
        if buffer:
            result.segments.append(
                ExtractedSegment(
                    text="\n\n".join(buffer),
                    page_number=1,
                    section_heading=current_heading,
                )
            )
            buffer = []

    def _qname_local(node: Any) -> str:
        qn = getattr(node, "qname", None)
        if isinstance(qn, tuple) and len(qn) == 2:
            return str(qn[1]).lower()
        return ""

    def _walk(parent: Any) -> None:
        nonlocal current_heading
        for elem in getattr(parent, "childNodes", []):
            local = _qname_local(elem)
            if local == "h":
                t = _node_text(elem)
                if t:
                    _flush()
                    current_heading = t
                    buffer.append(f"## {t}")
            elif local == "p":
                t = _node_text(elem)
                if t:
                    buffer.append(t)
            elif local == "table":
                _flush()
                result.table_count += 1
                rows = []
                for row in elem.getElementsByType(odf_table.TableRow):
                    cells = [_node_text(cell) for cell in row.getElementsByType(odf_table.TableCell)]
                    if any(cells):
                        rows.append(cells)
                if rows:
                    result.extracted_tables.append({"headers": rows[0], "rows": rows[:30]})
                    result.segments.append(
                        ExtractedSegment(
                            text="\n".join(" | ".join(r) for r in rows),
                            page_number=1,
                            section_heading=current_heading,
                            is_table=True,
                        )
                    )
            elif local in {"list", "list-item", "section"}:
                _walk(elem)

    _walk(odt.text)
    _flush()
    return result


def _append_epub_html_segment(result: ExtractedDocument, raw_html: bytes, chapter_idx: int) -> int:
    soup = BeautifulSoup(raw_html, "html.parser")
    for tag in soup(["script", "style"]):
        tag.decompose()
    text = soup.get_text("\n", strip=True)
    if not text:
        return chapter_idx
    chapter_idx += 1
    h = soup.find(["h1", "h2", "h3"])
    heading = h.get_text(strip=True) if h else f"Chapter {chapter_idx}"
    result.segments.append(
        ExtractedSegment(
            text=text,
            page_number=chapter_idx,
            section_heading=heading,
        )
    )
    return chapter_idx


def _extract_epub(file_path: Path) -> ExtractedDocument:
    result = ExtractedDocument()
    chapter_idx = 0
    try:
        book = epub.read_epub(str(file_path), options={"ignore_ncx": True})
        title_meta = book.get_metadata("DC", "title")
        author_meta = book.get_metadata("DC", "creator")
        if title_meta:
            result.title = title_meta[0][0]
        if author_meta:
            result.author = author_meta[0][0]
        for item in book.get_items_of_type(ITEM_DOCUMENT):
            chapter_idx = _append_epub_html_segment(result, item.get_content(), chapter_idx)
    except Exception as exc:
        if "ncx" not in str(exc).lower():
            raise
        logger.warning(f"EPUB NCX metadata missing in {file_path.name}; falling back to direct XHTML ZIP extraction.")
        max_uncompressed = 50 * 1024 * 1024
        seen_bytes = 0
        with zipfile.ZipFile(file_path, "r") as zf:
            html_names = sorted(
                n for n in zf.namelist()
                if n.lower().endswith((".xhtml", ".html", ".htm")) and not n.lower().endswith("nav.xhtml")
            )
            for name in html_names:
                info = zf.getinfo(name)
                if info.file_size > 20 * 1024 * 1024:
                    continue
                seen_bytes += info.file_size
                if seen_bytes > max_uncompressed:
                    break
                chapter_idx = _append_epub_html_segment(result, zf.read(name), chapter_idx)

    result.page_count = max(chapter_idx, 1)
    return result


def _rows_to_segments(
    rows: List[List[Any]],
    sheet_name: str,
    result: ExtractedDocument,
    page_number: int,
    batch_size: int = 20,
) -> None:
    if not rows:
        return
    clean_rows = [[str(c if c is not None else "").strip() for c in r] for r in rows]
    clean_rows = [r for r in clean_rows if any(r)]
    if not clean_rows:
        return

    headers = clean_rows[0]
    data_rows = clean_rows[1:] if len(clean_rows) > 1 else clean_rows
    result.table_count += 1
    result.extracted_tables.append(
        {
            "sheet_name": sheet_name,
            "headers": headers,
            "rows": clean_rows[:35],
        }
    )

    start_row_num = 2 if len(clean_rows) > 1 else 1
    for i in range(0, len(data_rows), batch_size):
        batch = data_rows[i : i + batch_size]
        r_start = start_row_num + i
        r_end = r_start + len(batch) - 1
        row_range = f"Rows {r_start}-{r_end}" if r_end > r_start else f"Row {r_start}"
        lines = [f"Sheet: {sheet_name} | Columns: {' | '.join(headers)}"]
        for offset, row in enumerate(batch):
            row_idx = r_start + offset
            pairs = [
                f"{headers[col_i] if col_i < len(headers) and headers[col_i] else f'Col{col_i+1}'}: {val}"
                for col_i, val in enumerate(row)
                if val != ""
            ]
            lines.append(f"Row {row_idx}: " + " | ".join(pairs))
        result.segments.append(
            ExtractedSegment(
                text="\n".join(lines),
                page_number=page_number,
                sheet_name=sheet_name,
                row_range=row_range,
                section_heading=f"Sheet: {sheet_name}",
                is_table=True,
            )
        )


def _extract_csv(raw_bytes: bytes) -> ExtractedDocument:
    decoded = raw_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.reader(io.StringIO(decoded))
    rows = list(reader)
    result = ExtractedDocument(page_count=1, sheets=["CSV"])
    _rows_to_segments(rows, "CSV", result, page_number=1)
    return result


def _extract_xlsx(file_path: Path) -> ExtractedDocument:
    wb = load_workbook(filename=str(file_path), data_only=True, read_only=True)
    result = ExtractedDocument(sheets=list(wb.sheetnames))
    for s_idx, sheet_name in enumerate(wb.sheetnames, start=1):
        ws = wb[sheet_name]
        rows = [list(r) for r in ws.iter_rows(values_only=True)]
        _rows_to_segments(rows, sheet_name, result, page_number=s_idx)
    wb.close()
    result.page_count = max(len(result.sheets), 1)
    return result


def _extract_xls(file_path: Path) -> ExtractedDocument:
    wb = xlrd.open_workbook(str(file_path))
    result = ExtractedDocument(sheets=list(wb.sheet_names()))
    for s_idx, sheet_name in enumerate(wb.sheet_names(), start=1):
        ws = wb.sheet_by_name(sheet_name)
        rows = [ws.row_values(r) for r in range(ws.nrows)]
        _rows_to_segments(rows, sheet_name, result, page_number=s_idx)
    result.page_count = max(len(result.sheets), 1)
    return result


def _extract_pptx(file_path: Path) -> ExtractedDocument:
    prs = Presentation(str(file_path))
    result = ExtractedDocument(page_count=max(len(prs.slides), 1))
    for idx, slide in enumerate(prs.slides, start=1):
        title = None
        if slide.shapes.title and slide.shapes.title.text:
            title = slide.shapes.title.text.strip()
        heading = title or f"Slide {idx}"
        texts: List[str] = [f"Slide {idx}: {heading}"]
        for shape in slide.shapes:
            if shape.has_text_frame:
                t = shape.text_frame.text.strip()
                if t and t != title:
                    texts.append(t)
            if shape.has_table:
                result.table_count += 1
                rows = [[c.text.strip().replace("\n", " ") for c in r.cells] for r in shape.table.rows]
                if rows:
                    result.extracted_tables.append(
                        {"slide_number": idx, "headers": rows[0], "rows": rows[:30]}
                    )
                    texts.append("[Table]\n" + "\n".join(" | ".join(r) for r in rows))
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                texts.append(f"[Speaker Notes]\n{notes}")

        result.segments.append(
            ExtractedSegment(
                text="\n\n".join(texts),
                page_number=idx,
                slide_number=idx,
                section_heading=heading,
            )
        )
    return result


def _extract_legacy_binary_office(file_path: Path, ext: str) -> ExtractedDocument:
    """Best-effort extraction for legacy .doc/.ppt binaries without external Office."""
    with tempfile.TemporaryDirectory() as tmpdir:
        try:
            proc = subprocess.run(
                ["soffice", "--headless", "--convert-to", "txt:Text", "--outdir", tmpdir, str(file_path)],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if proc.returncode == 0:
                converted = Path(tmpdir) / f"{file_path.stem}.txt"
                if converted.exists():
                    return _extract_text_or_markdown(converted.read_bytes(), is_markdown=False)
        except Exception:
            pass

    raw = file_path.read_bytes()
    ascii_runs = re.findall(rb"[ -~\r\n\t]{6,}", raw)
    utf16_runs = re.findall(rb"(?:[ -~]\x00){6,}", raw)
    decoded_parts = [r.decode("ascii", errors="ignore") for r in ascii_runs] + [
        r.decode("utf-16le", errors="ignore") for r in utf16_runs
    ]
    text = _normalize_whitespace("\n".join(decoded_parts))
    if not text:
        text = f"[Legacy .{ext} binary contained no recoverable plain text without LibreOffice/Office.]"
    return ExtractedDocument(
        segments=[ExtractedSegment(text=text, page_number=1, section_heading=f"Legacy .{ext.upper()} Content")],
        page_count=1,
        extra_meta={"legacy_fallback": True},
    )


def _extract_json(raw_bytes: bytes) -> ExtractedDocument:
    data = json.loads(raw_bytes.decode("utf-8", errors="replace"))
    result = ExtractedDocument(page_count=1)

    def _format_val(val: Any) -> str:
        return json.dumps(val, indent=2, ensure_ascii=False)

    if isinstance(data, dict):
        for idx, (k, v) in enumerate(data.items(), start=1):
            result.segments.append(
                ExtractedSegment(
                    text=f"{k}:\n{_format_val(v)}",
                    page_number=1,
                    section_heading=str(k),
                )
            )
    elif isinstance(data, list):
        batch = 25
        for i in range(0, len(data), batch):
            slice_items = data[i : i + batch]
            result.segments.append(
                ExtractedSegment(
                    text=_format_val(slice_items),
                    page_number=1,
                    row_range=f"Items {i+1}-{i+len(slice_items)}",
                    section_heading=f"Records {i+1}-{i+len(slice_items)}",
                )
            )
    else:
        result.segments.append(ExtractedSegment(text=str(data), page_number=1, section_heading="JSON Value"))
    return result


def _extract_xml(raw_bytes: bytes) -> ExtractedDocument:
    root = DefusedET.fromstring(raw_bytes.decode("utf-8", errors="replace"))
    result = ExtractedDocument(page_count=1)
    lines: List[str] = []

    def walk(elem: Any, path: str) -> None:
        tag = elem.tag.split("}")[-1]
        cur = f"{path}/{tag}" if path else tag
        txt = (elem.text or "").strip()
        attrs = " ".join(f"{k}={v}" for k, v in elem.attrib.items())
        if txt or attrs:
            lines.append(f"[{cur}] {attrs} {txt}".strip())
        for child in elem:
            walk(child, cur)

    walk(root, "")
    if lines:
        batch = 40
        for i in range(0, len(lines), batch):
            result.segments.append(
                ExtractedSegment(
                    text="\n".join(lines[i : i + batch]),
                    page_number=1,
                    section_heading=root.tag.split("}")[-1],
                )
            )
    return result


def _extract_html(raw_bytes: bytes) -> ExtractedDocument:
    soup = BeautifulSoup(raw_bytes.decode("utf-8", errors="replace"), "html.parser")
    for tag in soup(["script", "style", "noscript", "svg"]):
        tag.decompose()
    result = ExtractedDocument(page_count=1)
    if soup.title and soup.title.string:
        result.title = soup.title.string.strip()

    current_heading = result.title or "HTML Document"
    buffer: List[str] = []

    def flush() -> None:
        nonlocal buffer
        if buffer:
            result.segments.append(
                ExtractedSegment(
                    text="\n".join(buffer),
                    page_number=1,
                    section_heading=current_heading,
                )
            )
            buffer = []

    body = soup.body or soup
    for elem in body.find_all(["h1", "h2", "h3", "h4", "p", "li", "table", "pre"], recursive=True):
        if elem.name in {"h1", "h2", "h3", "h4"}:
            flush()
            current_heading = elem.get_text(" ", strip=True)
            if current_heading:
                buffer.append(current_heading)
        elif elem.name == "table":
            flush()
            rows = []
            for tr in elem.find_all("tr"):
                cells = [td.get_text(" ", strip=True) for td in tr.find_all(["th", "td"])]
                if any(cells):
                    rows.append(cells)
            if rows:
                result.table_count += 1
                result.extracted_tables.append({"headers": rows[0], "rows": rows[:30]})
                result.segments.append(
                    ExtractedSegment(
                        text="\n".join(" | ".join(r) for r in rows),
                        page_number=1,
                        section_heading=current_heading,
                        is_table=True,
                    )
                )
        else:
            if elem.find_parent("table") is not None:
                continue
            t = elem.get_text(" ", strip=True)
            if t:
                buffer.append(t)
                if sum(len(x) for x in buffer) > 2000:
                    flush()
    flush()
    if not result.segments:
        fallback = body.get_text("\n", strip=True)
        if fallback:
            result.segments.append(
                ExtractedSegment(text=fallback, page_number=1, section_heading=current_heading)
            )
    return result


def _extract_image(raw_bytes: bytes) -> ExtractedDocument:
    text, ok, img_meta = ocr_image_bytes(raw_bytes)
    result = ExtractedDocument(page_count=1, ocr_used=ok, extra_meta=img_meta)
    if not text:
        text = (
            "[Image uploaded: no readable text extracted"
            + (". Install Tesseract OCR to enable image OCR.]" if not ok else ".]")
        )
        if not ok:
            result.extra_meta["ocr_warning"] = "Tesseract OCR not installed on host."
    result.segments.append(
        ExtractedSegment(text=text, page_number=1, section_heading="Image OCR Content")
    )
    return result
