import React from "react";
import {
  BookOpen,
  CheckCircle2,
  FileCheck2,
  GitCompare,
  GraduationCap,
  Layers,
  MessageSquareText,
} from "lucide-react";
import { BentoCard, BentoGrid } from "@/components/ui/BentoGrid";
import { MotionReveal } from "@/components/ui/MotionReveal";
import { Text3DFlip } from "@/components/ui/Text3DFlip";

interface CapabilitiesBentoSectionProps {
  onTryClick: () => void;
}

const ChatPreview: React.FC = () => (
  <div className="flex h-full flex-col justify-center gap-2">
    <div className="ml-auto max-w-[80%] rounded-lg rounded-tr-sm border border-subtle bg-surface-elevated px-3 py-1.5 text-xs text-text-primary transition-transform duration-[var(--fs-duration-base)] group-hover:-translate-y-0.5">
      What drove Q3 operating margin expansion?
    </div>
    <div className="w-full space-y-1.5 rounded-lg rounded-tl-sm border border-brand/25 bg-surface px-3 py-2 text-xs leading-snug text-text-secondary transition-transform duration-[var(--fs-duration-base)] group-hover:translate-y-0.5">
      <p>
        Operating margin rose <span className="font-semibold text-text-primary">240 bps YoY</span> from lower cloud compute spend and higher APAC renewals{" "}
        <span className="inline-flex items-center rounded border border-insight/40 bg-insight/15 px-1 py-0 text-[10px] font-semibold text-insight">
          [C1]
        </span>
        <span className="ml-1 inline-block h-3 w-1 animate-pulse rounded-sm bg-brand-bright align-middle" />
      </p>
      <div className="flex items-center gap-2 text-[11px] text-text-muted">
        <span className="inline-flex items-center gap-1 text-success-text">
          <CheckCircle2 className="h-3 w-3" />
          Verified quote
        </span>
        <span className="truncate">Q3_Financial_Review.pdf · p. 11</span>
      </div>
    </div>
  </div>
);

const RagPipelinePreview: React.FC = () => (
  <div className="flex h-full flex-col justify-center gap-1.5">
    {[
      { step: "01", label: "Indexed Chunks", detail: "PDF · DOCX · XLSX · OCR" },
      { step: "02", label: "Hybrid Search", detail: "Semantic + keyword" },
      { step: "03", label: "Grounded Answer", detail: "Verified source match" },
    ].map((item, idx) => (
      <div
        key={item.step}
        style={{ transitionDelay: `${idx * 35}ms` }}
        className="flex items-center gap-2.5 rounded-md border border-subtle bg-surface px-2.5 py-1 transition-colors duration-[var(--fs-duration-base)] group-hover:border-brand/35"
      >
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-brand/15 text-[10px] font-semibold text-brand-bright tabular-nums">
          {item.step}
        </span>
        <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
          <span className="truncate text-xs font-medium text-text-primary">{item.label}</span>
          <span className="hidden truncate text-[10px] text-text-muted xl:inline">{item.detail}</span>
        </div>
      </div>
    ))}
  </div>
);

const CitationsPreview: React.FC = () => (
  <div className="flex h-full flex-col justify-center">
    <div className="rounded-lg border border-insight/35 bg-surface p-2.5 transition-transform duration-[var(--fs-duration-base)] group-hover:-translate-y-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded border border-insight/40 bg-insight/15 px-1.5 py-0.5 text-[10px] font-semibold text-insight">
          [C1] · p. 4
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-success-text">
          <CheckCircle2 className="h-3 w-3" />
          Verified
        </span>
      </div>
      <blockquote className="mt-1.5 border-l-2 border-brand/60 pl-2 text-xs italic leading-snug text-text-secondary">
        “Total revenue reached $42.6M (+18.4% YoY), exceeding guidance.”
      </blockquote>
      <div className="mt-1 truncate text-[10px] text-text-muted">Q3_Financial_Review.pdf</div>
    </div>
  </div>
);

