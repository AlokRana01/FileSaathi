import React, { useMemo, useState } from "react";
import {
  FileCode,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  Presentation,
  Search,
} from "lucide-react";
import type { DocumentChunk, DocumentItem } from "@/lib/types";
import { resolveApiUrl } from "@/lib/api";
import { formatBytes } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";

interface DocumentBrowserPreviewProps {
  document: DocumentItem;
  chunks: DocumentChunk[];
  previewUrl: string;
  searchTerm: string;
  activePage: number;
  zoom: number;
  targetChunkId?: string | null;
  highlightText?: string | null;
  viewMode?: "browser" | "sections";
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const q = query.trim().slice(0, 120);
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-insight/30 px-0.5 text-text-primary">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export const DocumentBrowserPreview: React.FC<DocumentBrowserPreviewProps> = ({
  document: doc,
  chunks,
  previewUrl,
  searchTerm,
  activePage,
  zoom,
  targetChunkId,
  highlightText,
  viewMode = "browser",
}) => {
  const tables = doc.metadata_record?.extracted_tables ?? [];
  const sheets = doc.metadata_record?.sheets ?? [];
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  const ext = doc.file_type.toLowerCase();
  const isPdf = ext === "pdf";
  const isImage = ["png", "jpg", "jpeg", "tiff", "webp"].includes(ext);
  const isSpreadsheet = ["csv", "xlsx", "xls"].includes(ext);
  const isPresentation = ["pptx", "ppt"].includes(ext);
  const isStructuredCode = ["json", "xml"].includes(ext);

  const highlightQuery = searchTerm.trim() || highlightText?.slice(0, 60) || "";

  const filteredChunks = useMemo(() => {
    if (!searchTerm.trim()) return chunks;
    const q = searchTerm.toLowerCase();
    return chunks.filter((c) => c.text.toLowerCase().includes(q));
  }, [chunks, searchTerm]);

  // Group chunks by slide for PPTX/PPT view
  const slides = useMemo(() => {
    if (!isPresentation) return [];
    const map = new Map<number, DocumentChunk[]>();
    for (const c of filteredChunks) {
      const s = c.slide_number ?? c.page_number ?? 1;
      const arr = map.get(s) ?? [];
      arr.push(c);
      map.set(s, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [filteredChunks, isPresentation]);

  // Group chunks by page/section for DOC/DOCX/MD/TXT/HTML/RTF/ODT/EPUB paper view
  const paperPages = useMemo(() => {
    const map = new Map<number, DocumentChunk[]>();
    for (const c of filteredChunks) {
      const p = c.page_number ?? 1;
      const arr = map.get(p) ?? [];
      arr.push(c);
      map.set(p, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [filteredChunks]);

  if (viewMode === "sections") {
    return (
      <div className="space-y-3" style={{ fontSize: `${zoom}%` }}>
        <div className="flex items-center justify-between text-xs text-text-muted">
          <span>
            Showing {filteredChunks.length} of {chunks.length} readable sections
          </span>
          <Badge tone="neutral">{ext.toUpperCase()}</Badge>
        </div>
        {filteredChunks.length === 0 ? (
          <div className="rounded-xl border border-subtle bg-surface p-8 text-center text-sm text-text-muted">
            No sections match &ldquo;{searchTerm}&rdquo;.
          </div>
        ) : (
          filteredChunks.map((chunk) => {
            const isTarget = chunk.id === targetChunkId;
            return (
              <div
                key={chunk.id}
                id={`chunk-${chunk.id}`}
                className={`rounded-lg border p-4 transition-colors ${
                  isTarget ? "border-brand/70 bg-brand/10" : "border-subtle bg-surface"
                }`}
              >
                <div className="fs-caption mb-2 flex flex-wrap items-center gap-2 text-text-muted">
                  <Badge tone={isTarget ? "accent" : "neutral"}>Section {chunk.chunk_index + 1}</Badge>
                  {chunk.page_number && <span>Page {chunk.page_number}</span>}
                  {chunk.slide_number && <span>Slide {chunk.slide_number}</span>}
                  {chunk.sheet_name && <span>Sheet: {chunk.sheet_name}</span>}
                  {chunk.row_range && <span>{chunk.row_range}</span>}
                  {chunk.section_heading && <span className="text-brand-bright">{chunk.section_heading}</span>}
                </div>
                <pre className="fs-prose whitespace-pre-wrap font-sans text-text-primary">
                  {highlightMatch(chunk.text, highlightQuery)}
                </pre>
              </div>
            );
          })
        )}
      </div>
    );
  }

  // 1. Native Browser PDF Preview
  if (isPdf) {
    return (
      <div className="flex h-full min-h-[540px] flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-subtle bg-surface px-3 py-2 text-xs text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-brand-bright" aria-hidden="true" />
            In-Browser PDF Reader · Page {activePage} of {doc.page_count}
          </span>
          <span>Use toolbar or &ldquo;Readable Text&rdquo; tab above to search text</span>
        </div>
        <iframe
          key={`${doc.id}-${activePage}-${zoom}`}
          title={doc.filename}
          src={`${resolveApiUrl(previewUrl)}#page=${activePage}&zoom=${zoom}`}
          className="min-h-[560px] w-full flex-1 rounded-xl border border-subtle bg-white"
        />
      </div>
    );
  }

  // 2. Native Image Viewer
  if (isImage) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between rounded-lg border border-subtle bg-surface px-3 py-2 text-xs text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5 text-brand-bright" aria-hidden="true" />
            Image Preview · {formatBytes(doc.file_size)}
          </span>
          <span className="tabular-nums">Zoom: {zoom}%</span>
        </div>
        <div className="flex min-h-[420px] items-center justify-center overflow-auto rounded-xl border border-subtle bg-canvas p-4">
          <img
            src={resolveApiUrl(previewUrl)}
            alt={doc.filename}
            style={{ width: `${Math.min(160, Math.max(40, zoom))}%`, maxWidth: zoom <= 100 ? "100%" : "none" }}
            className="rounded-lg shadow-card"
          />
        </div>
        {chunks.length > 0 && (
          <div className="rounded-xl border border-subtle bg-surface p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
              Readable Text Detected in Image
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-text-primary">
              {highlightMatch(chunks.map((c) => c.text).join("\n\n"), highlightQuery)}
            </p>
          </div>
        )}
      </div>
    );
  }

  // 3. Browser Spreadsheet Grid View (CSV / XLSX / XLS)
  if (isSpreadsheet && tables.length > 0) {
    const activeTable = tables[Math.min(activeSheetIdx, tables.length - 1)];
    const rows = activeTable?.rows ?? [];
    const headers = activeTable?.headers ?? (rows[0] || []);
    const bodyRows = rows.length > 1 ? rows.slice(1) : rows;
    const filteredRows = searchTerm.trim()
      ? bodyRows.filter((r) => r.some((cell) => String(cell).toLowerCase().includes(searchTerm.toLowerCase())))
      : bodyRows;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <FileSpreadsheet className="h-4 w-4 text-success" aria-hidden="true" />
            {(sheets.length > 0 ? sheets : tables.map((_, i) => `Sheet ${i + 1}`)).map((sheet, idx) => (
              <button
                key={`${sheet}-${idx}`}
                type="button"
                onClick={() => setActiveSheetIdx(idx)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright ${
                  idx === activeSheetIdx
                    ? "border-brand/60 bg-brand/15 text-text-primary"
                    : "border-subtle bg-surface text-text-muted hover:text-text-primary"
                }`}
              >
                {sheet}
              </button>
            ))}
          </div>
          <span className="text-xs text-text-muted tabular-nums">
            Showing {filteredRows.length} row(s) preview
          </span>
        </div>

        <div className="max-h-[620px] overflow-auto rounded-xl border border-subtle bg-surface" style={{ fontSize: `${zoom}%` }}>
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead className="sticky top-0 z-10 bg-surface-elevated text-text-primary">
              <tr>
                <th className="w-12 border-b border-r border-subtle px-3 py-2.5 text-xs text-text-muted">#</th>
                {headers.map((h, i) => (
                  <th key={i} className="whitespace-nowrap border-b border-r border-subtle px-3 py-2.5 font-semibold">
                    {highlightMatch(String(h || `Column ${i + 1}`), highlightQuery)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {filteredRows.map((row, rIdx) => (
                <tr key={rIdx} className="transition-colors hover:bg-surface-elevated/50">
                  <td className="border-r border-subtle/70 px-3 py-2 text-xs text-text-muted tabular-nums">{rIdx + 1}</td>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="whitespace-nowrap border-r border-subtle/70 px-3 py-2 text-text-primary">
                      {highlightMatch(String(row[cIdx] ?? ""), highlightQuery)}
                    </td>
                  ))}
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={headers.length + 1} className="p-6 text-center text-sm text-text-muted">
                    No matching rows found for &ldquo;{searchTerm}&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 4. Browser Presentation Slide-Deck View (PPTX / PPT)
  if (isPresentation) {
    return (
      <div className="space-y-4" style={{ fontSize: `${zoom}%` }}>
        <div className="flex items-center justify-between text-xs text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Presentation className="h-4 w-4 text-brand-bright" aria-hidden="true" />
            Slide Deck Preview · {slides.length} slide(s)
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4">
          {slides.map(([slideNum, slideChunks]) => {
            const title = slideChunks[0]?.section_heading || `Slide ${slideNum}`;
            return (
              <div
                key={slideNum}
                className="space-y-3 rounded-xl border border-strong/70 bg-surface p-6 shadow-card"
              >
                <div className="flex items-center justify-between border-b border-subtle pb-2">
                  <h3 className="fs-h3 text-text-primary">
                    {highlightMatch(title, highlightQuery)}
                  </h3>
                  <Badge tone="accent">Slide {slideNum}</Badge>
                </div>
                {slideChunks.map((ch) => (
                  <pre
                    key={ch.id}
                    id={`chunk-${ch.id}`}
                    className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-text-primary/90"
                  >
                    {highlightMatch(ch.text, highlightQuery)}
                  </pre>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 5. Structured Code / Data Preview (JSON / XML)
  if (isStructuredCode) {
    return (
      <div className="space-y-3" style={{ fontSize: `${zoom}%` }}>
        <div className="flex items-center justify-between text-xs text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <FileCode className="h-4 w-4 text-brand-bright" aria-hidden="true" />
            Formatted {ext.toUpperCase()} View
          </span>
        </div>
        <div className="max-h-[640px] overflow-auto rounded-xl border border-subtle bg-canvas p-5">
          {filteredChunks.map((ch) => (
            <div key={ch.id} id={`chunk-${ch.id}`} className="mb-4 last:mb-0">
              {ch.section_heading && (
                <div className="mb-1 text-xs font-semibold text-brand-bright">{ch.section_heading}</div>
              )}
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-success-text sm:text-sm">
                {highlightMatch(ch.text, highlightQuery)}
              </pre>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 6. Paper / Document Reading View (DOCX, DOC, MD, TXT, RTF, ODT, EPUB, HTML)
  return (
    <div className="space-y-5" style={{ fontSize: `${zoom}%` }}>
      {paperPages.length === 0 ? (
        <div className="rounded-xl border border-subtle bg-surface p-8 text-center text-sm text-text-muted">
          <Search className="mx-auto mb-2 h-5 w-5 opacity-60" aria-hidden="true" />
          No matching text found for &ldquo;{searchTerm}&rdquo;.
        </div>
      ) : (
        paperPages.map(([pageNum, pageChunks]) => (
          <article
            key={pageNum}
            className="mx-auto max-w-4xl space-y-5 rounded-xl border border-strong/70 bg-surface p-6 shadow-card sm:p-8"
          >
            <div className="flex items-center justify-between gap-3 border-b border-subtle pb-3 text-xs text-text-muted">
              <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-text-primary">
                <Layers className="h-3.5 w-3.5 shrink-0 text-brand-bright" aria-hidden="true" />
                <span className="truncate">{doc.filename}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap tabular-nums">
                Page {pageNum} of {Math.max(doc.page_count, paperPages.length)}
              </span>
            </div>

            <div className="space-y-4">
              {pageChunks.map((ch, idx) => {
                const prevHeading = idx > 0 ? pageChunks[idx - 1].section_heading : null;
                const showHeading = ch.section_heading && ch.section_heading !== prevHeading;
                const isTarget = ch.id === targetChunkId;
                return (
                  <section
                    key={ch.id}
                    id={`chunk-${ch.id}`}
                    className={
                      isTarget
                        ? "rounded-lg border border-brand/60 bg-brand/10 p-3"
                        : ""
                    }
                  >
                    {showHeading && (
                      <h2 className="fs-h3 mb-2 text-brand-bright">
                        {highlightMatch(ch.section_heading!, highlightQuery)}
                      </h2>
                    )}
                    <div className="fs-prose whitespace-pre-wrap text-text-primary/95">
                      {highlightMatch(ch.text, highlightQuery)}
                    </div>
                  </section>
                );
              })}
            </div>
          </article>
        ))
      )}

      {tables.length > 0 && (
        <div className="mx-auto max-w-4xl space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Tables Found in Document ({tables.length})
          </div>
          {tables.slice(0, 5).map((tbl, tIdx) => (
            <div key={tIdx} className="overflow-x-auto rounded-xl border border-subtle bg-surface">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-elevated text-text-primary">
                  <tr>
                    {(tbl.headers || tbl.rows?.[0] || []).map((h, i) => (
                      <th key={i} className="border-b border-subtle px-3 py-2 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70">
                  {(tbl.rows || []).slice(1).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-text-secondary">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
