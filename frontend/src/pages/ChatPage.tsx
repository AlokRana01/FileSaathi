import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckSquare,
  Edit3,
  FolderOpen,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { invalidateDocumentQueries } from "@/lib/queries";
import type { ChatMessage, Conversation } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Card, Input, Select, SparkWrapper } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { MotionReveal } from "@/components/ui/MotionReveal";
import { Text3DFlip } from "@/components/ui/Text3DFlip";
import { useTheme } from "@/components/theme/ThemeProvider";
import { MessageBubble } from "@/components/chat/MessageBubble";
import BlurText from "@/components/reactbits/BlurText";
import ShinyText from "@/components/reactbits/ShinyText";

export const ChatPage: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { theme } = useTheme();
  const showToast = useAppStore((s) => s.showToast);
  const activeConversationId = useAppStore((s) => s.activeConversationId);
  const setActiveConversationId = useAppStore((s) => s.setActiveConversationId);
  const consumeHandoffDocumentIds = useAppStore((s) => s.consumeHandoffDocumentIds);
  const handoffDocsRef = useRef<string[]>(consumeHandoffDocumentIds());

  const [queryText, setQueryText] = useState("");
  const [explanationMode, setExplanationMode] = useState("standard");
  const [allowGeneral, setAllowGeneral] = useState(false);
  const [scopedDocIds, setScopedDocIds] = useState<string[]>(handoffDocsRef.current);
  const [streamingContent, setStreamingContent] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [optimisticMessages, setOptimisticMessages] = useState<ChatMessage[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [chatError, setChatError] = useState<{ message: string; query: string } | null>(null);

  const attachRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const cancelRenameRef = useRef(false);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const { data: docsData } = useQuery({
    queryKey: ["documents-chat"],
    queryFn: () => api.listDocuments({ status: "indexed", page_size: 100 }),
  });
  const indexedDocs = docsData?.items ?? [];

  const { data: conversations = [] } = useQuery({
    queryKey: ["conversations"],
    queryFn: api.listConversations,
  });

  useEffect(() => {
    if (!activeConversationId && conversations.length > 0) {
      setActiveConversationId(conversations[0].id);
    }
  }, [activeConversationId, conversations, setActiveConversationId]);

  const activeConv = conversations.find((c) => c.id === activeConversationId);

  useEffect(() => {
    if (activeConv) {
      setScopedDocIds(activeConv.document_ids);
    }
  }, [activeConv?.id]);

  const { data: messages = [] } = useQuery({
    queryKey: ["messages", activeConversationId],
    queryFn: () => api.getMessages(activeConversationId!),
    enabled: Boolean(activeConversationId),
  });

  const { data: suggestionsData } = useQuery({
    queryKey: ["suggestions", activeConversationId],
    queryFn: () => api.getSuggestions(activeConversationId!),
    enabled: Boolean(activeConversationId),
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, streamingContent, optimisticMessages.length]);

  const createConvMut = useMutation({
    mutationFn: () => api.createConversation("New Document Chat", scopedDocIds),
    onSuccess: (conv) => {
      qc.invalidateQueries({ queryKey: ["conversations"] });
      setActiveConversationId(conv.id);
      setMobilePanelOpen(false);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : "Could not create conversation.", "error");
    },
  });

  const deleteConvMut = useMutation({
    mutationFn: (id: string) => api.deleteConversation(id),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ["messages", id] });
      await qc.cancelQueries({ queryKey: ["suggestions", id] });
      await qc.cancelQueries({ queryKey: ["conversations"] });
      const prevConversations = qc.getQueryData<Conversation[]>(["conversations"]) ?? [];
      const prevActiveId = activeConversationId;
      const remaining = prevConversations.filter((c) => c.id !== id);
      qc.setQueryData(["conversations"], remaining);
      qc.removeQueries({ queryKey: ["messages", id] });
      qc.removeQueries({ queryKey: ["suggestions", id] });
      if (activeConversationId === id) {
        setActiveConversationId(remaining[0]?.id ?? null);
      }
      return { prevConversations, prevActiveId };
    },
    onError: (err, _id, ctx) => {
      if (ctx) {
        qc.setQueryData(["conversations"], ctx.prevConversations);
        setActiveConversationId(ctx.prevActiveId);
      }
      showToast(err instanceof Error ? err.message : "Could not delete conversation.", "error");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  const updateConvMut = useMutation({
    mutationFn: (args: { id: string; title?: string; document_ids?: string[] }) =>
      api.updateConversation(args.id, { title: args.title, document_ids: args.document_ids }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["conversations"] });
      qc.invalidateQueries({ queryKey: ["suggestions", activeConversationId] });
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : "Could not update conversation.", "error");
    },
  });

  const toggleDocScope = (docId: string) => {
    const next = scopedDocIds.includes(docId)
      ? scopedDocIds.filter((d) => d !== docId)
      : [...scopedDocIds, docId];
    setScopedDocIds(next);
    if (activeConversationId) {
      updateConvMut.mutate({ id: activeConversationId, document_ids: next });
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const q = (promptOverride ?? queryText).trim();
    if (!q || isStreaming) return;

    let convId = activeConversationId;
    if (!convId) {
      try {
        const created = await api.createConversation("New Document Chat", scopedDocIds);
        qc.invalidateQueries({ queryKey: ["conversations"] });
        setActiveConversationId(created.id);
        convId = created.id;
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not start conversation.", "error");
        return;
      }
    }

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setQueryText("");
    setChatError(null);
    setIsStreaming(true);
    setStreamingContent("");
    setOptimisticMessages([
      {
        id: "opt-user",
        conversation_id: convId,
        role: "user",
        content: q,
        verification_summary: {},
        created_at: new Date().toISOString(),
        citations: [],
      },
    ]);

    try {
      await api.streamAsk(
        convId,
        {
          query: q,
          document_ids: scopedDocIds,
          explanation_mode: explanationMode,
          allow_general_knowledge: allowGeneral,
        },
        {
          onToken: (tok) => setStreamingContent((prev) => prev + tok),
          onReset: () => setStreamingContent(""),
          onCitations: () => {},
          onDone: () => {
            qc.invalidateQueries({ queryKey: ["messages", convId] });
            qc.invalidateQueries({ queryKey: ["conversations"] });
          },
        },
        { signal: controller.signal }
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        showToast("Stopped answer generation.", "info");
        qc.invalidateQueries({ queryKey: ["messages", convId] });
      } else {
        const msg = err instanceof Error ? err.message : "Failed to send message";
        setChatError({ message: msg, query: q });
        showToast(msg, "error");
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
      setIsStreaming(false);
      setStreamingContent("");
      setOptimisticMessages([]);
    }
  };

  const handleAttachment = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const res = await api.uploadDocuments(Array.from(files));
      const newIds = res.uploaded.map((u) => u.document.id);
      const next = Array.from(new Set([...scopedDocIds, ...newIds]));
      setScopedDocIds(next);
      if (activeConversationId) {
        updateConvMut.mutate({ id: activeConversationId, document_ids: next });
      }
      invalidateDocumentQueries(qc);
      showToast(`Attached ${res.uploaded.length} document(s) to chat.`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Attachment failed", "error");
    }
  };

  const displayMessages = [...messages, ...optimisticMessages];

  const renderSidebarPanel = (inDrawer = false) => (
    <div className="flex h-full flex-col overflow-hidden bg-surface">
      <div className="flex items-center justify-between border-b border-subtle px-4 py-4">
        <span className="fs-h3 text-text-primary">Conversations</span>
        <div className="flex items-center gap-1.5">
          <Button size="sm" onClick={() => createConvMut.mutate()}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New
          </Button>
          {inDrawer && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setMobilePanelOpen(false)}
              aria-label="Close chats drawer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {conversations.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-text-muted">
            Your chats will appear here.
          </div>
        ) : (
          conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors ${
                c.id === activeConversationId
                  ? "border-brand/35 bg-brand/15 text-text-primary"
                  : "border-transparent text-text-secondary hover:bg-surface-elevated hover:text-text-primary"
              }`}
            >
              {renamingId === c.id ? (
                <Input
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  onBlur={() => {
                    if (cancelRenameRef.current) {
                      cancelRenameRef.current = false;
                      setRenamingId(null);
                      return;
                    }
                    const trimmed = renameText.trim();
                    if (trimmed && trimmed !== c.title) {
                      updateConvMut.mutate({ id: c.id, title: trimmed });
                    }
                    setRenamingId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      cancelRenameRef.current = true;
                      setRenameText(c.title);
                      setRenamingId(null);
                    } else if (e.key === "Enter") {
                      e.preventDefault();
                      const trimmed = renameText.trim();
                      if (trimmed && trimmed !== c.title) {
                        updateConvMut.mutate({ id: c.id, title: trimmed });
                      }
                      cancelRenameRef.current = true;
                      setRenamingId(null);
                    }
                  }}
                  autoFocus
                  className="h-7 text-xs"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActiveConversationId(c.id);
                    setMobilePanelOpen(false);
                  }}
                  className="flex-1 truncate rounded text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                >
                  {c.title}
                </button>
              )}
              <div className="ml-2 flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                <button
                  type="button"
                  onClick={() => {
                    cancelRenameRef.current = false;
                    setRenamingId(c.id);
                    setRenameText(c.title);
                  }}
                  className="rounded p-1 text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                  aria-label="Rename conversation"
                >
                  <Edit3 className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteConvMut.mutate(c.id)}
                  className="rounded p-1 text-danger-text transition-colors hover:bg-danger/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                  aria-label="Delete conversation"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-subtle bg-canvas/50 p-4">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-text-primary">Files to Search</span>
          <span className="text-text-muted tabular-nums">
            {scopedDocIds.length === 0 ? "All ready" : `${scopedDocIds.length} selected`}
          </span>
        </div>
        <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
          {indexedDocs.length === 0 ? (
            <div className="text-xs leading-relaxed text-text-muted">
              No ready files yet. Attach a file below or add one on Home.
            </div>
          ) : (
            indexedDocs.map((doc) => {
              const checked = scopedDocIds.includes(doc.id);
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => toggleDocScope(doc.id)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright ${
                    checked
                      ? "bg-brand/10 text-text-primary"
                      : "text-text-secondary hover:bg-surface-elevated hover:text-text-primary"
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="h-3.5 w-3.5 shrink-0 text-brand-bright" aria-hidden="true" />
                  ) : (
                    <Square className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                  )}
                  <span className="truncate">{doc.filename}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="fs-grid relative h-[calc(100dvh-6.5rem)] items-stretch lg:h-[calc(100vh-7.5rem)]">
      {/* Desktop Conversations & Document Scope Sidebar */}
      <Card className="hidden overflow-hidden lg:col-span-3 lg:flex lg:flex-col">
        {renderSidebarPanel(false)}
      </Card>

      {/* Mobile Drawer with Focus Trap & Escape support */}
      <Drawer
        open={mobilePanelOpen}
        onClose={() => setMobilePanelOpen(false)}
        ariaLabel="Conversations and files to search"
        side="left"
        visibilityClassName="lg:hidden"
        className="w-80 border-r border-subtle bg-surface shadow-elevated"
      >
        {renderSidebarPanel(true)}
      </Drawer>

      {/* Main Conversation Workspace */}
      <Card className="col-span-full flex min-w-0 flex-col overflow-hidden lg:col-span-9">
        <div className="flex flex-col gap-2 border-b border-subtle bg-surface-elevated/40 px-4 py-4 sm:gap-4 sm:px-6 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              size="sm"
              variant="secondary"
              className="lg:hidden"
              onClick={() => setMobilePanelOpen(true)}
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Chats &amp; Docs
            </Button>
            <div className="min-w-0">
              <h1 className="fs-h2 font-bold text-text-primary leading-tight">
                <Text3DFlip>
                  {activeConv?.title === "New Document Chat" || !activeConv?.title
                    ? "Ask AI About Your Documents"
                    : activeConv.title}
                </Text3DFlip>
              </h1>
              <p className="fs-caption hidden text-text-muted sm:block">
                Ask in plain English. Click any <span className="font-semibold text-insight">[C1]</span> badge to open its source page.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Select
              aria-label="Answer style"
              value={explanationMode}
              onChange={(e) => setExplanationMode(e.target.value)}
              className="h-8 px-2.5 text-xs"
            >
              <option value="standard">Style: Clear &amp; Balanced</option>
              <option value="beginner">Style: Explain Simply</option>
              <option value="detailed">Style: Deep Dive</option>
              <option value="technical">Style: Technical Details</option>
            </Select>
            <button
              type="button"
              role="switch"
              aria-checked={allowGeneral}
              onClick={() => setAllowGeneral((v) => !v)}
              title="Leave off to answer strictly from your uploaded documents"
              className={`inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright ${
                allowGeneral
                  ? "border-brand/50 bg-brand/15 text-text-primary"
                  : "border-strong bg-canvas text-text-muted hover:text-text-primary"
              }`}
            >
              {allowGeneral ? (
                <CheckSquare className="h-3.5 w-3.5 text-brand-bright" aria-hidden="true" />
              ) : (
                <Square className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
              )}
              Include general knowledge
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto bg-canvas/40 p-4 sm:p-6">
          {displayMessages.length === 0 && !isStreaming ? (
            <div className="flex min-h-full items-center justify-center">
              <MotionReveal distance={14} duration={0.36} className="w-full max-w-xl">
                <Card interactive className="!p-6 text-center sm:!p-8">
                  <div
                    aria-hidden="true"
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-brand/30 bg-brand/15 text-brand-bright"
                  >
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <h2 className="fs-h2 mt-4 flex justify-center text-center text-text-primary">
                    <BlurText
                      text="Ask questions, get cited answers"
                      trigger="load"
                      delay={35}
                      blur={5}
                      distance={10}
                      className="justify-center text-center"
                    />
                  </h2>
                  <p className="fs-small mx-auto mt-2 max-w-md text-text-muted">
                    Ask follow-up questions, compare numbers, or request plain-English explanations backed directly by your files.
                  </p>

                  {indexedDocs.length === 0 ? (
                    <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                      <Button size="md" onClick={() => navigate("/")}>
                        Add Your First Document
                      </Button>
                      <Button size="md" variant="secondary" onClick={() => attachRef.current?.click()}>
                        <Paperclip className="h-4 w-4" aria-hidden="true" />
                        Attach File Here
                      </Button>
                    </div>
                  ) : (
                    suggestionsData?.suggestions && (
                      <div className="mt-5 space-y-2">
                        <div className="fs-eyebrow text-text-muted">
                          Suggested questions
                        </div>
                        <div className="flex flex-wrap justify-center gap-2">
                          {suggestionsData.suggestions.map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => void handleSend(s)}
                              className="fs-press rounded-lg border border-strong bg-surface-elevated px-3 py-2 text-xs font-medium text-text-secondary transition-colors hover:border-brand/60 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  )}
                </Card>
              </MotionReveal>
            </div>
          ) : (
            <div className="space-y-4">
              {displayMessages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}

              {isStreaming && !streamingContent && (
                <div role="status" className="flex items-center gap-2 pl-11 text-xs text-text-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-bright" aria-hidden="true" />
                  <ShinyText
                    text="Searching your documents and checking sources..."
                    color={theme === "light" ? "#475569" : "#94A3B8"}
                    shineColor={theme === "light" ? "#0F766E" : "#5EEAD4"}
                    speed={1.8}
                  />
                </div>
              )}

              {isStreaming && streamingContent && (
                <MessageBubble
                  isStreaming
                  message={{
                    id: "streaming-assistant",
                    conversation_id: activeConversationId ?? "",
                    role: "assistant",
                    content: streamingContent,
                    verification_summary: {},
                    created_at: new Date().toISOString(),
                    citations: [],
                  }}
                />
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="border-t border-subtle bg-surface p-4">
          {chatError && (
            <div
              role="alert"
              className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger-text"
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{chatError.message}</span>
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isStreaming}
                  onClick={() => void handleSend(chatError.query)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </Button>
                <button
                  type="button"
                  aria-label="Dismiss error message"
                  onClick={() => setChatError(null)}
                  className="fs-press rounded p-1 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
          {scopedDocIds.length > 0 && (
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
              <span className="fs-label text-text-muted">Searching:</span>
              {scopedDocIds.map((id) => {
                const d = indexedDocs.find((x) => x.id === id);
                if (!d) return null;
                return (
                  <Badge key={id} tone="accent" className="max-w-[220px]">
                    <span className="truncate">{d.filename}</span>
                  </Badge>
                );
              })}
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              ref={attachRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void handleAttachment(e.target.files)}
            />
            <Button
              type="button"
              variant="secondary"
              title="Attach & index document"
              aria-label="Attach document"
              onClick={() => attachRef.current?.click()}
              className="h-11 px-3"
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Input
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Ask about your documents..."
              className="h-11 min-w-0 flex-1"
            />
            {isStreaming ? (
              <Button
                type="button"
                variant="danger"
                onClick={() => streamAbortRef.current?.abort()}
                aria-label="Stop generating answer"
                className="h-11"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Stop</span>
              </Button>
            ) : (
              <SparkWrapper disabled={!queryText.trim()}>
                <Button
                  onClick={() => void handleSend()}
                  disabled={!queryText.trim()}
                  aria-label="Send message"
                  className="h-11 px-4"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Send</span>
                </Button>
              </SparkWrapper>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
};
