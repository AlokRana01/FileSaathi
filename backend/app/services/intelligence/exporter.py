from __future__ import annotations

import csv
import io
import os
import uuid
from typing import Any

from docx import Document as DocxDocument
from fpdf import FPDF
from openpyxl import Workbook
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import ensure_within_directory, sanitize_filename
from app.db.models import ExportHistory
from app.schemas.intelligence import ExportRequest


def _ascii_safe(text: str) -> str:
    return text.encode("latin-1", errors="replace").decode("latin-1")


_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _safe_cell(val: Any) -> Any:
    """Neutralize spreadsheet formula injection on string cells."""
    if isinstance(val, str):
        stripped = val.lstrip(" ")
        if stripped.startswith(_FORMULA_PREFIXES):
            return "'" + val
    return val


def generate_export_file(db: Session, req: ExportRequest, *, user_id: str) -> ExportHistory:
    fmt = req.format.lower().strip()
    if fmt not in {"pdf", "docx", "md", "txt", "csv", "xlsx"}:
        raise ValueError(f"Unsupported export format: {fmt}")

    safe_title = sanitize_filename(req.title).replace(" ", "_") or "filesaathi_export"
    file_id = str(uuid.uuid4())[:8]
    out_path = ensure_within_directory(settings.exports_dir, settings.exports_dir / f"{safe_title}_{file_id}.{fmt}")
    tmp_path = ensure_within_directory(settings.exports_dir, out_path.with_suffix(out_path.suffix + ".tmp"))

    citations_block = ""
    if req.citations:
        cit_lines = [
            f"- {c.citation_tag} {c.citation_label}: \"{c.quoted_passage}\""
            for c in req.citations
        ]
        citations_block = "\n\nSources & Verified Citations:\n" + "\n".join(cit_lines)

    full_body = (req.content or "").strip() + citations_block

    try:
        if fmt == "md":
            tmp_path.write_text(f"# {req.title}\n\n{full_body}\n", encoding="utf-8")

        elif fmt == "txt":
            tmp_path.write_text(f"{req.title}\n{'=' * len(req.title)}\n\n{full_body}\n", encoding="utf-8")

        elif fmt == "docx":
            doc = DocxDocument()
            doc.add_heading(req.title, level=1)
            for para in (req.content or "").split("\n\n"):
                if para.strip():
                    doc.add_paragraph(para.strip())
            if req.citations:
                doc.add_heading("Verified Citations", level=2)
                for c in req.citations:
                    doc.add_paragraph(f"{c.citation_tag} {c.citation_label} — \"{c.quoted_passage}\"")
            doc.save(str(tmp_path))

        elif fmt == "pdf":
            pdf = FPDF()
            pdf.set_auto_page_break(auto=True, margin=15)
            pdf.add_page()
            pdf.set_font("Helvetica", "B", 15)
            pdf.set_x(pdf.l_margin)
            pdf.multi_cell(pdf.epw, 8, _ascii_safe(req.title))
            pdf.ln(3)
            pdf.set_font("Helvetica", size=10)
            for line in full_body.splitlines():
                clean = _ascii_safe(line)
                pdf.set_x(pdf.l_margin)
                pdf.multi_cell(pdf.epw, 5.5, clean if clean.strip() else " ", wrapmode="CHAR")
            pdf.output(str(tmp_path))

        elif fmt == "csv":
            buf = io.StringIO()
            writer = csv.writer(buf)
            if req.tables:
                first = req.tables[0]
                headers = first.get("headers") or []
                if headers:
                    writer.writerow([_safe_cell(str(h)) for h in headers])
                for row in first.get("rows", []):
                    writer.writerow([_safe_cell(c) for c in row])
            else:
                writer.writerow(["Section", "Content"])
                writer.writerow([_safe_cell(req.title), _safe_cell(req.content)])
                for c in req.citations:
                    writer.writerow(
                        [_safe_cell(f"Citation {c.citation_tag}"), _safe_cell(f"{c.citation_label} | {c.quoted_passage}")]
                    )
            tmp_path.write_text(buf.getvalue(), encoding="utf-8")

        elif fmt == "xlsx":
            wb = Workbook()
            ws = wb.active
            ws.title = "Report"
            ws.append(["Title", _safe_cell(req.title)])
            ws.append(["Export Type", _safe_cell(req.export_type)])
            ws.append([])
            for line in (req.content or "").splitlines():
                if line.strip():
                    ws.append([_safe_cell(line.strip())])
            if req.tables:
                for idx, tbl in enumerate(req.tables[:5], start=1):
                    tws = wb.create_sheet(title=f"Table_{idx}")
                    for row in tbl.get("rows", []):
                        tws.append([_safe_cell(c) for c in row])
            if req.citations:
                cws = wb.create_sheet(title="Citations")
                cws.append(["Tag", "Label", "Filename", "Page", "Slide", "Sheet", "Section", "Quoted Passage", "Confidence"])
                for c in req.citations:
                    cws.append(
                        [
                            _safe_cell(c.citation_tag),
                            _safe_cell(c.citation_label),
                            _safe_cell(c.filename),
                            c.page_number or "",
                            c.slide_number or "",
                            _safe_cell(c.sheet_name or ""),
                            _safe_cell(c.section_heading or ""),
                            _safe_cell(c.quoted_passage),
                            c.confidence,
                        ]
                    )
            wb.save(str(tmp_path))

        os.replace(tmp_path, out_path)
        record = ExportHistory(
            user_id=user_id,
            title=req.title,
            export_type=req.export_type,
            format=fmt,
            file_path=str(out_path),
            file_size=out_path.stat().st_size,
            source_ids=req.source_ids,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return record
    except Exception:
        db.rollback()
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        if out_path.exists():
            out_path.unlink(missing_ok=True)
        raise
