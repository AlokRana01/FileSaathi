import React, { useState } from "react";
import { Download } from "lucide-react";
import { api, resolveApiUrl } from "@/lib/api";
import type { IntelligenceResponse } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { MotionReveal } from "@/components/ui/MotionReveal";
import {
  CitationTag,
  SourceQuoteCard,
  VerificationSummaryBar,
} from "@/components/citations/CitationComponents";

interface IntelligenceResultPanelProps {
  result: IntelligenceResponse;
  exportType: string;
  sourceIds: string[];
}

export const IntelligenceResultPanel: React.FC<IntelligenceResultPanelProps> = ({
  result,
  exportType,
  sourceIds,
}) => {
  const openCitationInViewer = useAppStore((s) => s.openCitationInViewer);
  const showToast = useAppStore((s) => s.showToast);
  const [exporting, setExporting] = useState<string | null>(null);

  const citationsByTag = new Map(result.citations.map((c) => [c.citation_tag, c]));

  const handleExport = async (format: "pdf" | "docx" | "md" | "txt" | "csv" | "xlsx") => {
    setExporting(format);
    try {
      const tables = Array.isArray(result.structured_data?.tables)
        ? (result.structured_data.tables as Array<Record<string, unknown>>)
        : [];
      const rec = await api.generateExport({
        title: result.title,
        export_type: exportType,
        format,
        content: result.content,
        citations: result.citations,
        tables,
        source_ids: sourceIds,
      });
      window.open(resolveApiUrl(rec.download_url), "_blank", "noopener,noreferrer");
      showToast(`Exported ${format.toUpperCase()} successfully.`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Export failed", "error");
    } finally {
      setExporting(null);
    }
  };

  const renderWithCitations = (text: string) => {
    const parts = text.split(/(\[C\d+\])/g);
    return parts.map((part, i) => {
      const cit = citationsByTag.get(part);
      if (!cit) return <React.Fragment key={i}>{part}</React.Fragment>;
      return <CitationTag key={i} citation={cit} onOpen={openCitationInViewer} />;
    });
  };

  return (
    <MotionReveal distance={12} duration={0.26}>
      <Card className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-subtle pb-4">
          <div>
            <h3 className="fs-h3 text-text-primary">{result.title}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone="accent">{result.mode}</Badge>
              <Badge tone="neutral">{result.model_used}</Badge>
              <VerificationSummaryBar citations={result.citations} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["pdf", "docx", "md", "txt", "csv", "xlsx"] as const).map((fmt) => (
              <Button
                key={fmt}
                size="sm"
                variant="secondary"
                disabled={exporting !== null}
                loading={exporting === fmt}
                onClick={() => void handleExport(fmt)}
              >
                {exporting !== fmt && <Download className="h-3 w-3" aria-hidden="true" />}
                {fmt.toUpperCase()}
              </Button>
            ))}
          </div>
        </div>

        <div className="fs-prose max-w-3xl whitespace-pre-wrap text-text-primary">
          {renderWithCitations(result.content)}
        </div>

        {result.citations.length > 0 && (
          <div className="border-t border-subtle pt-4">
            <div className="fs-eyebrow mb-2 text-text-muted">
              Supporting Source Quotes (Click to Open)
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {result.citations.map((cit) => (
                <SourceQuoteCard
                  key={`${cit.chunk_id}-${cit.citation_tag}`}
                  citation={cit}
                  onOpen={openCitationInViewer}
                />
              ))}
            </div>
          </div>
        )}
      </Card>
    </MotionReveal>
  );
};
