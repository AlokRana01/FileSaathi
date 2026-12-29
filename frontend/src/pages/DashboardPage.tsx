import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  HardDrive,
  HelpCircle,
  Layers,
  LayoutList,
  Loader2,
  MessageSquareText,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { invalidateDocumentQueries } from "@/lib/queries";
import { formatBytes, formatDate } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { Card, Badge, Button, PageHeader, SparkWrapper } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { UploadZone } from "@/components/documents/UploadZone";
import { DocumentTable } from "@/components/documents/DocumentTable";
import CountUp from "@/components/reactbits/CountUp";
import AnimatedContent from "@/components/reactbits/AnimatedContent";

const ONBOARDING_KEY = "documind_onboarding_dismissed";

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const showToast = useAppStore((s) => s.showToast);
  const setActiveConversationId = useAppStore((s) => s.setActiveConversationId);

  const [dismissedGuide, setDismissedGuide] = useState<boolean>(
    () => localStorage.getItem(ONBOARDING_KEY) === "true"
  );
  const [forceShowGuide, setForceShowGuide] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const { data, isLoading } = useQuery({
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
  const showOnboarding = forceShowGuide || (!dismissedGuide && (stats?.total_documents ?? 0) === 0);

  const numericCards = [
    { label: "Your Files", value: stats?.total_documents ?? 0, icon: FileText, color: "text-[#6366F1]", glow: "rgba(99, 102, 241, 0.25)" },
    { label: "Ready", value: stats?.indexed_documents ?? 0, icon: CheckCircle2, color: "text-[#22C55E]", glow: "rgba(34, 197, 94, 0.22)" },
    { label: "Preparing", value: stats?.processing_documents ?? 0, icon: Clock, color: "text-amber-400", glow: "rgba(245, 158, 11, 0.20)" },
    { label: "Needs Review", value: stats?.failed_documents ?? 0, icon: AlertTriangle, color: "text-red-400", glow: "rgba(239, 68, 68, 0.20)" },
    { label: "Total Pages", value: stats?.total_pages ?? 0, icon: Layers, color: "text-indigo-300", glow: "rgba(99, 102, 241, 0.22)" },
    { label: "Sections", value: stats?.total_chunks ?? 0, icon: LayoutList, color: "text-emerald-300", glow: "rgba(34, 197, 94, 0.22)" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your Document Workspace"
        description="Add your files, ask questions in plain English, and check exact source pages for every answer."
        actions={
          <div className="flex items-center gap-2">
            {!showOnboarding && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setForceShowGuide(true)}
              >
                <HelpCircle className="h-4 w-4" />
                Quick Guide
              </Button>
            )}
            <SparkWrapper>
              <Button onClick={() => navigate("/chat")}>
                <MessageSquareText className="h-4 w-4" />
                Ask AI
              </Button>
            </SparkWrapper>
          </div>
        }
      />

      {/* First-Time Onboarding Card (shown when library is empty and not dismissed) */}
      {showOnboarding && (
        <AnimatedContent trigger="mount" distance={12} duration={0.35}>
          <Card className="border-[#6366F1]/30 bg-[#141821] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6366F1]/15 text-[#6366F1]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">Welcome to FileSaathi — How it works</h2>
                  <p className="text-xs text-[#94A3B8]">Get reliable, source-checked answers from your own files in 3 simple steps.</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss welcome guide"
                onClick={() => {
                  localStorage.setItem(ONBOARDING_KEY, "true");
                  setDismissedGuide(true);
                  setForceShowGuide(false);
                }}
                className="rounded-md p-1 text-[#94A3B8] hover:bg-[#1B2230] hover:text-[#F8FAFC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#0B0D12] p-3">
                <div className="font-semibold text-indigo-300">1. Add your files</div>
                <p className="mt-1 text-[#94A3B8]">Drop PDFs, Word docs, spreadsheets, slides, or images below.</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0D12] p-3">
                <div className="font-semibold text-indigo-300">2. Ask or summarize</div>
                <p className="mt-1 text-[#94A3B8]">Ask questions, compare two files, or create study notes & flashcards.</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B0D12] p-3">
                <div className="font-semibold text-indigo-300">3. Verify every fact</div>
                <p className="mt-1 text-[#94A3B8]">Click any [C1] badge in an answer to open the exact source quote.</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" variant="secondary" onClick={() => void handleLoadSamples()} disabled={loadingSample}>
                {loadingSample ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-[#6366F1]" />}
                Try with Sample Documents
              </Button>
              <span className="text-xs text-[#94A3B8]">Or drop your own document in the box below to begin.</span>
            </div>
          </Card>
        </AnimatedContent>
      )}

      <AnimatedContent trigger="mount" distance={14} duration={0.35}>
        <UploadZone />
      </AnimatedContent>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {numericCards.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label} interactive spotlightColor={s.glow}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs text-[#94A3B8]">{s.label}</span>
                <Icon className={`h-4 w-4 shrink-0 ${s.color}`} />
              </div>
              <div className="mt-2 text-xl font-semibold text-[#F8FAFC]">
                {isLoading ? "—" : <CountUp to={s.value} trigger="load" duration={0.8} separator="," />}
              </div>
            </Card>
          );
        })}

        <Card
          interactive
          spotlightColor="rgba(148, 163, 184, 0.20)"
          className="col-span-2 sm:col-span-3 lg:col-span-2 xl:col-span-1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs text-[#94A3B8]">Space Used</span>
            <HardDrive className="h-4 w-4 shrink-0 text-[#94A3B8]" />
          </div>
          <div className="mt-2 text-xl font-semibold text-[#F8FAFC]">
            {isLoading ? "—" : formatBytes(stats?.storage_bytes ?? 0)}
          </div>
        </Card>
      </div>

      <AnimatedContent trigger="mount" distance={14} delay={0.06} duration={0.4}>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="space-y-3 xl:col-span-8">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Recent Documents</h2>
              <Button size="sm" variant="ghost" onClick={() => navigate("/documents")}>
                See All Files
              </Button>
            </div>
            <DocumentTable
              compact
              documents={data?.recent_documents ?? []}
              onReindex={(id) => reindexMut.mutate(id)}
              onDelete={(id, name) => setDeleteTarget({ id, name })}
            />
          </div>

          <div className="space-y-3 xl:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Recent Chats</h2>
              <Button size="sm" variant="ghost" onClick={() => navigate("/chat")}>
                All Chats
              </Button>
            </div>
            <Card className="divide-y divide-slate-800/70">
              {(data?.recent_conversations ?? []).length === 0 ? (
                <div className="p-6 text-center text-sm text-[#94A3B8]">
                  No chats yet. Click <span className="text-[#F8FAFC]">Ask AI</span> above to ask your first question.
                </div>
              ) : (
                data?.recent_conversations.map((conv) => (
                  <button
                    key={conv.id}
                    onClick={() => {
                      setActiveConversationId(conv.id);
                      navigate("/chat");
                    }}
                    className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-[#1B2230]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[#F8FAFC]">{conv.title}</div>
                      <div className="mt-0.5 text-xs text-[#94A3B8]">
                        {conv.document_ids.length > 0
                          ? `${conv.document_ids.length} selected file(s)`
                          : "All ready files"}{" "}
                        · {formatDate(conv.updated_at)}
                      </div>
                    </div>
                    <Badge tone="neutral" className="shrink-0">Open</Badge>
                  </button>
                ))
              )}
            </Card>
          </div>
        </div>
      </AnimatedContent>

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
