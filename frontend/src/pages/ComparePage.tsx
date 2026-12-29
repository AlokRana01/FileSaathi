import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { GitCompare, Loader2 } from "lucide-react";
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

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-medium text-[#F8FAFC]">
            Choose Documents to Compare ({selectedIds.length} chosen)
          </div>
          {docs.length >= 2 && selectedIds.length < 2 && (
            <span className="text-xs text-amber-300">
              Select {2 - selectedIds.length} more file{2 - selectedIds.length > 1 ? "s" : ""} to compare
            </span>
          )}
        </div>
        {docs.length < 2 ? (
          <div className="text-sm text-[#94A3B8]">
            Upload and index at least 2 documents to run comparisons.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {docs.map((d) => {
              const checked = selectedIds.includes(d.id);
              return (
                <label
                  key={d.id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm transition-colors ${
                    checked
                      ? "border-[#6366F1] bg-[#6366F1]/10 text-[#F8FAFC]"
                      : "border-slate-800 bg-[#0B0D12] text-[#94A3B8] hover:border-slate-700"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(d.id)}
                    className="shrink-0 accent-[#6366F1]"
                  />
                  <span className="truncate">{d.filename}</span>
                </label>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Optional comparison focus (e.g., revenue numbers, security policy, dates)..."
            className="min-w-0 flex-1"
          />
          <SparkWrapper disabled={selectedIds.length < 2 || compareMut.isPending}>
            <Button
              onClick={() => compareMut.mutate()}
              disabled={selectedIds.length < 2 || compareMut.isPending}
              className="w-full sm:w-auto"
            >
              {compareMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitCompare className="h-4 w-4" />}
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
