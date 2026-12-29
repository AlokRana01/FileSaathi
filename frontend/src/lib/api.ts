import type {
  AppSettings,
  AuthResponse,
  AuthUser,
  ChatMessage,
  Citation,
  Conversation,
  DocumentChunk,
  DocumentItem,
  ExportRecord,
  IntelligenceResponse,
} from "./types";

const RAW_API_BASE =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) || "/api";
export const API_BASE = String(RAW_API_BASE).replace(/\/+$/, "");

let unauthorizedHandler: (() => void) | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith("/api/")) {
    return `${API_BASE}${path.slice(4)}`;
  }
  if (path === "/api") {
    return API_BASE;
  }
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

export function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)knowvia_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

export function parseSseEventsFromBuffer(buffer: string): {
  events: ParsedSseEvent[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const remainder = blocks.pop() ?? "";
  const events: ParsedSseEvent[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let evType = "message";
    const dataLines: string[] = [];
    for (const rawLine of block.split("\n")) {
      if (rawLine.startsWith("event:")) {
        evType = rawLine.slice(6).trim();
      } else if (rawLine.startsWith("data:")) {
        dataLines.push(rawLine.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const rawData = dataLines.join("\n");
    try {
      events.push({ event: evType, data: JSON.parse(rawData) });
    } catch {
      events.push({ event: evType, data: rawData });
    }
  }
  return { events, remainder };
}

function withCsrfAndCreds(init?: RequestInit): RequestInit {
  const method = (init?.method || "GET").toUpperCase();
  const headers = new Headers(init?.headers || {});
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  if (!isFormData && !headers.has("Content-Type") && init?.body) {
    headers.set("Content-Type", "application/json");
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf && !headers.has("X-CSRF-Token")) {
      headers.set("X-CSRF-Token", csrf);
    }
  }
  return {
    ...init,
    credentials: "include",
    headers,
  };
}

async function tryRefreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(resolveApiUrl("/auth/refresh"), withCsrfAndCreds({ method: "POST" }));
        return res.ok;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function extractErrorDetail(res: Response): Promise<string> {
  const text = await res.text();
  try {
    const parsed = JSON.parse(text) as { detail?: unknown };
    if (typeof parsed.detail === "string") return parsed.detail;
    if (Array.isArray(parsed.detail) && parsed.detail.length > 0) {
      const first = parsed.detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    return text || `Request failed (${res.status})`;
  } catch {
    return text || `Request failed (${res.status})`;
  }
}

async function request<T>(path: string, init?: RequestInit, retryOn401 = true): Promise<T> {
  const url = resolveApiUrl(path);
  let res = await fetch(url, withCsrfAndCreds(init));
  if (
    res.status === 401 &&
    retryOn401 &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/register") &&
    !path.startsWith("/auth/refresh")
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      res = await fetch(url, withCsrfAndCreds(init));
    } else {
      unauthorizedHandler?.();
    }
  }
  if (!res.ok) {
    throw new Error(await extractErrorDetail(res));
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<Record<string, unknown>>("/health", undefined, false),

  auth: {
    me: () => request<AuthUser>("/auth/me"),
    register: (body: { email: string; display_name: string; password: string }) =>
      request<AuthResponse>("/auth/register", { method: "POST", body: JSON.stringify(body) }, false),
    login: (body: { email: string; password: string }) =>
      request<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(body) }, false),
    refresh: () => request<AuthResponse>("/auth/refresh", { method: "POST" }, false),
    logout: (logoutAll = false) =>
      request<{ logged_out: boolean }>(`/auth/logout?logout_all=${logoutAll ? "true" : "false"}`, {
        method: "POST",
      }),
  },

  // Dashboard
  getDashboard: () =>
    request<{
      stats: {
        total_documents: number;
        indexed_documents: number;
        processing_documents: number;
        failed_documents: number;
        total_pages: number;
        total_chunks: number;
        storage_bytes: number;
      };
      recent_documents: DocumentItem[];
      recent_conversations: Conversation[];
    }>("/intelligence/dashboard"),

  // Documents
  listDocuments: (params?: { q?: string; file_type?: string; status?: string; page?: number; page_size?: number }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.file_type) sp.set("file_type", params.file_type);
    if (params?.status) sp.set("status", params.status);
    if (params?.page) sp.set("page", String(params.page));
    if (params?.page_size) sp.set("page_size", String(params.page_size));
    const qs = sp.toString();
    return request<{ total: number; items: DocumentItem[] }>(`/documents${qs ? `?${qs}` : ""}`);
  },
  uploadDocuments: (files: File[], opts?: { chunking_strategy?: string; chunk_size?: number; chunk_overlap?: number }) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    if (opts?.chunking_strategy) fd.append("chunking_strategy", opts.chunking_strategy);
    if (opts?.chunk_size) fd.append("chunk_size", String(opts.chunk_size));
    if (opts?.chunk_overlap !== undefined) fd.append("chunk_overlap", String(opts.chunk_overlap));
    return request<{
      uploaded: Array<{ document: DocumentItem; duplicate: boolean }>;
      errors: Array<{ filename: string; error: string }>;
    }>("/documents/upload", { method: "POST", body: fd });
  },
  getDocumentContent: (id: string) =>
    request<{ document: DocumentItem; chunks: DocumentChunk[]; preview_url: string }>(`/documents/${id}/content`),
  reindexDocument: (id: string, body?: { chunking_strategy?: string; chunk_size?: number; chunk_overlap?: number }) =>
    request<DocumentItem>(`/documents/${id}/reindex`, {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    }),
  deleteDocument: (id: string) => request<{ deleted: boolean }>(`/documents/${id}`, { method: "DELETE" }),

  // Chat
  listConversations: () => request<Conversation[]>("/chat/conversations"),
  createConversation: (title: string, document_ids: string[]) =>
    request<Conversation>("/chat/conversations", {
      method: "POST",
      body: JSON.stringify({ title, document_ids }),
    }),
  updateConversation: (id: string, body: { title?: string; document_ids?: string[] }) =>
    request<Conversation>(`/chat/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteConversation: (id: string) =>
    request<{ deleted: boolean }>(`/chat/conversations/${id}`, { method: "DELETE" }),
  getMessages: (id: string) => request<ChatMessage[]>(`/chat/conversations/${id}/messages`),
  getSuggestions: (id: string) => request<{ suggestions: string[] }>(`/chat/conversations/${id}/suggestions`),

  async streamAsk(
    conversationId: string,
    payload: { query: string; document_ids?: string[]; explanation_mode: string; allow_general_knowledge: boolean },
    handlers: {
      onMeta?: (meta: { user_message: ChatMessage; model_used?: string; rewritten_query?: string }) => void;
      onToken: (token: string) => void;
      onReset?: () => void;
      onCitations: (data: { citations: Citation[]; verification_summary: Record<string, unknown> }) => void;
      onDone: (assistantMessage: ChatMessage) => void;
    },
    options?: { signal?: AbortSignal }
  ): Promise<void> {
    const reqInit = withCsrfAndCreds({
      method: "POST",
      body: JSON.stringify(payload),
      signal: options?.signal,
    });
    let res = await fetch(resolveApiUrl(`/chat/conversations/${conversationId}/stream`), reqInit);
    if (res.status === 401) {
      const ok = await tryRefreshSession();
      if (ok) {
        res = await fetch(
          resolveApiUrl(`/chat/conversations/${conversationId}/stream`),
          withCsrfAndCreds({
            method: "POST",
            body: JSON.stringify(payload),
            signal: options?.signal,
          })
        );
      } else {
        unauthorizedHandler?.();
      }
    }
    if (!res.ok || !res.body) {
      throw new Error(await extractErrorDetail(res));
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { events, remainder } = parseSseEventsFromBuffer(buffer);
        buffer = remainder;
        for (const ev of events) {
          if (ev.event === "meta" && ev.data && typeof ev.data === "object") {
            handlers.onMeta?.(ev.data as { user_message: ChatMessage; model_used?: string; rewritten_query?: string });
          } else if (ev.event === "token" && ev.data && typeof ev.data === "object") {
            const tok = (ev.data as { token?: unknown }).token;
            if (typeof tok === "string") handlers.onToken(tok);
          } else if (ev.event === "reset") {
            handlers.onReset?.();
          } else if (ev.event === "citations" && ev.data && typeof ev.data === "object") {
            handlers.onCitations(ev.data as { citations: Citation[]; verification_summary: Record<string, unknown> });
          } else if (ev.event === "done" && ev.data && typeof ev.data === "object") {
            const payloadObj = ev.data as { assistant_message?: ChatMessage };
            handlers.onDone(payloadObj.assistant_message ?? (ev.data as ChatMessage));
          }
        }
      }
      if (buffer.trim()) {
        const { events } = parseSseEventsFromBuffer(`${buffer}\n\n`);
        for (const ev of events) {
          if (ev.event === "done" && ev.data && typeof ev.data === "object") {
            const payloadObj = ev.data as { assistant_message?: ChatMessage };
            handlers.onDone(payloadObj.assistant_message ?? (ev.data as ChatMessage));
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  },

  // Intelligence
  summarize: (document_ids: string[], mode: string) =>
    request<IntelligenceResponse>("/intelligence/summarize", {
      method: "POST",
      body: JSON.stringify({ document_ids, mode }),
    }),
  explain: (document_id: string, mode: string, topic_or_passage?: string) =>
    request<IntelligenceResponse>("/intelligence/explain", {
      method: "POST",
      body: JSON.stringify({ document_id, mode, topic_or_passage }),
    }),
  extract: (document_id: string) =>
    request<IntelligenceResponse>("/intelligence/extract", {
      method: "POST",
      body: JSON.stringify({ document_id }),
    }),
  compare: (document_ids: string[], focus?: string) =>
    request<IntelligenceResponse>("/intelligence/compare", {
      method: "POST",
      body: JSON.stringify({ document_ids, focus }),
    }),
  study: (body: { document_ids: string[]; mode: string; difficulty: string; answer_length: string; num_items: number }) =>
    request<IntelligenceResponse>("/intelligence/study", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getAnalytics: (documentId: string) =>
    request<{
      document: DocumentItem;
      analytics: {
        word_count: number;
        char_count: number;
        page_count: number;
        section_count: number;
        table_count: number;
        chunk_count: number;
        ocr_used: boolean;
        sheets: string[];
        top_keywords: Array<{ keyword: string; count: number }>;
        topics: string[];
        structure_outline: Array<{ heading: string; page_number?: number | null; slide_number?: number | null; sheet_name?: string | null }>;
        extracted_tables: Array<{ page_number?: number; slide_number?: number; sheet_name?: string; headers?: string[]; rows: string[][] }>;
      };
    }>(`/intelligence/analytics/${documentId}`),

  // Exports
  generateExport: (body: {
    title: string;
    export_type: string;
    format: string;
    content: string;
    citations?: Citation[];
    tables?: Array<Record<string, unknown>>;
    source_ids?: string[];
  }) => request<ExportRecord>("/exports/generate", { method: "POST", body: JSON.stringify(body) }),
  listExports: () => request<ExportRecord[]>("/exports/history"),

  // Settings
  getSettings: () => request<AppSettings>("/settings"),
  updateSettings: (body: Partial<AppSettings>) =>
    request<AppSettings>("/settings", { method: "PUT", body: JSON.stringify(body) }),
};
