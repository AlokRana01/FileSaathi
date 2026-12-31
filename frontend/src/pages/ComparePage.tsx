import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { GitCompare } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { Button, Card, Input, PageHeader, SparkWrapper } from "@/components/ui/primitives";
import { IntelligenceResultPanel } from "@/components/common/IntelligenceResultPanel";

export const ComparePage: React.FC = () => {
  const showToast = useAppStore((s) => s.showToast);
  const consumeHandoffDocumentIds = useAppStore((s) => s.consumeHandoffDocumentIds);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => consumeHandoffDocumentIds());
  const [focus, setFocus] = useState("");

  const { data } = useQuery({
    queryKey: ["documents-indexed"],
    queryFn: () => api.listDocuments({ status: "indexed", page_size: 100 }),
  });
  const docs = data?.items ?? [];

  const compareMut = useMutation({
    mutationFn: () => api.compare(selectedIds, focus || undefined),
    onError: (err) => showToast(err instanceof Error ? err.message : "Comparison failed", "error"),
  });

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compare Files"
        description="Choose 2 or more documents to see what they agree on, what differs, and where figures conflict."
      />

      <Card className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="fs-h3 text-text-primary">
            Choose Documents to Compare ({selectedIds.length} chosen)
          </div>
          {docs.length >= 2 && selectedIds.length < 2 && (
            <span className="text-xs text-warning-text">
              Select {2 - selectedIds.length} more file{2 - selectedIds.length > 1 ? "s" : ""} to compare
            </span>
          )}
        </div>
        {docs.length < 2 ? (
          <div className="text-sm text-text-muted">
            Upload and index at least 2 documents to run comparisons.
          </div>
        ) : (
          <div className="fs-grid">
            {docs.map((d) => {
              const checked = selectedIds.includes(d.id);
              return (
                <label
                  key={d.id}
                  className={`col-span-full flex cursor-pointer items-center gap-2 rounded-lg border p-4 text-sm transition-colors sm:col-span-4 ${
                    checked
                      ? "border-brand/60 bg-brand/10 text-text-primary"
                      : "border-subtle bg-canvas text-text-muted hover:border-strong hover:text-text-primary"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(d.id)}
                    className="shrink-0 [accent-color:var(--fs-brand)]"
                  />
                  <span className="truncate">{d.filename}</span>
                </label>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Input
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Optional comparison focus (e.g., revenue numbers, security policy, dates)..."
            className="w-full min-w-0 sm:flex-1"
          />
          <SparkWrapper disabled={selectedIds.length < 2 || compareMut.isPending} className="w-full sm:w-auto">
            <Button
              onClick={() => compareMut.mutate()}
              disabled={selectedIds.length < 2 || compareMut.isPending}
              loading={compareMut.isPending}
              className="w-full sm:w-auto"
            >
              {!compareMut.isPending && <GitCompare className="h-4 w-4" aria-hidden="true" />}
              Compare Documents
            </Button>
          </SparkWrapper>
        </div>
      </Card>

      {compareMut.data && (
        <IntelligenceResultPanel
          result={compareMut.data}
          exportType="comparison"
          sourceIds={selectedIds}
        />
      )}
    </div>
  );
};
