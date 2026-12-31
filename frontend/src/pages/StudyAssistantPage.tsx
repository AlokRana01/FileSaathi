import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { Button, Card, Input, PageHeader, Select, SparkWrapper } from "@/components/ui/primitives";
import { IntelligenceResultPanel } from "@/components/common/IntelligenceResultPanel";

export const StudyAssistantPage: React.FC = () => {
  const showToast = useAppStore((s) => s.showToast);
  const consumeHandoffDocumentIds = useAppStore((s) => s.consumeHandoffDocumentIds);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => consumeHandoffDocumentIds());
  const [mode, setMode] = useState("exam_notes");
  const [difficulty, setDifficulty] = useState("intermediate");
  const [answerLength, setAnswerLength] = useState("medium");
  const [numItems, setNumItems] = useState(5);

  const { data } = useQuery({
    queryKey: ["documents-indexed"],
    queryFn: () => api.listDocuments({ status: "indexed", page_size: 100 }),
  });
  const docs = data?.items ?? [];

  const studyMut = useMutation({
    mutationFn: () =>
      api.study({
        document_ids: selectedIds,
        mode,
        difficulty,
        answer_length: answerLength,
        num_items: numItems,
      }),
    onError: (err) => showToast(err instanceof Error ? err.message : "Study generation failed", "error"),
  });

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Study Helper"
        description="Turn your documents into exam notes, practice quizzes, flashcards, and quick revision sheets."
      />

      <Card className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="fs-eyebrow text-text-muted">
            Choose Documents to Study From ({selectedIds.length} chosen)
          </div>
          {docs.length > 0 && selectedIds.length === 0 && (
            <span className="text-xs text-warning-text">Select at least 1 document below</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {docs.map((d) => {
            const checked = selectedIds.includes(d.id);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => toggle(d.id)}
                className={`max-w-full truncate rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright ${
                  checked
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

        <div className="fs-grid">
          <div className="col-span-full sm:col-span-4 lg:col-span-3">
            <label htmlFor="study-mode" className="fs-label mb-1 block text-text-muted">Output Format</label>
            <Select id="study-mode" className="w-full" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="exam_notes">Exam-Oriented Notes</option>
              <option value="mcq">Multiple Choice Questions (MCQs)</option>
              <option value="flashcards">Flashcards</option>
              <option value="short_qa">Short-Answer Questions</option>
              <option value="long_qa">Long-Answer Questions</option>
              <option value="practice_test">Practice Test</option>
              <option value="topics">Important Topics &amp; Explanations</option>
              <option value="revision">Revision Summary</option>
            </Select>
          </div>

          <div className="col-span-full sm:col-span-4 lg:col-span-3">
            <label htmlFor="study-difficulty" className="fs-label mb-1 block text-text-muted">Difficulty</label>
            <Select id="study-difficulty" className="w-full" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </Select>
          </div>

          <div className="col-span-full sm:col-span-4 lg:col-span-3">
            <label htmlFor="study-length" className="fs-label mb-1 block text-text-muted">Answer Length</label>
            <Select id="study-length" className="w-full" value={answerLength} onChange={(e) => setAnswerLength(e.target.value)}>
              <option value="short">Short</option>
              <option value="medium">Medium</option>
              <option value="detailed">Detailed</option>
            </Select>
          </div>

          <div className="col-span-full sm:col-span-4 lg:col-span-3">
            <label htmlFor="study-count" className="fs-label mb-1 block text-text-muted">Item Count (1-20)</label>
            <Input
              id="study-count"
              type="number"
              min={1}
              max={20}
              value={numItems}
              onChange={(e) => setNumItems(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
            />
          </div>
        </div>

        <div className="flex justify-start">
          <SparkWrapper disabled={selectedIds.length === 0 || studyMut.isPending}>
            <Button
              disabled={selectedIds.length === 0 || studyMut.isPending}
              loading={studyMut.isPending}
              onClick={() => studyMut.mutate()}
            >
              {!studyMut.isPending && <GraduationCap className="h-4 w-4" aria-hidden="true" />}
              Generate Study Set
            </Button>
          </SparkWrapper>
        </div>
      </Card>

      {studyMut.data && (
        <IntelligenceResultPanel
          result={studyMut.data}
          exportType="notes"
          sourceIds={selectedIds}
        />
      )}
    </div>
  );
};
