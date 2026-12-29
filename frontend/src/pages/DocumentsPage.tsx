import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { invalidateDocumentQueries } from "@/lib/queries";
import { useAppStore } from "@/store/useAppStore";
import { Button, Input, PageHeader, Select } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { UploadZone } from "@/components/documents/UploadZone";
import { DocumentTable } from "@/components/documents/DocumentTable";

export const DocumentsPage: React.FC = () => {
  const [search, setSearch] = useState("");
  const [fileType, setFileType] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const qc = useQueryClient();
  const showToast = useAppStore((s) => s.showToast);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["documents", search, fileType, statusFilter],
    queryFn: () =>
      api.listDocuments({
        q: search || undefined,
        file_type: fileType || undefined,
        status: statusFilter || undefined,
        page_size: 100,
      }),
    refetchInterval: (query) =>
      query.state.data?.items?.some((d) => d.status === "pending" || d.status === "processing")
        ? 4000
        : false,
  });

  const reindexMut = useMutation({
    mutationFn: (id: string) => api.reindexDocument(id),
    onSuccess: () => {
      showToast("Refreshing document sections now.", "info");
      invalidateDocumentQueries(qc);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : "Could not refresh document.", "error");
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.deleteDocument(id),
    onSuccess: () => {
      showToast("Document removed permanently.", "success");
      invalidateDocumentQueries(qc);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : "Could not remove document.", "error");
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Documents"
        description="Browse your uploaded files, view their contents, refresh sections, or remove files you no longer need."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh List
          </Button>
        }
      />

      <UploadZone compact />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a document by name..."
            className="pl-9"
          />
        </div>
        <Select aria-label="Filter by file format" value={fileType} onChange={(e) => setFileType(e.target.value)}>
          <option value="">All Formats</option>
          <option value="pdf">PDF</option>
          <option value="docx">Word (DOCX)</option>
          <option value="xlsx">Excel (XLSX)</option>
          <option value="csv">Spreadsheet (CSV)</option>
          <option value="pptx">Slides (PPTX)</option>
          <option value="md">Markdown</option>
          <option value="txt">Plain Text</option>
          <option value="html">Web Page (HTML)</option>
          <option value="json">JSON Data</option>
          <option value="png">Images</option>
        </Select>
        <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="indexed">Ready</option>
          <option value="processing">Preparing</option>
          <option value="pending">Waiting</option>
          <option value="failed">Could not read</option>
        </Select>
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-slate-800 bg-[#141821] p-10 text-center text-sm text-[#94A3B8]">
          Loading your documents...
        </div>
      ) : (
        <DocumentTable
          documents={data?.items ?? []}
          onReindex={(id) => reindexMut.mutate(id)}
          onDelete={(id, name) => setDeleteTarget({ id, name })}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove "${deleteTarget?.name ?? ""}"?`}
        description="This permanently deletes the uploaded file, its searchable sections, and any linked chat references."
        confirmLabel="Remove Document"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMut.mutate(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
