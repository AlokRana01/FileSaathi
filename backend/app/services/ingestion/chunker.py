from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import List, Optional

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.services.ingestion.extractors import ExtractedDocument, ExtractedSegment


@dataclass
class TextChunk:
    chunk_index: int
    text: str
    page_number: Optional[int] = None
    slide_number: Optional[int] = None
    sheet_name: Optional[str] = None
    row_range: Optional[str] = None
    section_heading: Optional[str] = None
    char_start: int = 0
    char_end: int = 0
    token_count: int = 0


CHUNKING_STRATEGIES = {
    "fixed_size",
    "recursive",
    "structure_aware",
    "heading_based",
    "semantic",
}


def _estimate_tokens(text: str) -> int:
    return max(1, len(text.split()))


def _split_fixed(text: str, chunk_size: int, chunk_overlap: int) -> List[tuple[str, int, int]]:
    step = max(50, chunk_size - chunk_overlap)
    pieces: List[tuple[str, int, int]] = []
    start = 0
    n = len(text)
    while start < n:
        end = min(n, start + chunk_size)
        sub = text[start:end].strip()
        if sub:
            pieces.append((sub, start, end))
        if end >= n:
            break
        start += step
    return pieces


def _split_recursive(text: str, chunk_size: int, chunk_overlap: int) -> List[tuple[str, int, int]]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=min(chunk_overlap, max(0, chunk_size // 3)),
        separators=["\n\n", "\n", ". ", "; ", ", ", " ", ""],
    )
    parts = splitter.split_text(text)
    out: List[tuple[str, int, int]] = []
    cursor = 0
    for part in parts:
        cleaned = part.strip()
        if not cleaned:
            continue
        idx = text.find(cleaned[:40], max(0, cursor - chunk_overlap))
        pos = idx if idx >= 0 else cursor
        out.append((cleaned, pos, pos + len(cleaned)))
        cursor = pos + len(cleaned)
    return out


def _sentence_split(text: str) -> List[str]:
    sentences = re.split(r"(?<=[.!?])\s+|\n+", text)
    return [s.strip() for s in sentences if s.strip()]


def _cosine_lexical(a: str, b: str) -> float:
    ta = set(re.findall(r"[a-z0-9]+", a.lower()))
    tb = set(re.findall(r"[a-z0-9]+", b.lower()))
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / math.sqrt(len(ta) * len(tb))


def _split_semantic(text: str, chunk_size: int) -> List[tuple[str, int, int]]:
    sentences = _sentence_split(text)
    if len(sentences) <= 1:
        return _split_recursive(text, chunk_size, min(80, chunk_size // 5))

    groups: List[str] = []
    current: List[str] = [sentences[0]]
    current_len = len(sentences[0])

    for i in range(1, len(sentences)):
        sent = sentences[i]
        sim = _cosine_lexical(sentences[i - 1], sent)
        if current_len + len(sent) + 1 > chunk_size or (sim < 0.06 and current_len > chunk_size * 0.45):
            groups.append(" ".join(current))
            current = [sent]
            current_len = len(sent)
        else:
            current.append(sent)
            current_len += len(sent) + 1
    if current:
        groups.append(" ".join(current))

    out: List[tuple[str, int, int]] = []
    cursor = 0
    for g in groups:
        if len(g) > chunk_size * 1.4:
            for sub, s_off, e_off in _split_recursive(g, chunk_size, min(100, chunk_size // 5)):
                out.append((sub, cursor + s_off, cursor + e_off))
            cursor += len(g)
        else:
            out.append((g, cursor, cursor + len(g)))
            cursor += len(g) + 1
    return out


def chunk_extracted_document(
    doc: ExtractedDocument,
    strategy: str = "structure_aware",
    chunk_size: int = 700,
    chunk_overlap: int = 120,
) -> List[TextChunk]:
    if strategy not in CHUNKING_STRATEGIES:
        strategy = "structure_aware"

    segments = doc.segments
    if strategy == "heading_based":
        segments = _merge_by_heading(segments, max_chars=int(chunk_size * 1.5))

    chunks: List[TextChunk] = []
    idx = 0

    for seg in segments:
        if strategy == "fixed_size":
            pieces = _split_fixed(seg.text, chunk_size, chunk_overlap)
        elif strategy == "semantic":
            pieces = _split_semantic(seg.text, chunk_size)
        elif strategy == "structure_aware" and seg.is_table and len(seg.text) <= int(chunk_size * 1.8):
            pieces = [(seg.text, 0, len(seg.text))]
        else:
            pieces = _split_recursive(seg.text, chunk_size, chunk_overlap)

        for piece_text, rel_start, rel_end in pieces:
            chunks.append(
                TextChunk(
                    chunk_index=idx,
                    text=piece_text,
                    page_number=seg.page_number,
                    slide_number=seg.slide_number,
                    sheet_name=seg.sheet_name,
                    row_range=seg.row_range,
                    section_heading=seg.section_heading,
                    char_start=seg.char_start + rel_start,
                    char_end=seg.char_start + rel_end,
                    token_count=_estimate_tokens(piece_text),
                )
            )
            idx += 1

    return chunks


def _merge_by_heading(segments: List[ExtractedSegment], max_chars: int) -> List[ExtractedSegment]:
    merged: List[ExtractedSegment] = []
    for seg in segments:
        if (
            merged
            and not seg.is_table
            and not merged[-1].is_table
            and merged[-1].section_heading == seg.section_heading
            and merged[-1].sheet_name == seg.sheet_name
            and len(merged[-1].text) + len(seg.text) + 2 <= max_chars
        ):
            merged[-1] = ExtractedSegment(
                text=merged[-1].text + "\n\n" + seg.text,
                page_number=merged[-1].page_number,
                slide_number=merged[-1].slide_number,
                sheet_name=merged[-1].sheet_name,
                row_range=merged[-1].row_range,
                section_heading=merged[-1].section_heading,
                char_start=merged[-1].char_start,
                char_end=seg.char_end,
                is_table=False,
            )
        else:
            merged.append(seg)
    return merged
