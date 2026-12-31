import React from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, HelpCircle, XCircle } from "lucide-react";
import type { Citation } from "@/lib/types";
import {
  CITATION_STATUS_ORDER,
  countCitationStatuses,
  resolveCitationStatus,
  type CitationStatus,
} from "@/lib/citations";
import { cn } from "@/lib/utils";
import { Badge, type BadgeTone } from "@/components/ui/primitives";

const STATUS_META: Record<
  CitationStatus,
  { label: string; tone: BadgeTone; icon: React.ReactNode; chipBorder: string; textClass: string }
> = {
  verified: {
    label: "Verified",
    tone: "success",
    icon: <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />,
    chipBorder: "border-success/40 hover:border-brand-bright",
    textClass: "text-success-text",
  },
  not_checked: {
    label: "Not checked",
    tone: "neutral",
    icon: <HelpCircle className="h-3 w-3 shrink-0" aria-hidden="true" />,
    chipBorder: "border-strong hover:border-brand-bright",
    textClass: "text-text-muted",
  },
  unsupported: {
    label: "Unsupported",
    tone: "warning",
    icon: <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />,
    chipBorder: "border-warning/45 hover:border-warning",
    textClass: "text-warning-text",
  },
  contradicted: {
    label: "Contradicted",
    tone: "danger",
    icon: <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />,
    chipBorder: "border-danger/45 hover:border-danger",
    textClass: "text-danger-text",
  },
};

export const VerificationBadge: React.FC<{
  status: CitationStatus;
  count?: number;
  className?: string;
}> = ({ status, count, className }) => {
  const meta = STATUS_META[status];
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.icon}
      {typeof count === "number" ? `${count} ${meta.label.toLowerCase()}` : meta.label}
    </Badge>
  );
};

export const VerificationSummaryBar: React.FC<{
  citations: Citation[];
  className?: string;
}> = ({ citations, className }) => {
  if (citations.length === 0) return null;
  const counts = countCitationStatuses(citations);
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {CITATION_STATUS_ORDER.filter((st) => counts[st] > 0).map((st) => (
        <VerificationBadge key={st} status={st} count={counts[st]} />
      ))}
    </div>
  );
};

/** Inline clickable `[C#]` tag that opens the citation inside the viewer. */
export const CitationTag: React.FC<{
  citation: Citation;
  onOpen: (citation: Citation) => void;
  className?: string;
}> = ({ citation, onOpen, className }) => (
  <button
    type="button"
    onClick={() => onOpen(citation)}
    title={`Open source: ${citation.citation_label}`}
    aria-label={`Citation ${citation.citation_tag}: ${citation.citation_label}`}
    className={cn(
      "group fs-press mx-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded border border-insight/40 bg-insight/15 px-1.5 py-0.5 text-xs font-medium text-insight",
      "hover:bg-insight/25 hover:border-insight/70",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright focus-visible:ring-offset-1 focus-visible:ring-offset-canvas",
      className
    )}
  >
    {citation.citation_tag}
    <ExternalLink className="fs-ext-shift h-2.5 w-2.5 shrink-0" aria-hidden="true" />
  </button>
);

/** Compact source chip used beneath assistant messages. */
export const CitationChip: React.FC<{
  citation: Citation;
  onOpen: (citation: Citation) => void;
}> = ({ citation, onOpen }) => {
  const status = resolveCitationStatus(citation);
  const meta = STATUS_META[status];
  return (
    <button
      type="button"
      onClick={() => onOpen(citation)}
      title={citation.verification_reason || meta.label}
      className={cn(
        "fs-press inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md border bg-surface-elevated px-2.5 py-1 text-xs text-text-primary hover:bg-surface-hover",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright",
        meta.chipBorder
      )}
    >
      <span className="shrink-0 font-semibold text-insight">{citation.citation_tag}</span>
      <span className="truncate text-text-secondary">{citation.citation_label}</span>
      <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium", meta.textClass)}>
        {meta.icon}
        {meta.label}
      </span>
    </button>
  );
};

/** Expanded clickable source quote card preserving click-to-viewer behavior. */
export const SourceQuoteCard: React.FC<{
  citation: Citation;
  onOpen: (citation: Citation) => void;
  showConfidence?: boolean;
  className?: string;
}> = ({ citation, onOpen, showConfidence = false, className }) => {
  const status = resolveCitationStatus(citation);
  return (
    <button
      type="button"
      onClick={() => onOpen(citation)}
      className={cn(
        "fs-press w-full rounded-xl border border-subtle bg-canvas p-3 text-left text-xs",
        "hover:border-brand/55 hover:bg-surface-hover/70",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="break-words font-medium text-brand-bright">
          <span className="mr-1 font-semibold text-insight">{citation.citation_tag}</span>
          {citation.citation_label}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <VerificationBadge status={status} />
          {showConfidence && (
            <span className="text-text-muted tabular-nums">
              {Math.round(citation.confidence * 100)}% retrieval
            </span>
          )}
        </div>
      </div>
      {citation.verification_reason && (
        <p className="mt-1.5 text-xs text-text-secondary">{citation.verification_reason}</p>
      )}
      <p className="mt-1.5 break-words leading-relaxed text-text-muted">
        &ldquo;{citation.quoted_passage}&rdquo;
      </p>
    </button>
  );
};
