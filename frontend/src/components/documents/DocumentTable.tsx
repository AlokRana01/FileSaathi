import React from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  GitCompare,
  MessageSquare,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { DocumentItem } from "@/lib/types";
import { formatBytes, formatDate } from "@/lib/utils";
import { Badge, Button, Card } from "@/components/ui/primitives";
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
  const openViewer = useAppStore((s) => s.openViewer);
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
      <Button
        size="sm"
        variant="ghost"
        title="Remove document"
        aria-label={`Remove ${doc.filename}`}
        className="px-2 text-red-400 hover:text-red-300"
        onClick={() => onDelete(doc.id, doc.filename)}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  );

  if (documents.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-[#94A3B8]">
        No documents here yet. Add a PDF, Word file, spreadsheet, or note above to start asking questions.
      </Card>
    );
  }

  return (
    <>
      {/* Mobile stacked cards (< 768px) */}
      <div className="space-y-3 md:hidden">
        {documents.map((doc) => (
          <Card key={`m-${doc.id}`} className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <button
                onClick={() => openViewer({ documentId: doc.id })}
                className="min-w-0 flex-1 truncate text-left text-sm font-medium text-[#F8FAFC] hover:text-[#6366F1]"
              >
                {doc.filename}
              </button>
              <div className="shrink-0">{renderStatus(doc)}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
              <Badge tone="neutral">{doc.file_type.toUpperCase()}</Badge>
              <span>{formatBytes(doc.file_size)}</span>
              <span>·</span>
              <span>{doc.page_count} pg</span>
              <span>·</span>
              <span>{doc.chunk_count} sections</span>
            </div>
            {doc.error_message && (
              <div className="text-xs text-red-400">{doc.error_message}</div>
            )}
            <div className="flex items-center justify-between border-t border-slate-800/70 pt-2">
              <span className="text-[11px] text-[#94A3B8]">{formatDate(doc.created_at)}</span>
              {renderActions(doc)}
            </div>
          </Card>
        ))}
      </div>

      {/* Tablet & Desktop Table (>= 768px) */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-800/80 bg-[#141821]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-800/80 bg-[#1B2230]/60 text-xs uppercase text-[#94A3B8]">
            <tr>
              {selectable && <th className="w-10 px-4 py-3">Sel</th>}
              <th className="px-4 py-3">Document</th>
              <th className="px-3 py-3">Format</th>
              {!compact && <th className="hidden xl:table-cell px-3 py-3">Size</th>}
              {!compact && <th className="hidden xl:table-cell px-3 py-3">Added</th>}
              {!compact && <th className="hidden xl:table-cell px-3 py-3">Pages</th>}
              <th className="px-3 py-3">Status</th>
              {!compact && <th className="hidden xl:table-cell px-3 py-3">Sections</th>}
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {documents.map((doc) => {
              const isSelected = selectedIds.includes(doc.id);
              return (
                <tr key={doc.id} className="hover:bg-[#1B2230]/40 transition-colors">
                  {selectable && (
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect?.(doc.id)}
                        className="h-4 w-4 rounded border-slate-700 bg-[#0B0D12] accent-[#6366F1]"
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 font-medium text-[#F8FAFC] max-w-[190px] lg:max-w-[240px] xl:max-w-[280px]">
                    <button
                      onClick={() => openViewer({ documentId: doc.id })}
                      className="block w-full truncate text-left hover:text-[#6366F1] transition-colors"
                      title={doc.filename}
                    >
                      {doc.filename}
                    </button>
                    {doc.error_message && (
                      <div className="mt-0.5 text-xs text-red-400 truncate" title={doc.error_message}>
                        {doc.error_message}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <Badge tone="neutral">{doc.file_type.toUpperCase()}</Badge>
                  </td>
                  {!compact && (
                    <td className="hidden xl:table-cell px-3 py-3 whitespace-nowrap text-[#94A3B8]">
                      {formatBytes(doc.file_size)}
                    </td>
                  )}
                  {!compact && (
                    <td className="hidden xl:table-cell px-3 py-3 whitespace-nowrap text-[#94A3B8]">
                      {formatDate(doc.created_at)}
                    </td>
                  )}
                  {!compact && (
                    <td className="hidden xl:table-cell px-3 py-3 whitespace-nowrap text-[#94A3B8]">{doc.page_count}</td>
                  )}
                  <td className="px-3 py-3 whitespace-nowrap">{renderStatus(doc)}</td>
                  {!compact && (
                    <td className="hidden xl:table-cell px-3 py-3 whitespace-nowrap text-[#94A3B8]">{doc.chunk_count}</td>
                  )}
                  <td className="px-4 py-3 whitespace-nowrap">{renderActions(doc)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};
