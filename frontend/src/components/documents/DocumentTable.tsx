import React from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GitCompare,
  MessageSquare,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { DocumentItem } from "@/lib/types";
import { formatBytes, formatDate } from "@/lib/utils";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAppStore } from "@/store/useAppStore";

interface DocumentTableProps {
  documents: DocumentItem[];
  onReindex: (id: string) => void;
  onDelete: (id: string, name: string) => void;
  compact?: boolean;
  selectable?: boolean;
  selectedIds?: string[];
  onToggleSelect?: (id: string) => void;
}

const STATUS_DISPLAY: Record<string, { label: string; tone: "success" | "danger" | "warning" | "neutral"; icon: React.ReactNode }> = {
  indexed: { label: "Ready", tone: "success", icon: <CheckCircle2 className="h-3 w-3" /> },
  processing: { label: "Preparing...", tone: "warning", icon: <Clock className="h-3 w-3" /> },
  pending: { label: "Waiting...", tone: "warning", icon: <Clock className="h-3 w-3" /> },
  failed: { label: "Could not read", tone: "danger", icon: <AlertTriangle className="h-3 w-3" /> },
};

export const DocumentTable: React.FC<DocumentTableProps> = ({
  documents,
  onReindex,
  onDelete,
  compact = false,
  selectable = false,
  selectedIds = [],
  onToggleSelect,
}) => {
  const navigate = useNavigate();
  const setSelectedDocumentIds = useAppStore((s) => s.setSelectedDocumentIds);

  const renderStatus = (doc: DocumentItem) => {
    const info = STATUS_DISPLAY[doc.status] ?? { label: doc.status, tone: "neutral" as const, icon: null };
    const ocrWarning = String(doc.metadata_record?.extra_meta?.ocr_warning || "");
    return (
      <div className="flex flex-col items-start gap-1">
        <Badge tone={info.tone}>
          {info.icon}
          {info.label}
        </Badge>
        {ocrWarning && (
          <Badge tone="warning" title={ocrWarning}>
            <AlertTriangle className="h-3 w-3" />
            OCR unavailable
          </Badge>
        )}
      </div>
    );
  };

  const renderActions = (doc: DocumentItem) => (
    <div className="flex items-center justify-end gap-0.5">
      <Button
        size="sm"
        variant="ghost"
        title="Open in Document Viewer"
        aria-label={`View ${doc.filename}`}
        onClick={() => navigate(`/viewer/${doc.id}`)}
        className="px-2"
      >
        <Eye className="h-3.5 w-3.5" />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        title="Ask AI about this document"
        aria-label={`Ask AI about ${doc.filename}`}
        onClick={() => {
          setSelectedDocumentIds([doc.id]);
          navigate("/chat");
        }}
        className="px-2"
      >
        <MessageSquare className="h-3.5 w-3.5" />
      </Button>
      {!compact && (
        <>
          <Button
            size="sm"
            variant="ghost"
            title="Summarize this document"
            aria-label={`Summarize ${doc.filename}`}
            onClick={() => {
              setSelectedDocumentIds([doc.id]);
              navigate("/summarizer");
            }}
            className="px-2"
          >
            <BookOpen className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="Compare with another file"
            aria-label={`Compare ${doc.filename}`}
            onClick={() => {
              setSelectedDocumentIds([doc.id]);
              navigate("/compare");
            }}
            className="px-2"
          >
            <GitCompare className="h-3.5 w-3.5" />
          </Button>
        </>
      )}
      <Button
        size="sm"
        variant="ghost"
        title="Re-read & refresh sections"
        aria-label={`Refresh ${doc.filename}`}
        onClick={() => onReindex(doc.id)}
        className="px-2"
      >
        <RefreshCw className="h-3.5 w-3.5" />
      </Button>
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-subtle" />
      <Button
        size="sm"
        variant="ghost"
        title="Remove document"
        aria-label={`Remove ${doc.filename}`}
        className="px-2 text-danger-text hover:bg-danger/15"
        onClick={() => onDelete(doc.id, doc.filename)}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  );

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={<FileText className="h-5 w-5" />}
        title="No documents here yet"
        description="Add a PDF, Word file, spreadsheet, or note above to start reading and asking questions."
      />
    );
  }

  return (
    <>
      {/* Mobile stacked cards (< 768px) */}
      <div className="space-y-4 md:hidden">
        {documents.map((doc) => (
          <Card key={`m-${doc.id}`} className="space-y-4 p-4">
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => navigate(`/viewer/${doc.id}`)}
                className="fs-press min-w-0 flex-1 truncate rounded text-left text-sm font-semibold text-text-primary hover:text-brand-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                {doc.filename}
              </button>
              <div className="shrink-0">{renderStatus(doc)}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
              <Badge tone="neutral">{doc.file_type.toUpperCase()}</Badge>
              <span className="tabular-nums">{formatBytes(doc.file_size)}</span>
              <span>·</span>
              <span className="tabular-nums">{doc.page_count} pg</span>
              <span>·</span>
              <span className="tabular-nums">{doc.chunk_count} sections</span>
            </div>
            {doc.error_message && (
              <div className="text-xs text-danger-text">{doc.error_message}</div>
            )}
            <div className="flex items-center justify-between border-t border-subtle pt-2">
              <span className="fs-caption text-text-muted">{formatDate(doc.created_at)}</span>
              {renderActions(doc)}
            </div>
          </Card>
        ))}
      </div>

      {/* Tablet & Desktop Table (>= 768px) */}
      <div className="hidden overflow-x-auto rounded-xl border border-subtle bg-surface shadow-card md:block">
        <table className="w-full text-left text-sm">
          <thead className="fs-eyebrow border-b border-subtle bg-surface-elevated/70 text-text-muted">
            <tr>
              {selectable && <th className="w-10 px-4 py-3">Sel</th>}
              <th className="px-4 py-3">Document</th>
              <th className="px-3 py-3">Format</th>
              {!compact && <th className="hidden px-3 py-3 xl:table-cell">Size</th>}
              {!compact && <th className="hidden px-3 py-3 xl:table-cell">Added</th>}
              {!compact && <th className="hidden px-3 py-3 xl:table-cell">Pages</th>}
              <th className="px-3 py-3">Status</th>
              {!compact && <th className="hidden px-3 py-3 xl:table-cell">Sections</th>}
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-subtle/80">
            {documents.map((doc) => {
              const isSelected = selectedIds.includes(doc.id);
              return (
                <tr key={doc.id} className="transition-colors hover:bg-surface-hover/60">
                  {selectable && (
                    <td className="px-4 py-3.5">
                      <input
                        type="checkbox"
                        aria-label={`Select ${doc.filename}`}
                        checked={isSelected}
                        onChange={() => onToggleSelect?.(doc.id)}
                        className="h-4 w-4 rounded border-strong bg-canvas [accent-color:var(--fs-brand)]"
                      />
                    </td>
                  )}
                  <td className="max-w-[190px] px-4 py-3.5 font-medium text-text-primary lg:max-w-[240px] xl:max-w-[300px]">
                    <button
                      type="button"
                      onClick={() => navigate(`/viewer/${doc.id}`)}
                      className="fs-press block w-full truncate rounded text-left hover:text-brand-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                      title={doc.filename}
                    >
                      {doc.filename}
                    </button>
                    {doc.error_message && (
                      <div className="mt-0.5 truncate text-xs text-danger-text" title={doc.error_message}>
                        {doc.error_message}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5">
                    <Badge tone="neutral">{doc.file_type.toUpperCase()}</Badge>
                  </td>
                  {!compact && (
                    <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-muted tabular-nums xl:table-cell">
                      {formatBytes(doc.file_size)}
                    </td>
                  )}
                  {!compact && (
                    <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-muted xl:table-cell">
                      {formatDate(doc.created_at)}
                    </td>
                  )}
                  {!compact && (
                    <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-muted tabular-nums xl:table-cell">
                      {doc.page_count}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-3 py-3.5">{renderStatus(doc)}</td>
                  {!compact && (
                    <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-muted tabular-nums xl:table-cell">
                      {doc.chunk_count}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-4 py-4">{renderActions(doc)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};
