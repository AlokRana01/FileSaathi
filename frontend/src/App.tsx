import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, setUnauthorizedHandler } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { AppShell } from "@/components/layout/AppShell";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { DevGridOverlay } from "@/components/dev/DevGridOverlay";
import { GlobalButtonRipple } from "@/components/ui/GlobalButtonRipple";
import { BlurFade } from "@/components/ui/blur-fade";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AuthPage } from "@/pages/AuthPage";

const DashboardPage = lazy(() => import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const DocumentsPage = lazy(() => import("@/pages/DocumentsPage").then((m) => ({ default: m.DocumentsPage })));
const DocumentViewerPage = lazy(() =>
  import("@/pages/DocumentViewerPage").then((m) => ({ default: m.DocumentViewerPage }))
);
const ChatPage = lazy(() => import("@/pages/ChatPage").then((m) => ({ default: m.ChatPage })));
const ComparePage = lazy(() => import("@/pages/ComparePage").then((m) => ({ default: m.ComparePage })));
const SummarizerPage = lazy(() => import("@/pages/SummarizerPage").then((m) => ({ default: m.SummarizerPage })));
const StudyAssistantPage = lazy(() =>
  import("@/pages/StudyAssistantPage").then((m) => ({ default: m.StudyAssistantPage }))
);
const AnalyticsPage = lazy(() => import("@/pages/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })));
const SettingsPage = lazy(() => import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));

const ROUTE_TITLES: Record<string, string> = {
  "/": "Home",
  "/documents": "My Documents",
  "/viewer": "Document Viewer",
  "/chat": "Ask AI",
  "/summarizer": "Summarize & Explain",
  "/compare": "Compare Files",
  "/study": "Study Helper",
  "/analytics": "Document Insights",
  "/settings": "Settings",
};

function RouteTitleUpdater() {
  const { pathname } = useLocation();
  useEffect(() => {
    const baseKey = pathname.startsWith("/viewer/") ? "/viewer" : pathname;
    const label = ROUTE_TITLES[baseKey];
    document.title = label
      ? `${label} — FileSaathi`
      : "FileSaathi — AI-Powered Document Intelligence Platform";
  }, [pathname]);
  return null;
}

function PageLoader() {
  return (
    <div className="flex min-h-[240px] items-center justify-center text-sm text-text-muted">
      Loading workspace view...
    </div>
  );
}

/** Re-triggers Magic UI BlurFade on initial open, reload, and every route change. */
function RouteBlurFade({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return (
    <BlurFade key={pathname} duration={0.38} offset={8} direction="up" blur="5px">
      {children}
    </BlurFade>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AppContent() {
  const user = useAppStore((s) => s.user);
  const authChecked = useAppStore((s) => s.authChecked);
  const setUser = useAppStore((s) => s.setUser);
  const setAuthChecked = useAppStore((s) => s.setAuthChecked);
  const resetSessionState = useAppStore((s) => s.resetSessionState);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      queryClient.clear();
      resetSessionState();
    });
    return () => setUnauthorizedHandler(null);
  }, [resetSessionState]);

  useEffect(() => {
    let active = true;
    api.auth
      .me()
      .then((u) => {
        if (active) setUser(u);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, [setAuthChecked, setUser]);

  useEffect(() => {
    if (authChecked && !user) {
      document.title = "Sign In — FileSaathi";
    }
  }, [authChecked, user]);

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-text-muted">
        Initializing FileSaathi workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <ErrorBoundary>
        <AuthPage />
      </ErrorBoundary>
    );
  }

  return (
    <BrowserRouter>
      <RouteTitleUpdater />
      <AppShell>
        <ErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <RouteBlurFade>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/documents" element={<DocumentsPage />} />
                <Route path="/viewer" element={<DocumentViewerPage />} />
                <Route path="/viewer/:documentId" element={<DocumentViewerPage />} />
                <Route path="/chat" element={<ChatPage />} />
                <Route path="/compare" element={<ComparePage />} />
                <Route path="/summarizer" element={<SummarizerPage />} />
                <Route path="/study" element={<StudyAssistantPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </RouteBlurFade>
          </Suspense>
        </ErrorBoundary>
      </AppShell>
    </BrowserRouter>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <GlobalButtonRipple />
        <AppContent />
        {import.meta.env.DEV && <DevGridOverlay />}
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
