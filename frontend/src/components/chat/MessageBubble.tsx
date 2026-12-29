import React, { useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HelpCircle,
  ShieldAlert,
  User,
  XCircle,
} from "lucide-react";
import type { ChatMessage, Citation } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";
import { Badge } from "@/components/ui/primitives";

type CitStatus = "verified" | "unsupported" | "contradicted" | "not_checked";

function resolveCitationStatus(cit: Citation): CitStatus {
  if (cit.verification_status) return cit.verification_status;
  return cit.verified ? "verified" : "not_checked";
}

const CITATION_STATUS_META: Record<
  CitStatus,
  { label: string; tone: "success" | "warning" | "danger" | "neutral"; icon: React.ReactNode; chipClass: string }
> = {
  verified: {
    label: "Verified",
    tone: "success",
    icon: <CheckCircle2 className="h-3 w-3" />,
    chipClass: "border-[#22C55E]/40 text-emerald-300",
  },
  not_checked: {
    label: "Not checked",
    tone: "neutral",
    icon: <HelpCircle className="h-3 w-3" />,
    chipClass: "border-slate-600/80 text-[#94A3B8]",
  },
  unsupported: {
    label: "Unsupported",
    tone: "warning",
    icon: <AlertTriangle className="h-3 w-3" />,
    chipClass: "border-amber-500/40 text-amber-300",
  },
  contradicted: {
    label: "Contradicted",
    tone: "danger",
    icon: <XCircle className="h-3 w-3" />,
    chipClass: "border-red-500/40 text-red-300",
  },
};

interface MessageBubbleProps {
  message: ChatMessage;
  isStreaming?: boolean;
}

function formatModelBadge(modelUsed?: string | null): string | null {
  if (!modelUsed) return null;
  if (modelUsed.includes("extractive") || modelUsed.includes("error-fallback")) {
    return "Source-Matched Mode";
  }
  const [prov] = modelUsed.split(":");
  return `AI: ${prov.toUpperCase()}`;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({ message, isStreaming = false }) => {
  const isUser = message.role === "user";
  const openCitationInViewer = useAppStore((s) => s.openCitationInViewer);
  const [expandedCitations, setExpandedCitations] = useState(false);

  const citationsByTag = new Map<string, Citation>();
  for (const c of message.citations || []) {
    citationsByTag.set(c.citation_tag, c);
  }

  const renderContentWithClickableTags = (text: string) => {
    const parts = text.split(/(\[C\d+\])/g);
    return parts.map((part, idx) => {
      const cit = citationsByTag.get(part);
      if (cit) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => openCitationInViewer(cit)}
            title={`Click to open source: ${cit.citation_label}`}
            className="mx-0.5 inline-flex items-center gap-1 rounded bg-[#6366F1]/20 px-1.5 py-0.5 text-xs font-medium text-indigo-300 border border-[#6366F1]/40 hover:bg-[#6366F1]/35 transition-colors"
          >
            {part}
            <ExternalLink className="h-2.5 w-2.5" />
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const conflictNote = String(message.verification_summary?.conflict_note || "");
  const modelLabel = formatModelBadge(message.model_used);

  return (
    <div className={`flex min-w-0 gap-2.5 sm:gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6366F1]/20 text-[#6366F1] border border-[#6366F1]/30">
          <Bot className="h-4 w-4" />
        </div>
      )}

      <div
        className={`min-w-0 max-w-full sm:max-w-3xl overflow-hidden rounded-xl border px-3.5 py-3 sm:px-4 ${
          isUser
            ? "border-[#6366F1]/40 bg-[#6366F1]/15 text-[#F8FAFC]"
            : "border-slate-800/80 bg-[#141821] text-[#F8FAFC]"
        }`}
      >
        <div className="break-words whitespace-pre-wrap text-sm leading-relaxed">
          {isUser ? message.content : renderContentWithClickableTags(message.content)}
          {isStreaming && <span className="ml-1 inline-block h-4 w-1.5 animate-pulse bg-[#6366F1]" />}
        </div>

        {!isUser && conflictNote && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-300">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{conflictNote}</span>
          </div>
        )}

        {!isUser && message.citations && message.citations.length > 0 && (() => {
          const statusCounts: Record<CitStatus, number> = {
            verified: 0,
            not_checked: 0,
            unsupported: 0,
            contradicted: 0,
          };
          for (const cit of message.citations) {
            statusCounts[resolveCitationStatus(cit)] += 1;
          }
          return (
          <div className="mt-3 border-t border-slate-800/80 pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(["verified", "contradicted", "unsupported", "not_checked"] as const)
                  .filter((st) => statusCounts[st] > 0)
                  .map((st) => {
                    const meta = CITATION_STATUS_META[st];
                    return (
                      <Badge key={st} tone={meta.tone}>
                        {meta.icon}
                        {statusCounts[st]} {meta.label.toLowerCase()}
                      </Badge>
                    );
                  })}
                {modelLabel && <Badge tone="neutral">{modelLabel}</Badge>}
              </div>
              <button
                type="button"
                onClick={() => setExpandedCitations((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                {expandedCitations ? (
                  <>
                    Hide Quotes <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    View Supporting Quotes <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {message.citations.map((cit) => {
                const st = resolveCitationStatus(cit);
                const meta = CITATION_STATUS_META[st];
                return (
                  <button
                    key={`${cit.chunk_id}-${cit.citation_tag}`}
                    type="button"
                    onClick={() => openCitationInViewer(cit)}
                    title={cit.verification_reason || meta.label}
                    className={`inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md border bg-[#1B2230] px-2.5 py-1 text-xs text-[#F8FAFC] hover:border-[#6366F1] transition-colors ${meta.chipClass}`}
                  >
                    <span className="shrink-0 font-semibold text-indigo-300">{cit.citation_tag}</span>
                    <span className="truncate text-[#94A3B8]">{cit.citation_label}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium">
                      {meta.icon}
                      {meta.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {expandedCitations && (
              <div className="mt-3 space-y-2">
                {message.citations.map((cit) => {
                  const st = resolveCitationStatus(cit);
                  const meta = CITATION_STATUS_META[st];
                  return (
                    <button
                      key={`exp-${cit.chunk_id}-${cit.citation_tag}`}
                      type="button"
                      onClick={() => openCitationInViewer(cit)}
                      className="w-full text-left rounded-lg border border-slate-800 bg-[#0B0D12] p-3 text-xs hover:border-[#6366F1]/60 focus:outline-none focus:ring-2 focus:ring-[#6366F1]/50 transition-colors"
                    >
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-indigo-300 font-medium">
                        <span className="break-words">
                          {cit.citation_tag} {cit.citation_label}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge tone={meta.tone}>
                            {meta.icon}
                            {meta.label}
                          </Badge>
                          <span className="text-[#94A3B8]">{Math.round(cit.confidence * 100)}% retrieval</span>
                        </div>
                      </div>
                      {cit.verification_reason && (
                        <p className="mb-1 text-[11px] text-[#94A3B8]">{cit.verification_reason}</p>
                      )}
                      <p className="text-[#94A3B8] leading-relaxed break-words">"{cit.quoted_passage}"</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          );
        })()}
      </div>

      {isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1B2230] text-[#94A3B8] border border-slate-700">
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
};
