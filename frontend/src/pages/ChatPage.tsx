import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckSquare,
  Edit3,
  FolderOpen,
  Paperclip,
  Plus,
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
import { MessageBubble } from "@/components/chat/MessageBubble";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import BlurText from "@/components/reactbits/BlurText";
import ShinyText from "@/components/reactbits/ShinyText";

export const ChatPage: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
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
        showToast(err instanceof Error ? err.message : "Failed to send message", "error");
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

  return (
    <div className="relative grid h-[calc(100dvh-6rem)] lg:h-[calc(100vh-8.25rem)] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Conversations & Document Scope Sidebar (always visible on lg, modal drawer on < lg) */}
      <Card
        className={`${
          mobilePanelOpen ? "fixed inset-4 z-40 flex" : "hidden lg:flex"
        } flex-col overflow-hidden lg:static lg:col-span-3`}
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 p-3.5">
          <span className="text-sm font-semibold text-[#F8FAFC]">Conversations</span>
          <div className="flex items-center gap-1.5">
            <Button size="sm" onClick={() => createConvMut.mutate()}>
              <Plus className="h-3.5 w-3.5" /> New
            </Button>
            {mobilePanelOpen && (
              <Button size="sm" variant="ghost" onClick={() => setMobilePanelOpen(false)} aria-label="Close chats drawer">
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors ${
                c.id === activeConversationId
                  ? "bg-[#6366F1]/15 text-[#F8FAFC] border border-[#6366F1]/30"
                  : "text-[#94A3B8] hover:bg-[#1B2230]"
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
                  onClick={() => {
                    setActiveConversationId(c.id);
                    setMobilePanelOpen(false);
                  }}
                  className="flex-1 truncate text-left font-medium"
                >
                  {c.title}
                </button>
              )}
              <div className="ml-2 flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100">
                <button
                  onClick={() => {
                    cancelRenameRef.current = false;
                    setRenamingId(c.id);
                    setRenameText(c.title);
                  }}
                  className="p-1 hover:text-[#F8FAFC]"
                  aria-label="Rename conversation"
                >
                  <Edit3 className="h-3 w-3" />
                </button>
                <button
                  onClick={() => deleteConvMut.mutate(c.id)}
                  className="p-1 text-red-400 hover:text-red-300"
                  aria-label="Delete conversation"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-800/80 p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F8FAFC]">Files to Search</span>
            <span className="text-[#94A3B8]">
              {scopedDocIds.length === 0 ? "All ready files" : `${scopedDocIds.length} selected`}
            </span>
          </div>
          <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
            {indexedDocs.length === 0 ? (
              <div className="text-xs text-[#94A3B8]">No ready files yet. Attach a file below or add one on Home.</div>
            ) : (
              indexedDocs.map((doc) => {
                const checked = scopedDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => toggleDocScope(doc.id)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-[#1B2230]"
                  >
                    {checked ? (
                      <CheckSquare className="h-3.5 w-3.5 shrink-0 text-[#6366F1]" />
                    ) : (
                      <Square className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                    )}
                    <span className="truncate text-[#F8FAFC]">{doc.filename}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </Card>

      {/* Main Conversation Workspace */}
      <Card className="flex min-w-0 flex-col overflow-hidden lg:col-span-9">
        <div className="flex flex-col gap-3 border-b border-slate-800/80 px-4 py-3.5 xl:flex-row xl:items-center xl:justify-between sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              size="sm"
              variant="secondary"
              className="lg:hidden"
              onClick={() => setMobilePanelOpen(true)}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Chats & Docs
            </Button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-[#F8FAFC]">
                {activeConv?.title === "New Document Chat" || !activeConv?.title
                  ? "Ask AI About Your Documents"
                  : activeConv.title}
              </h1>
              <p className="hidden text-xs text-[#94A3B8] sm:block">
                Ask in plain English. Click any [C1] badge to open its source page.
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
              className={`inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-xs transition-colors whitespace-nowrap ${
                allowGeneral
                  ? "border-[#6366F1]/50 bg-[#6366F1]/15 text-[#F8FAFC]"
                  : "border-slate-700/80 bg-[#0B0D12] text-[#94A3B8] hover:text-[#F8FAFC]"
              }`}
            >
              {allowGeneral ? (
                <CheckSquare className="h-3.5 w-3.5 text-[#6366F1]" />
              ) : (
                <Square className="h-3.5 w-3.5 text-[#94A3B8]" />
              )}
              Include general knowledge
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {displayMessages.length === 0 && !isStreaming ? (
            <div className="flex min-h-full items-center justify-center">
              <AnimatedContent trigger="mount" distance={14} duration={0.4} className="w-full max-w-lg">
                <Card interactive className="!p-7 text-center">
                  <div className="space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#6366F1]/25 bg-[#6366F1]/15 text-[#6366F1]">
                      <Sparkles className="h-6 w-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="flex justify-center text-center text-base font-semibold text-[#F8FAFC]">
                        <BlurText
                          text="Ask questions and get source-checked answers"
                          trigger="load"
                          delay={35}
                          blur={5}
                          distance={10}
                          className="justify-center text-center"
                        />
                      </h3>
                      <p className="mx-auto max-w-md text-sm leading-relaxed text-[#94A3B8]">
                        Ask follow-up questions, compare numbers, or request simple explanations backed by your files.
                      </p>
                    </div>
                    {indexedDocs.length === 0 ? (
                      <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                        <Button size="sm" onClick={() => navigate("/")}>
                          Add Your First Document
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => attachRef.current?.click()}>
                          <Paperclip className="h-3.5 w-3.5" />
                          Attach File Here
                        </Button>
                      </div>
                    ) : (
                      suggestionsData?.suggestions && (
                        <div className="flex flex-wrap justify-center gap-2 pt-2">
                          {suggestionsData.suggestions.map((s) => (
                            <button
                              key={s}
                              onClick={() => void handleSend(s)}
                              className="rounded-lg border border-slate-700/80 bg-[#1B2230] px-3 py-2 text-xs text-[#F8FAFC] hover:border-[#6366F1] transition-colors"
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      )
                    )}
                  </div>
                </Card>
              </AnimatedContent>
            </div>
          ) : (
            <div className="space-y-5">
              {displayMessages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}

              {isStreaming && !streamingContent && (
                <div className="flex items-center gap-2 pl-11 text-xs text-[#94A3B8]">
                  <ShinyText
                    text="Searching your documents and checking sources..."
                    color="#94A3B8"
                    shineColor="#818CF8"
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
        <div className="border-t border-slate-800/80 p-3 sm:p-4">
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
              className="h-10 px-3"
            >
              <Paperclip className="h-4 w-4" />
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
              placeholder="Ask a question about your uploaded documents..."
              className="h-10 min-w-0 flex-1"
            />
            {isStreaming ? (
              <Button
                type="button"
                variant="danger"
                onClick={() => streamAbortRef.current?.abort()}
                aria-label="Stop generating answer"
                className="h-10"
              >
                <Square className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Stop</span>
              </Button>
            ) : (
              <SparkWrapper disabled={!queryText.trim()}>
                <Button
                  onClick={() => void handleSend()}
                  disabled={!queryText.trim()}
                  aria-label="Send message"
                  className="h-10"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </Button>
              </SparkWrapper>
            )}
          </div>
          {scopedDocIds.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {scopedDocIds.map((id) => {
                const d = indexedDocs.find((x) => x.id === id);
                if (!d) return null;
                return (
                  <Badge key={id} tone="accent">
                    {d.filename}
                  </Badge>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
};
