import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Maximize2,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api, resolveApiUrl } from "@/lib/api";
import { formatBytes } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Input } from "@/components/ui/primitives";

function highlightSnippet(text: string, query: string): React.ReactNode {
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

export const DocumentViewerModal: React.FC = () => {
  const navigate = useNavigate();
  const viewerTarget = useAppStore((s) => s.viewerTarget);
  const closeViewer = useAppStore((s) => s.closeViewer);

  const [searchTerm, setSearchTerm] = useState("");
  const [activePage, setActivePage] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(100);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["document-content", viewerTarget?.documentId],
    queryFn: () => api.getDocumentContent(viewerTarget!.documentId),
    enabled: Boolean(viewerTarget?.documentId),
  });

  useEffect(() => {
    if (!viewerTarget) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const dialogEl = dialogRef.current;
    dialogEl?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeViewer();
        return;
      }
      if (e.key === "Tab" && dialogEl) {
        const focusables = Array.from(
          dialogEl.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus?.();
    };
  }, [viewerTarget, closeViewer]);

  useEffect(() => {
    if (viewerTarget?.pageNumber) setActivePage(viewerTarget.pageNumber);
    else if (viewerTarget?.slideNumber) setActivePage(viewerTarget.slideNumber);
    else setActivePage(1);
    setSearchTerm("");
  }, [viewerTarget]);

  useEffect(() => {
    if (viewerTarget?.chunkId) {
      const el = document.getElementById(`chunk-${viewerTarget.chunkId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [data, viewerTarget?.chunkId]);

  const chunks = data?.chunks ?? [];
  const doc = data?.document;

  const filteredChunks = useMemo(() => {
    if (!searchTerm.trim()) return chunks;
    const q = searchTerm.toLowerCase();
    return chunks.filter((c) => c.text.toLowerCase().includes(q));
  }, [chunks, searchTerm]);

  if (!viewerTarget) return null;

  const isPdf = doc?.file_type === "pdf";
  const isImage = ["png", "jpg", "jpeg", "tiff", "webp"].includes(doc?.file_type ?? "");
  const highlightQuery = searchTerm.trim() || viewerTarget.highlightText?.slice(0, 60) || "";

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 p-4 backdrop-blur-sm focus:outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="viewer-modal-title"
    >
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-strong bg-canvas shadow-elevated">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-subtle bg-surface px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <FileText className="h-5 w-5 shrink-0 text-brand-bright" aria-hidden="true" />
            <div className="min-w-0">
              <div id="viewer-modal-title" className="fs-h3 truncate text-text-primary">
                {doc?.filename ?? "Loading document..."}
              </div>
              {viewerTarget.citationLabel && (
                <div className="fs-caption truncate text-insight">
                  Navigated via citation: {viewerTarget.citationLabel}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-text-muted" aria-hidden="true" />
              <Input
                aria-label="Search inside document"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search in document..."
                className="h-8 pl-8 text-xs"
              />
            </div>

            {doc && doc.page_count > 1 && (
              <div className="flex items-center gap-1 rounded-lg border border-strong bg-canvas px-2 py-1 text-xs">
                <button
                  type="button"
                  aria-label="Previous page"
                  onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                  className="rounded p-0.5 text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="px-1 text-text-primary tabular-nums">
                  {activePage} / {doc.page_count}
                </span>
                <button
                  type="button"
                  aria-label="Next page"
                  onClick={() => setActivePage((p) => Math.min(doc.page_count, p + 1))}
                  className="rounded p-0.5 text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 rounded-lg border border-strong bg-canvas px-2 py-1 text-xs">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(70, z - 10))}
                className="rounded p-0.5 text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="px-1 text-text-primary tabular-nums">{zoom}%</span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(160, z + 10))}
                className="rounded p-0.5 text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {doc && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const docId = doc.id;
                  closeViewer();
                  navigate(`/viewer/${docId}`);
                }}
                title="Open in full-page Document Viewer"
                className="gap-1.5 text-xs"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Full Viewer</span>
              </Button>
            )}

            <Button size="sm" variant="ghost" onClick={closeViewer} aria-label="Close document viewer" title="Close (Esc)">
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Body */}
        {isLoading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-text-muted">
            Opening document viewer...
          </div>
        ) : error ? (
          <div className="flex flex-1 items-center justify-center text-sm text-danger-text">
            {error instanceof Error ? error.message : "Could not open this document."}
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
            {/* Left: Native Preview (PDF / Image) or Metadata */}
            <div className="flex flex-col overflow-y-auto border-b border-subtle bg-surface/50 p-4 lg:col-span-5 lg:border-b-0 lg:border-r">
              {isPdf && data?.preview_url ? (
                <iframe
                  title={doc?.filename}
                  src={`${resolveApiUrl(data.preview_url)}#page=${activePage}`}
                  className="h-full min-h-[420px] w-full rounded-lg border border-subtle bg-white"
                />
              ) : isImage && data?.preview_url ? (
                <div className="flex flex-1 items-center justify-center overflow-auto rounded-lg border border-subtle bg-canvas p-3">
                  <img
                    src={resolveApiUrl(data.preview_url)}
                    alt={doc?.filename}
                    style={{ width: `${zoom}%` }}
                    className="max-w-none rounded"
                  />
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="rounded-lg border border-subtle bg-surface p-4">
                    <h4 className="mb-2 font-semibold text-text-primary">Document Information</h4>
                    <div className="grid grid-cols-2 gap-y-2 text-text-muted">
                      <span>Format</span>
                      <span className="text-text-primary">{doc?.file_type.toUpperCase()}</span>
                      <span>File Size</span>
                      <span className="text-text-primary tabular-nums">{formatBytes(doc?.file_size ?? 0)}</span>
                      <span>Pages / Sheets</span>
                      <span className="text-text-primary tabular-nums">{doc?.page_count}</span>
                      <span>Words</span>
                      <span className="text-text-primary tabular-nums">{doc?.word_count.toLocaleString()}</span>
                      <span>Readable Sections</span>
                      <span className="text-text-primary tabular-nums">{doc?.chunk_count}</span>
                      <span>Scanned Text (OCR)</span>
                      <span className="text-text-primary">{doc?.metadata_record?.ocr_used ? "Yes" : "No"}</span>
                    </div>
                  </div>

                  {doc?.metadata_record?.topics && doc.metadata_record.topics.length > 0 && (
                    <div className="rounded-lg border border-subtle bg-surface p-4">
                      <h4 className="mb-2 font-semibold text-text-primary">Detected Topics &amp; Headings</h4>
                      <div className="flex flex-wrap gap-1.5">
                        {doc.metadata_record.topics.map((t) => (
                          <Badge key={t} tone="accent">{t}</Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {viewerTarget.highlightText && (
                    <div className="rounded-lg border border-insight/35 bg-insight/10 p-4">
                      <h4 className="mb-1.5 font-semibold text-insight">Matched Source Quote</h4>
                      <p className="leading-relaxed text-text-primary">{viewerTarget.highlightText}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Extracted Sections & Highlighted Source Text */}
            <div className="overflow-y-auto p-4 sm:p-6 lg:col-span-7" style={{ fontSize: `${zoom}%` }}>
              <div className="mb-4 flex items-center justify-between text-xs text-text-muted">
                <span>
                  Showing {filteredChunks.length} of {chunks.length} readable sections
                </span>
              </div>

              {Boolean(doc?.metadata_record?.extra_meta?.ocr_warning) && (
                <div
                  role="alert"
                  className="mb-3 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning-text"
                >
                  {String(doc?.metadata_record?.extra_meta?.ocr_warning)} Scanned text could not be extracted automatically.
                </div>
              )}

              <div className="space-y-4">
                {filteredChunks.map((chunk) => {
                  const isTarget = chunk.id === viewerTarget.chunkId;
                  return (
                    <div
                      key={chunk.id}
                      id={`chunk-${chunk.id}`}
                      className={`rounded-lg border p-4 transition-colors ${
                        isTarget
                          ? "border-brand/70 bg-brand/10"
                          : "border-subtle bg-surface"
                      }`}
                    >
                      <div className="fs-caption mb-2 flex flex-wrap items-center gap-2 text-text-muted">
                        <Badge tone={isTarget ? "accent" : "neutral"}>Section {chunk.chunk_index + 1}</Badge>
                        {chunk.page_number && <span>Page {chunk.page_number}</span>}
                        {chunk.slide_number && <span>Slide {chunk.slide_number}</span>}
                        {chunk.sheet_name && <span>Sheet: {chunk.sheet_name}</span>}
                        {chunk.row_range && <span>{chunk.row_range}</span>}
                        {chunk.section_heading && (
                          <span className="text-brand-bright">Section: {chunk.section_heading}</span>
                        )}
                      </div>
                      <pre className="fs-prose whitespace-pre-wrap font-sans text-text-primary">
                        {highlightSnippet(chunk.text, highlightQuery)}
                      </pre>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
