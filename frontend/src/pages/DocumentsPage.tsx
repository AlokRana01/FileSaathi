import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { DOCUMENT_FORMAT_FILTERS } from "@/lib/constants";
import { invalidateDocumentQueries } from "@/lib/queries";
import { useAppStore } from "@/store/useAppStore";
import { Button, Input, PageHeader, Select } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SkeletonTable } from "@/components/ui/Skeleton";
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

  const items = data?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Documents"
        description="Browse your uploaded files, view their contents, refresh sections, or remove files you no longer need."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh List
          </Button>
        }
      />

      <UploadZone compact />

      <div className="space-y-4">
        <div className="flex flex-col gap-4 rounded-xl border border-subtle bg-surface p-4 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" aria-hidden="true" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a document by name..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-4">
            <Select aria-label="Filter by file format" value={fileType} onChange={(e) => setFileType(e.target.value)} className="flex-1 sm:flex-none">
              <option value="">All Formats</option>
              {DOCUMENT_FORMAT_FILTERS.map((fmt) => (
                <option key={fmt.value} value={fmt.value}>
                  {fmt.label}
                </option>
              ))}
            </Select>
            <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="flex-1 sm:flex-none">
              <option value="">All Statuses</option>
              <option value="indexed">Ready</option>
              <option value="processing">Preparing</option>
              <option value="pending">Waiting</option>
              <option value="failed">Could not read</option>
            </Select>
          </div>
        </div>

        {!isLoading && (
          <div className="px-1 text-xs text-text-muted tabular-nums">
            Showing {items.length} {items.length === 1 ? "document" : "documents"}
          </div>
        )}

        {isLoading ? (
          <SkeletonTable rows={5} />
        ) : (
          <DocumentTable
            documents={items}
            onReindex={(id) => reindexMut.mutate(id)}
            onDelete={(id, name) => setDeleteTarget({ id, name })}
          />
        )}
      </div>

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