const SummaryPreview: React.FC = () => (
  <div className="grid h-full grid-cols-1 items-center gap-2.5 sm:grid-cols-5">
    <div className="space-y-1.5 rounded-lg border border-subtle bg-surface p-2.5 sm:col-span-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
        Source · 28 pages
      </div>
      <div className="space-y-1.5">
        <div className="h-1.5 w-full rounded-full bg-surface-subtle" />
        <div className="h-1.5 w-11/12 rounded-full bg-surface-subtle" />
        <div className="h-1.5 w-4/5 rounded-full bg-brand/30 transition-all duration-[var(--fs-duration-slow)] group-hover:w-full" />
        <div className="h-1.5 w-full rounded-full bg-surface-subtle" />
        <div className="h-1.5 w-3/4 rounded-full bg-surface-subtle" />
      </div>
    </div>
    <div className="space-y-1 rounded-lg border border-brand/30 bg-surface p-2.5 sm:col-span-3">
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-brand-bright">
        <span>Executive Summary</span>
        <span>3 bullets</span>
      </div>
      {[
        "Revenue grew 18.4% YoY with record retention.",
        "Operating margin rose 240 bps after optimization.",
        "Risk: FX headwinds noted for Q4 EMEA deals.",
      ].map((bullet) => (
        <div key={bullet} className="flex items-start gap-1.5 text-[11px] leading-snug text-text-secondary">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-bright" />
          <span className="truncate">{bullet}</span>
        </div>
      ))}
    </div>
  </div>
);

const StudyPreview: React.FC = () => (
  <div className="relative flex h-full items-center justify-center">
    <div className="absolute w-[88%] translate-y-1.5 rotate-2 rounded-lg border border-subtle bg-surface-subtle/60 p-2.5 opacity-65 transition-transform duration-[var(--fs-duration-base)] group-hover:translate-x-1.5 group-hover:rotate-4">
      <div className="h-1.5 w-12 rounded-full bg-text-muted/30" />
      <div className="mt-1.5 h-1.5 w-full rounded-full bg-text-muted/20" />
    </div>
    <div className="relative z-10 w-[94%] rounded-lg border border-brand/35 bg-surface p-2.5 shadow-card transition-transform duration-[var(--fs-duration-base)] group-hover:-translate-y-0.5">
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-semibold uppercase tracking-wider text-brand-bright">Flashcard · Q1</span>
        <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-text-muted">Quiz</span>
      </div>
      <p className="mt-1 text-xs font-medium leading-snug text-text-primary">
        Password rotation interval in the Security Guide?
      </p>
      <div className="mt-1.5 rounded border border-subtle bg-canvas/80 px-2 py-1 text-[11px] text-success-text">
        Every 90 days [C2]
      </div>
    </div>
  </div>
);

const ComparisonPreview: React.FC = () => (
  <div className="grid h-full grid-cols-1 items-center gap-2.5 sm:grid-cols-2">
    <div className="space-y-1.5 rounded-lg border border-subtle bg-surface p-2.5 transition-transform duration-[var(--fs-duration-base)] group-hover:-translate-x-0.5">
      <div className="flex items-center justify-between text-[11px] font-medium text-text-secondary">
        <span className="truncate">Policy_v2024.pdf</span>
        <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[10px] text-brand-bright">Match</span>
      </div>
      <div className="rounded border border-brand/25 bg-brand/10 px-2 py-1 text-[11px] text-text-secondary">
        Full-disk encryption on all laptops.
      </div>
      <div className="rounded border border-insight/35 bg-insight/10 px-2 py-1 text-[11px] text-insight">
        Remote work: up to 2 days / week.
      </div>
    </div>
    <div className="space-y-1.5 rounded-lg border border-subtle bg-surface p-2.5 transition-transform duration-[var(--fs-duration-base)] group-hover:translate-x-0.5">
      <div className="flex items-center justify-between text-[11px] font-medium text-text-secondary">
        <span className="truncate">Policy_v2025.pdf</span>
        <span className="rounded bg-insight/15 px-1.5 py-0.5 text-[10px] text-insight">Diff</span>
      </div>
      <div className="rounded border border-brand/25 bg-brand/10 px-2 py-1 text-[11px] text-text-secondary">
        Full-disk encryption on all laptops.
      </div>
      <div className="rounded border border-insight/35 bg-insight/10 px-2 py-1 text-[11px] text-insight">
        Remote work: up to 3 days / week.
      </div>
    </div>
  </div>
);

