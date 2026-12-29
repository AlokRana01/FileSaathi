import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BookOpen, Cpu, Lightbulb, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { getSummarizerExportType, type SummarizerTab } from "@/lib/constants";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Card, PageHeader, Select, SparkWrapper, Textarea } from "@/components/ui/primitives";
import { IntelligenceResultPanel } from "@/components/common/IntelligenceResultPanel";
import AnimatedContent from "@/components/reactbits/AnimatedContent";

export const SummarizerPage: React.FC = () => {
  const showToast = useAppStore((s) => s.showToast);
  const consumeHandoffDocumentIds = useAppStore((s) => s.consumeHandoffDocumentIds);

  const [tab, setTab] = useState<SummarizerTab>("summarize");
  const [selectedIds, setSelectedIds] = useState<string[]>(() => consumeHandoffDocumentIds());
  const [summaryMode, setSummaryMode] = useState("executive");
  const [explainMode, setExplainMode] = useState("beginner");
  const [topicOrPassage, setTopicOrPassage] = useState("");

  const { data } = useQuery({
    queryKey: ["documents-indexed"],
    queryFn: () => api.listDocuments({ status: "indexed", page_size: 100 }),
  });
  const docs = data?.items ?? [];

  const summarizeMut = useMutation({
    mutationFn: () => api.summarize(selectedIds, summaryMode),
    onError: (err) => showToast(err instanceof Error ? err.message : "Summarization failed", "error"),
  });

  const explainMut = useMutation({
    mutationFn: () => api.explain(selectedIds[0], explainMode, topicOrPassage || undefined),
    onError: (err) => showToast(err instanceof Error ? err.message : "Explanation failed", "error"),
  });

  const extractMut = useMutation({
    mutationFn: () => api.extract(selectedIds[0]),
    onError: (err) => showToast(err instanceof Error ? err.message : "Extraction failed", "error"),
  });

  const toggleDoc = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const activeResult =
    tab === "summarize" ? summarizeMut.data : tab === "explain" ? explainMut.data : extractMut.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summarize, Explain & Extract"
        description="Get clear summaries, plain-English explanations, or pull out key dates, names, numbers, and tables."
        actions={
          <div className="flex flex-wrap rounded-lg border border-slate-800 bg-[#141821] p-1">
            {[
              { key: "summarize", label: "Summarize", icon: BookOpen },
              { key: "explain", label: "Explain Simply", icon: Lightbulb },
              { key: "extract", label: "Extract Key Info", icon: Cpu },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key as typeof tab)}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    tab === t.key ? "bg-[#6366F1] text-white" : "text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        }
      />

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium uppercase tracking-wider text-[#94A3B8]">
            Choose Ready File{tab === "summarize" ? "s" : ""}
          </div>
          {docs.length > 0 && selectedIds.length === 0 && (
            <span className="text-xs text-amber-300">Click a file below to enable generation</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {docs.map((d) => {
            const active = selectedIds.includes(d.id);
            return (
              <button
                key={d.id}
                onClick={() => (tab === "summarize" ? toggleDoc(d.id) : setSelectedIds([d.id]))}
                className={`max-w-full truncate rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#6366F1] bg-[#6366F1]/15 text-[#F8FAFC]"
                    : "border-slate-800 bg-[#0B0D12] text-[#94A3B8] hover:border-slate-700"
                }`}
              >
                {d.filename}
              </button>
            );
          })}
          {docs.length === 0 && <span className="text-sm text-[#94A3B8]">No indexed documents available.</span>}
        </div>

        {tab === "summarize" && (
          <div className="flex flex-wrap items-center gap-3">
            <Select value={summaryMode} aria-label="Summary format" onChange={(e) => setSummaryMode(e.target.value)}>
              <option value="executive">Executive Summary</option>
              <option value="short">Short Summary</option>
              <option value="detailed">Detailed Summary</option>
              <option value="chapter">Chapter-Wise Summary</option>
              <option value="section">Section-Wise Summary</option>
              <option value="takeaways">Key Takeaways & Findings</option>
            </Select>
            <SparkWrapper disabled={selectedIds.length === 0 || summarizeMut.isPending}>
              <Button
                disabled={selectedIds.length === 0 || summarizeMut.isPending}
                onClick={() => summarizeMut.mutate()}
              >
                {summarizeMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Generate Summary
              </Button>
            </SparkWrapper>
          </div>
        )}

        {tab === "explain" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Select value={explainMode} aria-label="Explanation mode" onChange={(e) => setExplainMode(e.target.value)}>
                <option value="beginner">Explain Like I Am a Beginner</option>
                <option value="simple">Simple English</option>
                <option value="technical">Technical Explanation</option>
                <option value="step_by_step">Step-by-Step Breakdown</option>
                <option value="terminology">Difficult Terminology Guide</option>
                <option value="examples">Real-World Examples</option>
                <option value="passage">Explain Selected Passage</option>
              </Select>
              <SparkWrapper disabled={selectedIds.length === 0 || explainMut.isPending}>
                <Button
                  disabled={selectedIds.length === 0 || explainMut.isPending}
                  onClick={() => explainMut.mutate()}
                >
                  {explainMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Generate Explanation
                </Button>
              </SparkWrapper>
            </div>
            <Textarea
              rows={2}
              value={topicOrPassage}
              onChange={(e) => setTopicOrPassage(e.target.value)}
              placeholder="Optional: paste a paragraph or enter a specific concept from the document to explain..."
            />
          </div>
        )}

        {tab === "extract" && (
          <div className="flex items-center gap-3">
            <SparkWrapper disabled={selectedIds.length === 0 || extractMut.isPending}>
              <Button
                disabled={selectedIds.length === 0 || extractMut.isPending}
                onClick={() => extractMut.mutate()}
              >
                {extractMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Extract Entities, Dates, Numbers & Tables
              </Button>
            </SparkWrapper>
          </div>
        )}
      </Card>

      {activeResult && (
        <IntelligenceResultPanel
          result={activeResult}
          exportType={getSummarizerExportType(tab)}
          sourceIds={selectedIds}
        />
      )}

      {tab === "extract" && extractMut.data?.structured_data && (
        <AnimatedContent trigger="mount" distance={14} duration={0.35}>
          <Card className="p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Structured Entities & Quantitative Data</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {(["organizations", "names", "dates", "financial", "numbers"] as const).map((cat) => {
                const items = (extractMut.data.structured_data[cat] as string[]) ?? [];
                return (
                  <Card key={cat} interactive className="!p-3" style={{ "--spotlight-card-surface": "#0B0D12" } as React.CSSProperties}>
                    <div className="mb-2 text-xs font-semibold uppercase text-[#94A3B8]">{cat}</div>
                    {items.length === 0 ? (
                      <span className="text-xs text-[#94A3B8]">None detected</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {items.slice(0, 15).map((val) => (
                          <Badge key={val} tone="neutral">{val}</Badge>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          </Card>
        </AnimatedContent>
      )}
    </div>
  );
};
