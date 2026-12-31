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
import { Drawer } from "@/components/ui/Drawer";
import { Tabs } from "@/components/ui/Tabs";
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

  const renderFileListPanel = (inDrawer = false) => (
    <div className="flex h-full flex-col overflow-hidden bg-surface">
      <div className="flex items-center justify-between border-b border-subtle p-4">
        <span className="fs-h3 text-text-primary">
          Your Files ({docs.length})
        </span>
        {inDrawer && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setMobileListOpen(false)}
            aria-label="Close files drawer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className="border-b border-subtle p-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-text-muted"
            aria-hidden="true"
          />
          <Input
            value={listFilter}
            onChange={(e) => setListFilter(e.target.value)}
            placeholder="Filter files..."
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {loadingList ? (
          <div className="p-4 text-xs text-text-muted">Loading files...</div>
        ) : filteredDocs.length === 0 ? (
          <div className="p-4 text-xs text-text-muted">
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
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright ${
                  active
                    ? "border-brand/35 bg-brand/15 text-text-primary"
                    : "border-transparent text-text-secondary hover:bg-surface-elevated hover:text-text-primary"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-brand-bright" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-text-primary">{d.filename}</div>
                    <div className="fs-caption text-text-muted tabular-nums">
                      {formatBytes(d.file_size)} · {d.page_count} pg
                    </div>
                  </div>
                </div>
                <Badge tone="neutral" className="shrink-0">
                  {d.file_type.toUpperCase()}
                </Badge>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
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
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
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
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Summarize
              </Button>
              <a
                href={resolveApiUrl(contentData?.preview_url || "")}
                download={activeDoc.filename}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-strong bg-surface-elevated px-3 text-xs font-medium text-text-primary transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download
              </a>
            </div>
          )
        }
      />

      <div className="fs-grid relative min-h-[calc(100vh-12rem)] items-stretch lg:min-h-[calc(100vh-15rem)]">
        {/* Document Switcher Sidebar (Desktop persistent) */}
        <Card className="hidden overflow-hidden lg:col-span-3 lg:flex lg:flex-col">
          {renderFileListPanel(false)}
        </Card>

        {/* Mobile Document Switcher Drawer */}
        <Drawer
          open={mobileListOpen}
          onClose={() => setMobileListOpen(false)}
          ariaLabel="Switch document"
          side="left"
          visibilityClassName="lg:hidden"
          className="w-80 border-r border-subtle bg-surface shadow-elevated"
        >
          {renderFileListPanel(true)}
        </Drawer>

        {/* Main Browser Reader Area */}
        <Card className="col-span-full flex min-w-0 flex-col overflow-hidden lg:col-span-9">
          {/* Viewer Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle bg-surface-elevated/40 px-4 py-4 sm:gap-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="lg:hidden"
                onClick={() => setMobileListOpen(true)}
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Switch File
              </Button>
              <div className="min-w-0">
                <div className="fs-body truncate font-semibold text-text-primary">
                  {activeDoc?.filename ?? "Select a document to read"}
                </div>
                {activeDoc && (
                  <div className="fs-caption text-text-muted tabular-nums">
                    {activeDoc.file_type.toUpperCase()} · {formatBytes(activeDoc.file_size)} · {activeDoc.word_count.toLocaleString()} words
                  </div>
                )}
              </div>
            </div>

            {activeDoc && (
              <div className="flex flex-wrap items-center gap-2">
                <Tabs
                  ariaLabel="Document view mode"
                  value={viewMode}
                  onChange={setViewMode}
                  options={[
                    { value: "browser", label: "Browser View" },
                    { value: "sections", label: "Readable Text" },
                  ]}
                />

                <div className="relative w-44 sm:w-52">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-text-muted"
                    aria-hidden="true"
                  />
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
                      {activePage} / {activeDoc.page_count}
                    </span>
                    <button
                      type="button"
                      aria-label="Next page"
                      onClick={() => setActivePage((p) => Math.min(activeDoc.page_count, p + 1))}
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
              </div>
            )}
          </div>

          {/* Preview Body */}
          <div className="flex-1 overflow-y-auto bg-canvas/60 p-4 sm:p-6">
            {!selectedDocId ? (
              <div className="flex h-full min-h-[360px] flex-col items-center justify-center space-y-3 text-center">
                <FileText className="h-10 w-10 text-brand-bright/70" aria-hidden="true" />
                <div className="text-sm font-medium text-text-primary">No documents to preview yet</div>
                <p className="max-w-sm text-xs text-text-muted">
                  Upload a PDF, Word doc, spreadsheet, presentation, or image on Home to read it right here in your browser.
                </p>
                <Button size="sm" onClick={() => navigate("/")}>
                  Add Your First Document
                </Button>
              </div>
            ) : loadingDoc ? (
              <div className="flex h-64 items-center justify-center text-sm text-text-muted">
                Loading document preview...
              </div>
            ) : error ? (
              <div className="flex h-64 items-center justify-center text-sm text-danger-text">
                {error instanceof Error ? error.message : "Could not load document preview."}
              </div>
            ) : activeDoc && contentData ? (
              <div className="space-y-4">
                {Boolean(activeDoc.metadata_record?.extra_meta?.ocr_warning) && (
                  <div
                    role="alert"
                    className="rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-xs text-warning-text"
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