/**
 * Showcases FileSaathi's real AI capabilities on the unauthenticated landing/auth
 * screen using clearly labeled illustrative previews inside a Magic UI Bento Grid.
 */
export const CapabilitiesBentoSection: React.FC<CapabilitiesBentoSectionProps> = ({
  onTryClick,
}) => (
  <section
    aria-labelledby="capabilities-bento-heading"
    className="mt-10 border-t border-subtle/80 pt-8 pb-4 lg:mt-12 lg:pt-10"
  >
    <MotionReveal distance={14} duration={0.34}>
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="fs-eyebrow text-brand-bright">Capabilities</p>
          <h2 id="capabilities-bento-heading" className="fs-h1 mt-2 font-semibold text-text-primary">
            <Text3DFlip>Everything you need to understand documents</Text3DFlip>
          </h2>
          <p className="fs-small mt-2 text-text-muted">
            Built-in tools for grounded Q&amp;A, verification, comparison, summarization, and study. Visual cards below are illustrative previews.
          </p>
        </div>
      </div>

      <BentoGrid>
        <BentoCard
          structured
          className="lg:col-span-2"
          Icon={MessageSquareText}
          name="AI-Powered Document Q&A"
          description="Ask follow-up questions across one or many files and inspect exact supporting passages inline."
          badge="Illustrative preview"
          cta="Sign in to ask AI"
          onAction={onTryClick}
          background={<ChatPreview />}
        />

        <BentoCard
          structured
          className="lg:col-span-1"
          Icon={Layers}
          name="Retrieval-Augmented Generation"
          description="Hybrid semantic and keyword search finds the right document chunks before generating an answer."
          badge="Preview"
          cta="Explore RAG"
          onAction={onTryClick}
          background={<RagPipelinePreview />}
        />

        <BentoCard
          structured
          className="lg:col-span-1"
          Icon={FileCheck2}
          name="Source Citations & Proof"
          description="Trace every claim back to its file name, page number, and verified quoted passage."
          badge="Preview"
          spotlightColor="rgba(251, 191, 36, 0.16)"
          cta="Verify citations"
          onAction={onTryClick}
          background={<CitationsPreview />}
        />

        <BentoCard
          structured
          className="lg:col-span-2"
          Icon={BookOpen}
          name="Document Summarization"
          description="Generate executive, short, detailed, or chapter-wise summaries and extract dates, numbers, and entities."
          badge="Illustrative preview"
          cta="Try summarizer"
          onAction={onTryClick}
          background={<SummaryPreview />}
        />

        <BentoCard
          structured
          className="lg:col-span-1"
          Icon={GraduationCap}
          name="Study Assistant"
          description="Turn dense notes and textbooks into exam summaries, MCQs, flashcards, and practice tests."
          badge="Preview"
          cta="Open study helper"
          onAction={onTryClick}
          background={<StudyPreview />}
        />

        <BentoCard
          structured
          className="lg:col-span-2"
          Icon={GitCompare}
          name="Document Comparison"
          description="Spot agreements, policy changes, and conflicting figures side by side across multiple uploads."
          badge="Illustrative preview"
          cta="Compare files"
          onAction={onTryClick}
          background={<ComparisonPreview />}
        />
      </BentoGrid>
    </MotionReveal>
  </section>
);
