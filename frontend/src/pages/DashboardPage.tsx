import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  FolderOpen,
  GitCompare,
  GraduationCap,
  HardDrive,
  HelpCircle,
  Layers,
  LayoutList,
  MessageSquareText,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { invalidateDocumentQueries } from "@/lib/queries";
import { persistOnboardingDismissed, readOnboardingDismissed } from "@/lib/storage";
import { formatBytes, formatDate } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { Card, Badge, Button, PageHeader, SparkWrapper } from "@/components/ui/primitives";
import { BentoCard } from "@/components/ui/BentoGrid";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { MotionReveal } from "@/components/ui/MotionReveal";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { UploadZone } from "@/components/documents/UploadZone";
import { DocumentTable } from "@/components/documents/DocumentTable";
import CountUp from "@/components/reactbits/CountUp";

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const showToast = useAppStore((s) => s.showToast);
  const user = useAppStore((s) => s.user);
  const setActiveConversationId = useAppStore((s) => s.setActiveConversationId);

  const [dismissedGuide, setDismissedGuide] = useState<boolean>(() => readOnboardingDismissed());
  const [forceShowGuide, setForceShowGuide] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["dashboard"],
    queryFn: api.getDashboard,
    refetchInterval: (query) =>
      (query.state.data?.stats?.processing_documents ?? 0) > 0 ? 4000 : false,
  });

  const reindexMut = useMutation({
    mutationFn: (id: string) => api.reindexDocument(id),
    onSuccess: () => {
      showToast("Refreshing document sections now.", "info");
      invalidateDocumentQueries(qc);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : "Could not refresh document.", "error");
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.deleteDocument(id),
    onSuccess: () => {
      showToast("Document removed cleanly.", "success");
      invalidateDocumentQueries(qc);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : "Could not remove document.", "error");
    },
  });

  const handleLoadSamples = async () => {
    setLoadingSample(true);
    try {
      const samplePolicy = new File(
        [
          "# Company Workplace & Security Guide\n\n" +
            "## Working Hours & Remote Policy\n" +
            "Full-time team members have flexible core hours from 10:00 AM to 4:00 PM and up to 3 remote work days per week.\n\n" +
            "## Equipment & Password Rules\n" +
            "Every company laptop uses full-disk encryption, and account passwords must be updated every 90 days.\n",
        ],
        "Company_Workplace_Guide.md",
        { type: "text/markdown" }
      );
      const sampleSales = new File(
        [
          "Quarter,Region,Customers,Revenue_USD\n" +
            "Q1 2025,North America,120,420000\n" +
            "Q2 2025,Europe,145,510000\n" +
            "Q3 2025,Asia Pacific,165,585000\n",
        ],
        "Quarterly_Sales_Sample.csv",
        { type: "text/csv" }
      );
      await api.uploadDocuments([samplePolicy, sampleSales]);
      showToast("Sample documents added! They will be ready in a moment.", "success");
      invalidateDocumentQueries(qc);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not load sample documents", "error");
    } finally {
      setLoadingSample(false);
    }
  };

  const stats = data?.stats;
  const showOnboarding = forceShowGuide || (!dismissedGuide && !isLoading && !isError && (stats?.total_documents ?? 0) === 0);
  const latestConv = data?.recent_conversations?.[0];

  const statusBreakdown = [
    { label: "Ready", shortLabel: "Ready", value: stats?.indexed_documents ?? 0, icon: CheckCircle2, color: "text-success-text", bg: "bg-success/10 border-success/30" },
    { label: "Preparing", shortLabel: "Preparing", value: stats?.processing_documents ?? 0, icon: Clock, color: "text-warning-text", bg: "bg-warning/10 border-warning/30" },
    { label: "Needs Review", shortLabel: "Review", value: stats?.failed_documents ?? 0, icon: AlertTriangle, color: "text-danger-text", bg: "bg-danger/10 border-danger/30" },
  ];

  const activityItems = [
    ...(data?.recent_conversations ?? []).slice(0, 3).map((conv) => ({
      id: `conv-${conv.id}`,
      kind: "chat" as const,
      title: conv.title,
      meta: `${conv.document_ids.length > 0 ? `${conv.document_ids.length} selected file(s)` : "All ready files"} · ${formatDate(conv.updated_at)}`,
      badge: "Chat",
      tone: "accent" as const,
      onClick: () => {
        setActiveConversationId(conv.id);
        navigate("/chat");
      },
    })),
    ...(data?.recent_documents ?? []).slice(0, 3).map((doc) => ({
      id: `doc-${doc.id}`,
      kind: "doc" as const,
      title: doc.filename,
      meta: `${doc.file_type.toUpperCase()} · ${formatDate(doc.updated_at)}`,
      badge: doc.status === "indexed" ? "Ready" : doc.status === "processing" ? "Preparing" : "Review",
      tone: doc.status === "indexed" ? ("success" as const) : doc.status === "processing" ? ("warning" as const) : ("danger" as const),
      onClick: () => navigate(`/viewer/${doc.id}`),
    })),
  ].slice(0, 5);

  const intelligenceTools = [
    { label: "Summarizer", desc: "Briefs & key points", path: "/summarizer", icon: BookOpen },
    { label: "Compare", desc: "Diff multiple files", path: "/compare", icon: GitCompare },
    { label: "Study Helper", desc: "Notes, MCQs & cards", path: "/study", icon: GraduationCap },
    { label: "Analytics", desc: "Keywords & entities", path: "/analytics", icon: BarChart3 },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Your Document Workspace"
        description="Add files, check readiness, and ask plain-English questions backed by exact source pages."
        actions={
          <>
            {!showOnboarding && (
              <Button size="sm" variant="ghost" onClick={() => setForceShowGuide(true)}>
                <HelpCircle className="h-4 w-4" aria-hidden="true" />
                Quick Guide
              </Button>
            )}
            <SparkWrapper>
              <Button size="lg" onClick={() => navigate("/chat")}>
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                Ask AI
              </Button>
            </SparkWrapper>
          </>
        }
      />

      {isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger-text"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error instanceof Error ? error.message : "Could not load your dashboard overview."}</span>
          </span>
          <Button size="sm" variant="secondary" onClick={() => void refetch()}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {/* Bento Row 1: Welcome / Workspace Overview (8 col) + Total Uploaded Documents KPI (4 col) */}
      <MotionReveal distance={12} duration={0.32}>
        <div className="fs-grid items-stretch gap-4">
          <BentoCard
            Icon={UploadCloud}
            name={user?.display_name ? `Welcome back, ${user.display_name.split(" ")[0]}` : "Workspace Overview"}
            description="Drop documents below to index them for cited search, summaries, and comparisons."
            className="col-span-full lg:col-span-8"
          >
            <div className="flex flex-1 flex-col justify-center gap-3">
              <UploadZone compact />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-text-muted">
                <span>Supported: PDF, Word, Excel, CSV, PowerPoint, HTML, Markdown &amp; Scanned Images</span>
                <span className="hidden text-subtle sm:inline">•</span>
                <span>Up to 50 MB per file</span>
              </div>
            </div>

            {showOnboarding && (
              <div className="mt-4 space-y-3 rounded-lg border border-brand/30 bg-surface-elevated/80 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0 text-insight" aria-hidden="true" />
                    <span className="fs-label font-semibold text-text-primary">Quick Start — 3 simple steps</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss welcome guide"
                    onClick={() => {
                      persistOnboardingDismissed();
                      setDismissedGuide(true);
                      setForceShowGuide(false);
                    }}
                    className="rounded-md p-1 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {[
                    { step: "1", title: "Add your files", desc: "PDFs, Word, Excel, slides, or scans." },
                    { step: "2", title: "Ask or summarize", desc: "Chat, compare, or make study cards." },
                    { step: "3", title: "Verify every fact", desc: "Click [C1] badges for source quotes." },
                  ].map((item) => (
                    <div key={item.step} className="rounded-md border border-subtle bg-canvas/70 p-3">
                      <div className="flex items-center gap-2">
                        <span className="fs-caption inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand/15 font-semibold text-brand-bright tabular-nums">
                          {item.step}
                        </span>
                        <span className="fs-label font-semibold text-text-primary">{item.title}</span>
                      </div>
                      <p className="fs-caption mt-1 text-text-muted">{item.desc}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button size="sm" variant="secondary" loading={loadingSample} onClick={() => void handleLoadSamples()}>
                    {!loadingSample && <Sparkles className="h-3.5 w-3.5 text-insight" aria-hidden="true" />}
                    Try with Sample Documents
                  </Button>
                </div>
              </div>
            )}
          </BentoCard>

          <BentoCard
            Icon={FileText}
            name="Uploaded Documents"
            description="Live library readiness"
            className="col-span-full lg:col-span-4"
            cta="Library"
            onAction={() => navigate("/documents")}
          >
            {isLoading ? (
              <SkeletonCard lines={4} className="border-0 bg-transparent p-0 shadow-none" />
            ) : (
              <div className="flex flex-1 flex-col justify-between gap-3">
                <div className="flex items-baseline gap-2.5">
                  <div className="font-display text-3xl font-semibold tracking-tight text-text-primary tabular-nums">
                    <CountUp to={stats?.total_documents ?? 0} trigger="load" duration={0.8} separator="," />
                  </div>
                  <p className="fs-caption text-text-muted">total files indexed</p>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {statusBreakdown.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.label} className={`rounded-lg border px-2.5 py-2 ${item.bg}`}>
                        <div className="flex items-center justify-between gap-1">
                          <Icon className={`h-3.5 w-3.5 ${item.color}`} aria-hidden="true" />
                          <span className={`font-display text-sm font-semibold tabular-nums ${item.color}`}>
                            <CountUp to={item.value} trigger="load" duration={0.75} separator="," />
                          </span>
                        </div>
                        <div className="fs-caption mt-0.5 truncate text-text-secondary" title={item.label}>
                          <span className="sm:hidden">{item.shortLabel}</span>
                          <span className="hidden sm:inline">{item.label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-subtle/80 pt-2.5 text-xs text-text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <strong className="font-semibold text-text-secondary tabular-nums">
                      {(stats?.total_pages ?? 0).toLocaleString()}
                    </strong>{" "}
                    pages
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
                    <strong className="font-semibold text-text-secondary tabular-nums">
                      {(stats?.total_chunks ?? 0).toLocaleString()}
                    </strong>{" "}
                    sections
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                    <strong className="font-semibold text-text-secondary tabular-nums">
                      {formatBytes(stats?.storage_bytes ?? 0)}
                    </strong>
                  </span>
                </div>
              </div>
            )}
          </BentoCard>
        </div>
      </MotionReveal>

      {/* Bento Row 2: AI Chat Shortcut (5 col) + Quick Actions (4 col) + Intelligence Tools (3 col) */}
      <MotionReveal distance={14} delay={0.04} duration={0.34}>
        <div className="fs-grid items-stretch gap-4">
          <BentoCard
            Icon={MessageSquareText}
            name="AI Document Chat"
            description="Cited answers from your files"
            className="col-span-full sm:col-span-4 lg:col-span-5"
          >
            <div className="flex flex-1 flex-col gap-3">
              <div className="rounded-lg border border-brand/25 bg-canvas/70 p-3 text-xs leading-relaxed text-text-secondary">
                Ask follow-up questions across all ready files or selected documents. Every claim links to its source badge{" "}
                <span className="inline-flex items-center rounded border border-insight/40 bg-insight/15 px-1.5 py-0.5 text-[11px] font-semibold text-insight">
                  [C1]
                </span>{" "}
                so you can verify before acting.
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-2">
                <SparkWrapper>
                  <Button size="sm" onClick={() => navigate("/chat")}>
                    <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                    Ask AI Now
                  </Button>
                </SparkWrapper>
                {latestConv && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setActiveConversationId(latestConv.id);
                      navigate("/chat");
                    }}
                    className="max-w-full"
                  >
                    <span className="truncate">Resume: {latestConv.title}</span>
                  </Button>
                )}
              </div>
            </div>
          </BentoCard>

          <BentoCard
            Icon={Sparkles}
            name="Quick Actions"
            description="Common workspace tasks"
            className="col-span-full sm:col-span-4 lg:col-span-4"
          >
            <div className="grid flex-1 grid-cols-2 content-center gap-2">
              <button
                type="button"
                onClick={() => navigate("/documents")}
                className="fs-press flex items-center gap-2.5 rounded-lg border border-subtle bg-canvas/70 px-3 py-3 text-left transition-colors hover:border-brand/50 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand/10 text-brand-bright">
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="fs-label truncate text-text-primary">Library</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/viewer")}
                className="fs-press flex items-center gap-2.5 rounded-lg border border-subtle bg-canvas/70 px-3 py-3 text-left transition-colors hover:border-brand/50 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand/10 text-brand-bright">
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="fs-label truncate text-text-primary">Viewer</span>
              </button>
              <button
                type="button"
                disabled={loadingSample}
                onClick={() => void handleLoadSamples()}
                className="fs-press flex items-center gap-2.5 rounded-lg border border-subtle bg-canvas/70 px-3 py-3 text-left transition-colors hover:border-insight/50 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-insight/10 text-insight">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="fs-label truncate text-text-primary">{loadingSample ? "Adding..." : "Samples"}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/settings")}
                className="fs-press flex items-center gap-2.5 rounded-lg border border-subtle bg-canvas/70 px-3 py-3 text-left transition-colors hover:border-brand/50 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-subtle text-text-secondary">
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="fs-label truncate text-text-primary">Settings</span>
              </button>
            </div>
          </BentoCard>

          <BentoCard
            Icon={Layers}
            name="Intelligence Tools"
            description="Built-in AI workflows"
            className="col-span-full lg:col-span-3"
          >
            <div className="flex flex-1 flex-col gap-1.5">
              {intelligenceTools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.path}
                    type="button"
                    onClick={() => navigate(tool.path)}
                    className="fs-press group/tool flex items-center justify-between gap-2 rounded-lg border border-subtle bg-canvas/70 px-3 py-1.5 text-left transition-colors hover:border-brand/50 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-brand-bright" aria-hidden="true" />
                      <span className="truncate text-xs font-medium text-text-primary">{tool.label}</span>
                    </span>
                    <ArrowRight className="fs-arrow-shift h-3 w-3 shrink-0 text-text-muted" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </BentoCard>
        </div>
      </MotionReveal>

      {/* Bento Row 3: Recent Documents (8 col) + Recent Activity (4 col) */}
      <MotionReveal distance={14} delay={0.08} duration={0.38}>
        <div className="fs-grid items-stretch gap-4">
          <BentoCard
            Icon={FileText}
            name="Recent Documents"
            description="Open, ask AI about, refresh, or remove your latest uploads."
            className="col-span-full lg:col-span-8"
            cta="See All"
            onAction={() => navigate("/documents")}
          >
            {isLoading ? (
              <SkeletonCard lines={4} className="border-0 bg-transparent p-0 shadow-none" />
            ) : (
              <DocumentTable
                compact
                documents={data?.recent_documents ?? []}
                onReindex={(id) => reindexMut.mutate(id)}
                onDelete={(id, name) => setDeleteTarget({ id, name })}
              />
            )}
          </BentoCard>

          <BentoCard
            Icon={Clock}
            name="Recent Activity"
            description="Latest chats & upload updates"
            className="col-span-full lg:col-span-4"
            cta="All Chats"
            onAction={() => navigate("/chat")}
          >
            {isLoading ? (
              <SkeletonCard lines={4} className="border-0 bg-transparent p-0 shadow-none" />
            ) : activityItems.length === 0 ? (
              <EmptyState
                icon={<MessageSquareText className="h-5 w-5" />}
                title="No activity yet"
                description="Upload a document or start a chat to see your recent activity here."
                actions={
                  <Button size="sm" onClick={() => navigate("/chat")}>
                    Start a Chat
                  </Button>
                }
              />
            ) : (
              <Card className="divide-y divide-subtle overflow-hidden border-subtle/80 bg-canvas/50 shadow-none">
                {activityItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className="fs-press flex w-full items-center justify-between gap-3 p-3.5 text-left hover:bg-surface-hover/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-bright"
                  >
                    <div className="min-w-0">
                      <div className="fs-body truncate font-medium text-text-primary">{item.title}</div>
                      <div className="fs-caption mt-0.5 truncate text-text-muted">{item.meta}</div>
                    </div>
                    <Badge tone={item.tone} className="shrink-0">{item.badge}</Badge>
                  </button>
                ))}
              </Card>
            )}
          </BentoCard>
        </div>
      </MotionReveal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove "${deleteTarget?.name ?? ""}"?`}
        description="This permanently deletes the uploaded file, its searchable sections, and any linked chat references."
        confirmLabel="Remove Document"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMut.mutate(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
