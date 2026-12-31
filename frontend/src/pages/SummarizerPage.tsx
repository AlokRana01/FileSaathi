import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BookOpen, Cpu, Lightbulb } from "lucide-react";
import { api } from "@/lib/api";
import { getSummarizerExportType, type SummarizerTab } from "@/lib/constants";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Card, PageHeader, Select, SparkWrapper, Textarea } from "@/components/ui/primitives";
import { MotionReveal } from "@/components/ui/MotionReveal";
import { Tabs } from "@/components/ui/Tabs";
import { IntelligenceResultPanel } from "@/components/common/IntelligenceResultPanel";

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
          <Tabs
            ariaLabel="Document intelligence mode"
            value={tab}
            onChange={(next) => setTab(next)}
            options={[
              { value: "summarize", label: "Summarize", icon: <BookOpen className="h-3.5 w-3.5" /> },
              { value: "explain", label: "Explain Simply", icon: <Lightbulb className="h-3.5 w-3.5" /> },
              { value: "extract", label: "Extract Key Info", icon: <Cpu className="h-3.5 w-3.5" /> },
            ]}
          />
        }
      />

      <Card className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="fs-eyebrow text-text-muted">
            Choose Ready File{tab === "summarize" ? "s" : ""}
          </div>
          {docs.length > 0 && selectedIds.length === 0 && (
            <span className="text-xs text-warning-text">Click a file below to enable generation</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {docs.map((d) => {
            const active = selectedIds.includes(d.id);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => (tab === "summarize" ? toggleDoc(d.id) : setSelectedIds([d.id]))}
                className={`max-w-full truncate rounded-lg border px-4 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright ${
                  active
                    ? "border-brand/60 bg-brand/15 text-text-primary"
                    : "border-subtle bg-canvas text-text-muted hover:border-strong hover:text-text-primary"
                }`}
              >
                {d.filename}
              </button>
            );
          })}
          {docs.length === 0 && <span className="text-sm text-text-muted">No indexed documents available.</span>}
        </div>

        {tab === "summarize" && (
          <div className="flex flex-wrap items-center gap-4">
            <Select value={summaryMode} aria-label="Summary format" onChange={(e) => setSummaryMode(e.target.value)}>
              <option value="executive">Executive Summary</option>
              <option value="short">Short Summary</option>
              <option value="detailed">Detailed Summary</option>
              <option value="chapter">Chapter-Wise Summary</option>
              <option value="section">Section-Wise Summary</option>
              <option value="takeaways">Key Takeaways &amp; Findings</option>
            </Select>
            <SparkWrapper disabled={selectedIds.length === 0 || summarizeMut.isPending}>
              <Button
                disabled={selectedIds.length === 0 || summarizeMut.isPending}
                loading={summarizeMut.isPending}
                onClick={() => summarizeMut.mutate()}
              >
                Generate Summary
              </Button>
            </SparkWrapper>
          </div>
        )}

        {tab === "explain" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-4">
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
                  loading={explainMut.isPending}
                  onClick={() => explainMut.mutate()}
                >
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
          <div className="flex items-center gap-4">
            <SparkWrapper disabled={selectedIds.length === 0 || extractMut.isPending}>
              <Button
                disabled={selectedIds.length === 0 || extractMut.isPending}
                loading={extractMut.isPending}
                onClick={() => extractMut.mutate()}
              >
                Extract Entities, Dates, Numbers &amp; Tables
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
        <MotionReveal distance={12} duration={0.26}>
          <Card className="space-y-4 p-4 sm:p-6">
            <h3 className="fs-h3 text-text-primary">
              Structured Entities &amp; Quantitative Data
            </h3>
            <div className="fs-grid">
              {(["organizations", "names", "dates", "financial", "numbers"] as const).map((cat) => {
                const items = (extractMut.data.structured_data[cat] as string[]) ?? [];
                return (
                  <Card
                    key={cat}
                    interactive
                    className="col-span-full sm:col-span-4"
                    style={{ "--spotlight-card-surface": "var(--fs-canvas)" } as React.CSSProperties}
                  >
                    <div className="fs-eyebrow mb-2 text-text-muted">
                      {cat}
                    </div>
                    {items.length === 0 ? (
                      <span className="text-xs text-text-muted">None detected</span>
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
        </MotionReveal>
      )}
    </div>
  );
};
