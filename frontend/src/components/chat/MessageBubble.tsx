import React, { useEffect, useRef, useState } from "react";
import { Bot, Check, ChevronDown, ChevronUp, Copy, ShieldAlert, User } from "lucide-react";
import type { ChatMessage, Citation } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";
import { Badge } from "@/components/ui/primitives";
import {
  CitationChip,
  CitationTag,
  SourceQuoteCard,
  VerificationSummaryBar,
} from "@/components/citations/CitationComponents";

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
  const showToast = useAppStore((s) => s.showToast);
  const [expandedCitations, setExpandedCitations] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message.content);
      } else {
        const ta = document.createElement("textarea");
        ta.value = message.content;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("Copy command failed");
      }
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Could not copy answer to clipboard.", "error");
    }
  };

  const citationsByTag = new Map<string, Citation>();
  for (const c of message.citations || []) {
    citationsByTag.set(c.citation_tag, c);
  }

  const renderContentWithClickableTags = (text: string) => {
    // Capture optional trailing punctuation so it never wraps orphaned onto a new line
    const parts = text.split(/(\[C\d+\][.,;:!?]?)/g);
    return parts.map((part, idx) => {
      const match = part.match(/^(\[C\d+\])([.,;:!?]?)$/);
      if (match) {
        const [, tag, punct] = match;
        const cit = citationsByTag.get(tag);
        if (cit) {
          return (
            <span key={idx} className="inline-flex items-baseline whitespace-nowrap">
              <CitationTag citation={cit} onOpen={openCitationInViewer} />
              {punct}
            </span>
          );
        }
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const conflictNote = String(message.verification_summary?.conflict_note || "");
  const modelLabel = formatModelBadge(message.model_used);
  const hasCitations = Boolean(message.citations && message.citations.length > 0);

  return (
    <div className={`flex min-w-0 gap-2.5 sm:gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <div
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand/35 bg-brand/15 text-brand-bright"
        >
          <Bot className="h-4 w-4" />
        </div>
      )}

      <div
        className={`min-w-0 max-w-full overflow-hidden rounded-xl border px-4 py-3 sm:max-w-3xl sm:px-5 sm:py-3.5 ${
          isUser
            ? "border-brand/35 bg-surface-elevated text-text-primary"
            : "border-subtle bg-surface text-text-primary"
        }`}
      >
        <div className="fs-prose break-words whitespace-pre-wrap">
          {isUser ? message.content : renderContentWithClickableTags(message.content)}
          {isStreaming && (
            <span
              aria-hidden="true"
              className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-brand-bright align-middle"
            />
          )}
        </div>

        {!isUser && conflictNote && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 p-3 text-xs text-warning-text">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{conflictNote}</span>
          </div>
        )}

        {!isUser && !isStreaming && (
          <div className={`mt-3 ${hasCitations ? "border-t border-subtle pt-3" : "flex justify-end"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {hasCitations && <VerificationSummaryBar citations={message.citations} />}
                {modelLabel && <Badge tone="neutral">{modelLabel}</Badge>}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  aria-label={copied ? "Answer copied" : "Copy answer"}
                  className="fs-press inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-text-muted hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                      <span role="status" className="text-success-text">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>

                {hasCitations && (
                  <button
                    type="button"
                    aria-expanded={expandedCitations}
                    onClick={() => setExpandedCitations((v) => !v)}
                    className="fs-press inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-text-muted hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                  >
                    {expandedCitations ? (
                      <>
                        Hide Quotes <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        View Supporting Quotes <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {hasCitations && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {message.citations.map((cit) => (
                  <CitationChip
                    key={`${cit.chunk_id}-${cit.citation_tag}`}
                    citation={cit}
                    onOpen={openCitationInViewer}
                  />
                ))}
              </div>
            )}

            {hasCitations && expandedCitations && (
              <div className="mt-3 space-y-2">
                {message.citations.map((cit) => (
                  <SourceQuoteCard
                    key={`exp-${cit.chunk_id}-${cit.citation_tag}`}
                    citation={cit}
                    onOpen={openCitationInViewer}
                    showConfidence
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {isUser && (
        <div
          aria-hidden="true"
          className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-strong bg-surface-subtle text-text-secondary sm:flex"
        >
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
};
