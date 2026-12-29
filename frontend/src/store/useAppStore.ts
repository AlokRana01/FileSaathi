import { create } from "zustand";
import type { AuthUser, Citation } from "@/lib/types";
import { enqueueToast, removeToast, type ToastMessage, type ToastType } from "@/lib/toastQueue";

interface ViewerTarget {
  documentId: string;
  chunkId?: string;
  pageNumber?: number | null;
  slideNumber?: number | null;
  citationLabel?: string;
  highlightText?: string;
}

let nextToastSeq = 1;
const toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

function clearToastTimer(id: number): void {
  const timer = toastTimers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    toastTimers.delete(id);
  }
}

function clearAllToastTimers(): void {
  for (const timer of toastTimers.values()) {
    clearTimeout(timer);
  }
  toastTimers.clear();
}

interface AppState {
  user: AuthUser | null;
  authChecked: boolean;
  setUser: (user: AuthUser | null) => void;
  setAuthChecked: (checked: boolean) => void;

  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;

  // One-shot handoff queue when clicking "Ask AI / Summarize / Compare" on a row; avoids leaking scope across pages
  handoffDocumentIds: string[];
  setSelectedDocumentIds: (ids: string[]) => void;
  consumeHandoffDocumentIds: () => string[];

  viewerTarget: ViewerTarget | null;
  openViewer: (target: ViewerTarget) => void;
  openCitationInViewer: (citation: Citation) => void;
  closeViewer: () => void;

  resetSessionState: () => void;

  toasts: ToastMessage[];
  /** @deprecated Kept synced to the newest toast until AppShell migrates to ToastViewport in Phase 3. */
  toast: ToastMessage | null;
  showToast: (text: string, type?: ToastType) => void;
  dismissToast: (id: number) => void;
  clearToasts: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  user: null,
  authChecked: false,
  setUser: (user) => set({ user }),
  setAuthChecked: (checked) => set({ authChecked: checked }),

  activeConversationId: null,
  setActiveConversationId: (id) => set({ activeConversationId: id }),

  handoffDocumentIds: [],
  setSelectedDocumentIds: (ids) => set({ handoffDocumentIds: ids }),
  consumeHandoffDocumentIds: () => {
    const ids = get().handoffDocumentIds;
    if (ids.length > 0) {
      set({ handoffDocumentIds: [] });
    }
    return ids;
  },

  viewerTarget: null,
  openViewer: (target) => set({ viewerTarget: target }),
  openCitationInViewer: (citation) => {
    if (!citation.document_id) {
      get().showToast(
        `Original file "${citation.filename}" was removed from My Documents. Quote preview: "${citation.quoted_passage.slice(0, 120)}"`,
        "info"
      );
      return;
    }
    set({
      viewerTarget: {
        documentId: citation.document_id,
        chunkId: citation.chunk_id,
        pageNumber: citation.page_number ?? citation.slide_number ?? 1,
        slideNumber: citation.slide_number ?? null,
        citationLabel: citation.citation_label,
        highlightText: citation.quoted_passage,
      },
    });
  },
  closeViewer: () => set({ viewerTarget: null }),

  resetSessionState: () => {
    clearAllToastTimers();
    set({
      user: null,
      activeConversationId: null,
      handoffDocumentIds: [],
      viewerTarget: null,
      toasts: [],
      toast: null,
    });
  },

  toasts: [],
  toast: null,
  showToast: (text, type = "info") => {
    const id = nextToastSeq;
    nextToastSeq += 1;
    const nextItem: ToastMessage = { id, text, type };
    set((s) => {
      const nextToasts = enqueueToast(s.toasts, nextItem);
      // Clean up timers for any oldest toast evicted by queue cap
      const survivingIds = new Set(nextToasts.map((t) => t.id));
      for (const existing of s.toasts) {
        if (!survivingIds.has(existing.id)) {
          clearToastTimer(existing.id);
        }
      }
      return {
        toasts: nextToasts,
        toast: nextToasts[nextToasts.length - 1] ?? null,
      };
    });
    const timer = setTimeout(() => {
      get().dismissToast(id);
    }, type === "error" ? 6000 : 4000);
    toastTimers.set(id, timer);
  },
  dismissToast: (id) => {
    clearToastTimer(id);
    set((s) => {
      const nextToasts = removeToast(s.toasts, id);
      return {
        toasts: nextToasts,
        toast: nextToasts[nextToasts.length - 1] ?? null,
      };
    });
  },
  clearToasts: () => {
    clearAllToastTimers();
    set({ toasts: [], toast: null });
  },
}));
