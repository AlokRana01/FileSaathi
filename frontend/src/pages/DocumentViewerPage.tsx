import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FolderOpen,
  MessageSquareText,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api, resolveApiUrl } from "@/lib/api";
import { formatBytes } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Card, Input, PageHeader } from "@/components/ui/primitives";
import { DocumentBrowserPreview } from "@/components/documents/DocumentBrowserPreview";

export const DocumentViewerPage: React.FC = () => {
  const { documentId: routeDocId } = useParams<{ documentId?: string }>();
  const navigate = useNavigate();
  const setSelectedDocumentIds = useAppStore((s) => s.setSelectedDocumentIds);

  const [selectedDocId, setSelectedDocId] = useState<string>(routeDocId || "");
  const [listFilter, setListFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [activePage, setActivePage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<"browser" | "sections">("browser");
  const [mobileListOpen, setMobileListOpen] = useState(false);

  const { data: listData, isLoading: loadingList } = useQuery({
    queryKey: ["documents-viewer-list"],
    queryFn: () => api.listDocuments({ page_size: 100 }),
  });
  const docs = listData?.items ?? [];

  useEffect(() => {
    if (routeDocId) {
      setSelectedDocId(routeDocId);
    } else if (!selectedDocId && docs.length > 0) {
      setSelectedDocId(docs[0].id);
    }
  }, [routeDocId, selectedDocId, docs]);

  useEffect(() => {
    setActivePage(1);
    setSearchTerm("");
    setZoom(100);
  }, [selectedDocId]);

  const filteredDocs = useMemo(() => {
    if (!listFilter.trim()) return docs;
    const q = listFilter.toLowerCase();
    return docs.filter((d) => d.filename.toLowerCase().includes(q));
  }, [docs, listFilter]);

  const { data: contentData, isLoading: loadingDoc, error } = useQuery({
    queryKey: ["document-content", selectedDocId],
    queryFn: () => api.getDocumentContent(selectedDocId),
    enabled: Boolean(selectedDocId),
  });

  const activeDoc = contentData?.document;

  const chooseDoc = (id: string) => {
    setSelectedDocId(id);
    setMobileListOpen(false);
    navigate(`/viewer/${id}`, { replace: true });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Document Viewer"
        description="Read your PDFs, Word docs, spreadsheets, slides, images, and notes right inside your browser."
        actions={
          activeDoc && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSelectedDocumentIds([activeDoc.id]);
                  navigate("/chat");
                }}
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                Ask AI
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSelectedDocumentIds([activeDoc.id]);
                  navigate("/summarizer");
                }}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Summarize
              </Button>
              <a
                href={resolveApiUrl(contentData?.preview_url || "")}
                download={activeDoc.filename}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#1B2230] px-3 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            </div>
          )
        }
      />

      <div className="relative grid min-h-[calc(100vh-11rem)] lg:min-h-[calc(100vh-16rem)] grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Document Switcher Sidebar (Desktop persistent, Mobile drawer) */}
        <Card
          className={`${
            mobileListOpen ? "fixed inset-4 z-40 flex" : "hidden lg:flex"
          } flex-col overflow-hidden lg:static lg:col-span-3`}
        >
          <div className="flex items-center justify-between border-b border-slate-800/80 p-3.5">
            <span className="text-sm font-semibold text-[#F8FAFC]">Your Files ({docs.length})</span>
            {mobileListOpen && (
              <Button size="sm" variant="ghost" onClick={() => setMobileListOpen(false)} aria-label="Close files drawer">
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="border-b border-slate-800/80 p-2.5">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#94A3B8]" />
              <Input
                value={listFilter}
                onChange={(e) => setListFilter(e.target.value)}
                placeholder="Filter files..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {loadingList ? (
              <div className="p-4 text-xs text-[#94A3B8]">Loading files...</div>
            ) : filteredDocs.length === 0 ? (
              <div className="p-4 text-xs text-[#94A3B8]">
                No files found. Upload a document on Home or My Documents first.
              </div>
            ) : (
              filteredDocs.map((d) => {
                const active = d.id === selectedDocId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => chooseDoc(d.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-xs transition-colors ${
                      active
                        ? "border border-[#6366F1]/40 bg-[#6366F1]/15 text-[#F8FAFC]"
                        : "text-[#94A3B8] hover:bg-[#1B2230] hover:text-[#F8FAFC]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[#6366F1]" />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[#F8FAFC]">{d.filename}</div>
                        <div className="text-[11px] text-[#94A3B8]">
                          {formatBytes(d.file_size)} · {d.page_count} pg
                        </div>
                      </div>
                    </div>
                    <Badge tone="neutral" className="shrink-0 text-[10px]">
                      {d.file_type.toUpperCase()}
                    </Badge>
                  </button>
                );
              })
            )}
          </div>
        </Card>

        {/* Main Browser Reader Area */}
        <Card className="flex min-w-0 flex-col overflow-hidden lg:col-span-9">
          {/* Viewer Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800/80 bg-[#141821] px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <Button
                size="sm"
                variant="secondary"
                className="lg:hidden"
                onClick={() => setMobileListOpen(true)}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Switch File
              </Button>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#F8FAFC]">
                  {activeDoc?.filename ?? "Select a document to read"}
                </div>
                {activeDoc && (
                  <div className="text-[11px] text-[#94A3B8]">
                    {activeDoc.file_type.toUpperCase()} · {formatBytes(activeDoc.file_size)} · {activeDoc.word_count.toLocaleString()} words
                  </div>
                )}
              </div>
            </div>

            {activeDoc && (
              <div className="flex flex-wrap items-center gap-2">
                {/* Browser View vs Extracted Sections toggle */}
                <div className="flex rounded-lg border border-slate-800 bg-[#0B0D12] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewMode("browser")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      viewMode === "browser" ? "bg-[#6366F1] text-white" : "text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    Browser View
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("sections")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      viewMode === "sections" ? "bg-[#6366F1] text-white" : "text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    Readable Text
                  </button>
                </div>

                <div className="relative w-44 sm:w-52">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
                  <Input
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      if (e.target.value && activeDoc.file_type === "pdf") {
                        setViewMode("sections");
                      }
                    }}
                    placeholder="Find in document..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>

                {activeDoc.page_count > 1 && (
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
                      {activePage} / {activeDoc.page_count}
                    </span>
                    <button
                      type="button"
                      aria-label="Next page"
                      onClick={() => setActivePage((p) => Math.min(activeDoc.page_count, p + 1))}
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
              </div>
            )}
          </div>

          {/* Preview Body */}
          <div className="flex-1 overflow-y-auto bg-[#0B0D12]/60 p-4 sm:p-5">
            {!selectedDocId ? (
              <div className="flex h-full min-h-[360px] flex-col items-center justify-center text-center space-y-3">
                <FileText className="h-10 w-10 text-[#6366F1]/70" />
                <div className="text-sm font-medium text-[#F8FAFC]">No documents to preview yet</div>
                <p className="max-w-sm text-xs text-[#94A3B8]">
                  Upload a PDF, Word doc, spreadsheet, presentation, or image on Home to read it right here in your browser.
                </p>
                <Button size="sm" onClick={() => navigate("/")}>
                  Add Your First Document
                </Button>
              </div>
            ) : loadingDoc ? (
              <div className="flex h-64 items-center justify-center text-sm text-[#94A3B8]">
                Loading document preview...
              </div>
            ) : error ? (
              <div className="flex h-64 items-center justify-center text-sm text-red-400">
                {error instanceof Error ? error.message : "Could not load document preview."}
              </div>
            ) : activeDoc && contentData ? (
              <div className="space-y-4">
                {Boolean(activeDoc.metadata_record?.extra_meta?.ocr_warning) && (
                  <div
                    role="alert"
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300"
                  >
                    {String(activeDoc.metadata_record?.extra_meta?.ocr_warning)} Scanned pages/images may be missing searchable text until Tesseract OCR is installed.
                  </div>
                )}
                <DocumentBrowserPreview
                  document={activeDoc}
                  chunks={contentData.chunks}
                  previewUrl={contentData.preview_url}
                  searchTerm={searchTerm}
                  activePage={activePage}
                  zoom={zoom}
                  viewMode={viewMode}
                />
              </div>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
};
