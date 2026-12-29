import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ExternalLink, HelpCircle, XCircle } from "lucide-react";
import { api, resolveApiUrl } from "@/lib/api";
import type { Citation, IntelligenceResponse } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Card } from "@/components/ui/primitives";
import AnimatedContent from "@/components/reactbits/AnimatedContent";

type CitStatus = "verified" | "unsupported" | "contradicted" | "not_checked";

function resolveCitStatus(cit: Citation): CitStatus {
  if (cit.verification_status) return cit.verification_status;
  return cit.verified ? "verified" : "not_checked";
}

const CIT_STATUS_META: Record<
  CitStatus,
  { label: string; tone: "success" | "warning" | "danger" | "neutral"; icon: React.ReactNode }
> = {
  verified: { label: "Verified", tone: "success", icon: <CheckCircle2 className="h-3 w-3" /> },
  not_checked: { label: "Not checked", tone: "neutral", icon: <HelpCircle className="h-3 w-3" /> },
  unsupported: { label: "Unsupported", tone: "warning", icon: <AlertTriangle className="h-3 w-3" /> },
  contradicted: { label: "Contradicted", tone: "danger", icon: <XCircle className="h-3 w-3" /> },
};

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
      return (
        <button
          key={i}
          type="button"
          onClick={() => openCitationInViewer(cit)}
          className="mx-0.5 inline-flex items-center gap-1 rounded bg-[#6366F1]/20 px-1.5 py-0.5 text-xs font-medium text-indigo-300 border border-[#6366F1]/40 hover:bg-[#6366F1]/35"
        >
          {part}
          <ExternalLink className="h-2.5 w-2.5" />
        </button>
      );
    });
  };

  return (
    <AnimatedContent trigger="mount" distance={16} duration={0.4}>
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <h3 className="text-base font-semibold text-[#F8FAFC]">{result.title}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge tone="accent">{result.mode}</Badge>
              <Badge tone="neutral">{result.model_used}</Badge>
              {result.citations.length > 0 && (() => {
                const counts: Record<CitStatus, number> = {
                  verified: 0,
                  not_checked: 0,
                  unsupported: 0,
                  contradicted: 0,
                };
                for (const c of result.citations) counts[resolveCitStatus(c)] += 1;
                return (["verified", "contradicted", "unsupported", "not_checked"] as const)
                  .filter((st) => counts[st] > 0)
                  .map((st) => (
                    <Badge key={st} tone={CIT_STATUS_META[st].tone}>
                      {CIT_STATUS_META[st].icon}
                      {counts[st]} {CIT_STATUS_META[st].label.toLowerCase()}
                    </Badge>
                  ));
              })()}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["pdf", "docx", "md", "txt", "csv", "xlsx"] as const).map((fmt) => (
              <Button
                key={fmt}
                size="sm"
                variant="secondary"
                disabled={exporting !== null}
                onClick={() => void handleExport(fmt)}
              >
                <Download className="h-3 w-3" />
                {fmt.toUpperCase()}
              </Button>
            ))}
          </div>
        </div>

        <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#F8FAFC]">
          {renderWithCitations(result.content)}
        </div>

        {result.citations.length > 0 && (
          <div className="border-t border-slate-800/80 pt-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
              Supporting Source Quotes (Click to Open)
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {result.citations.map((cit) => {
                const st = resolveCitStatus(cit);
                const meta = CIT_STATUS_META[st];
                return (
                  <button
                    key={`${cit.chunk_id}-${cit.citation_tag}`}
                    type="button"
                    onClick={() => openCitationInViewer(cit)}
                    className="w-full rounded-xl border border-slate-800/80 bg-[#0B0D12] p-3 text-left text-xs hover:border-[#6366F1]/60 focus:outline-none focus:ring-2 focus:ring-[#6366F1]/50 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-indigo-300">
                        {cit.citation_tag} {cit.citation_label}
                      </span>
                      <Badge tone={meta.tone}>
                        {meta.icon}
                        {meta.label}
                      </Badge>
                    </div>
                    {cit.verification_reason && (
                      <p className="mt-1 text-[11px] text-[#94A3B8]">{cit.verification_reason}</p>
                    )}
                    <p className="mt-1 line-clamp-2 text-[#94A3B8]">"{cit.quoted_passage}"</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Card>
    </AnimatedContent>
  );
};
