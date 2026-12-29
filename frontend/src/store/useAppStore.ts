import { create } from "zustand";
import type { AuthUser, Citation } from "@/lib/types";

interface ViewerTarget {
  documentId: string;
  chunkId?: string;
  pageNumber?: number | null;
  slideNumber?: number | null;
  citationLabel?: string;
  highlightText?: string;
}

interface ToastMessage {
  id: number;
  text: string;
  type: "success" | "error" | "info";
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

  toast: ToastMessage | null;
  showToast: (text: string, type?: "success" | "error" | "info") => void;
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

  resetSessionState: () =>
    set({
      user: null,
      activeConversationId: null,
      handoffDocumentIds: [],
      viewerTarget: null,
    }),

  toast: null,
  showToast: (text, type = "info") => {
    const id = Date.now();
    set({ toast: { id, text, type } });
    setTimeout(() => {
      set((s) => (s.toast?.id === id ? { toast: null } : s));
    }, 3500);
  },
}));
