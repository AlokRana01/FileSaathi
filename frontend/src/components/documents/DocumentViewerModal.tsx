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
      <mark className="rounded bg-[#6366F1]/40 px-0.5 text-[#F8FAFC]">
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm focus:outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="viewer-modal-title"
    >
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-700/80 bg-[#0B0D12] shadow-2xl">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#141821] px-5 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="h-5 w-5 text-[#6366F1] shrink-0" />
            <div className="min-w-0">
              <div id="viewer-modal-title" className="truncate text-sm font-semibold text-[#F8FAFC]">
                {doc?.filename ?? "Loading document..."}
              </div>
              {viewerTarget.citationLabel && (
                <div className="truncate text-xs text-indigo-300">
                  Navigated via citation: {viewerTarget.citationLabel}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-52">
              <Search className="absolute left-2.5 top-2 h-4 w-4 text-[#94A3B8]" />
              <Input
                aria-label="Search inside document"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search in document..."
                className="pl-8 h-8 text-xs"
              />
            </div>

            {doc && doc.page_count > 1 && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0D12] px-2 py-1 text-xs">
                <button
                  type="button"
                  aria-label="Previous page"
                  onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                  className="p-0.5 text-[#94A3B8] hover:text-white"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-1 text-[#F8FAFC]">
                  {activePage} / {doc.page_count}
                </span>
                <button
                  type="button"
                  aria-label="Next page"
                  onClick={() => setActivePage((p) => Math.min(doc.page_count, p + 1))}
                  className="p-0.5 text-[#94A3B8] hover:text-white"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0D12] px-2 py-1 text-xs">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(70, z - 10))}
                className="text-[#94A3B8] hover:text-white"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="px-1">{zoom}%</span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(160, z + 10))}
                className="text-[#94A3B8] hover:text-white"
              >
                <ZoomIn className="h-3.5 w-3.5" />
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
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Full Viewer</span>
              </Button>
            )}

            <Button size="sm" variant="ghost" onClick={closeViewer} aria-label="Close document viewer" title="Close (Esc)">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body */}
        {isLoading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-[#94A3B8]">
            Opening document viewer...
          </div>
        ) : error ? (
          <div className="flex flex-1 items-center justify-center text-sm text-red-400">
            {error instanceof Error ? error.message : "Could not open this document."}
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
            {/* Left: Native Preview (PDF / Image) or Metadata */}
            <div className="flex flex-col overflow-y-auto border-b border-slate-800 bg-[#141821]/50 p-4 lg:col-span-5 lg:border-b-0 lg:border-r">
              {isPdf && data?.preview_url ? (
                <iframe
                  title={doc?.filename}
                  src={`${resolveApiUrl(data.preview_url)}#page=${activePage}`}
                  className="h-full min-h-[420px] w-full rounded-lg border border-slate-800 bg-white"
                />
              ) : isImage && data?.preview_url ? (
                <div className="flex flex-1 items-center justify-center overflow-auto rounded-lg border border-slate-800 bg-[#0B0D12] p-3">
                  <img
                    src={resolveApiUrl(data.preview_url)}
                    alt={doc?.filename}
                    style={{ width: `${zoom}%` }}
                    className="max-w-none rounded"
                  />
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-[#141821] p-4">
                    <h4 className="mb-2 font-semibold text-[#F8FAFC]">Document Information</h4>
                    <div className="grid grid-cols-2 gap-y-2 text-[#94A3B8]">
                      <span>Format</span>
                      <span className="text-[#F8FAFC]">{doc?.file_type.toUpperCase()}</span>
                      <span>File Size</span>
                      <span className="text-[#F8FAFC]">{formatBytes(doc?.file_size ?? 0)}</span>
                      <span>Pages / Sheets</span>
                      <span className="text-[#F8FAFC]">{doc?.page_count}</span>
                      <span>Words</span>
                      <span className="text-[#F8FAFC]">{doc?.word_count.toLocaleString()}</span>
                      <span>Readable Sections</span>
                      <span className="text-[#F8FAFC]">{doc?.chunk_count}</span>
                      <span>Scanned Text (OCR)</span>
                      <span className="text-[#F8FAFC]">{doc?.metadata_record?.ocr_used ? "Yes" : "No"}</span>
                    </div>
                  </div>

                  {doc?.metadata_record?.topics && doc.metadata_record.topics.length > 0 && (
                    <div className="rounded-lg border border-slate-800 bg-[#141821] p-4">
                      <h4 className="mb-2 font-semibold text-[#F8FAFC]">Detected Topics & Headings</h4>
                      <div className="flex flex-wrap gap-1.5">
                        {doc.metadata_record.topics.map((t) => (
                          <Badge key={t} tone="accent">{t}</Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {viewerTarget.highlightText && (
                    <div className="rounded-lg border border-[#6366F1]/40 bg-[#6366F1]/10 p-4">
                      <h4 className="mb-1.5 font-semibold text-indigo-300">Matched Source Quote</h4>
                      <p className="leading-relaxed text-[#F8FAFC]">{viewerTarget.highlightText}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Extracted Sections & Highlighted Source Text */}
            <div className="overflow-y-auto p-5 lg:col-span-7" style={{ fontSize: `${zoom}%` }}>
              <div className="mb-3 flex items-center justify-between text-xs text-[#94A3B8]">
                <span>
                  Showing {filteredChunks.length} of {chunks.length} readable sections
                </span>
              </div>

              {Boolean(doc?.metadata_record?.extra_meta?.ocr_warning) && (
                <div
                  role="alert"
                  className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                >
                  {String(doc?.metadata_record?.extra_meta?.ocr_warning)} Scanned text could not be extracted automatically.
                </div>
              )}

              <div className="space-y-3">
                {filteredChunks.map((chunk) => {
                  const isTarget = chunk.id === viewerTarget.chunkId;
                  return (
                    <div
                      key={chunk.id}
                      id={`chunk-${chunk.id}`}
                      className={`rounded-lg border p-4 transition-colors ${
                        isTarget
                          ? "border-[#6366F1] bg-[#6366F1]/10"
                          : "border-slate-800/80 bg-[#141821]"
                      }`}
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-[#94A3B8]">
                        <Badge tone={isTarget ? "accent" : "neutral"}>Section {chunk.chunk_index + 1}</Badge>
                        {chunk.page_number && <span>Page {chunk.page_number}</span>}
                        {chunk.slide_number && <span>Slide {chunk.slide_number}</span>}
                        {chunk.sheet_name && <span>Sheet: {chunk.sheet_name}</span>}
                        {chunk.row_range && <span>{chunk.row_range}</span>}
                        {chunk.section_heading && (
                          <span className="text-indigo-300">Section: {chunk.section_heading}</span>
                        )}
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[#F8FAFC]">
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
