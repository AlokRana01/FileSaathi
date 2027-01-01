import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { Menu } from "lucide-react";
import { FloatingNavbar } from "./FloatingNavbar";
import { Sidebar } from "./Sidebar";
import { Footer } from "./Footer";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import { FileSaathiLogoHorizontal } from "@/components/brand/FileSaathiBrandMarks";
import { Drawer } from "@/components/ui/Drawer";
import { ToastViewport } from "@/components/ui/ToastViewport";
import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { useTheme } from "@/components/theme/ThemeProvider";
import { useAppStore } from "@/store/useAppStore";
import { ThemeAwareBackground } from "./ThemeAwareBackground";

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const isViewerRoute = pathname.startsWith("/viewer");
  const { theme, setTheme } = useTheme();
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const viewerTarget = useAppStore((s) => s.viewerTarget);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex h-screen w-full overflow-hidden bg-canvas text-text-primary">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-brand-deep focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:ring-2 focus:ring-brand-bright"
        >
          Skip to content
        </a>

        {/* Desktop & Laptop floating pill navbar (>= 1024px) */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-20 hidden h-20 bg-gradient-to-b from-canvas/95 via-canvas/70 to-transparent lg:block"
        />
        <FloatingNavbar />

        {/* Mobile & Tablet slide-over navigation drawer (< 1024px) */}
        <Drawer
          open={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
          ariaLabel="Navigation menu"
          side="left"
          visibilityClassName="lg:hidden"
        >
          <Sidebar mobile onNavigate={() => setMobileNavOpen(false)} />
        </Drawer>

        {/* Main viewport with isolated canvas + theme-aware Aurora & dot-matrix reveal */}
        <div className="relative isolate z-10 flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
          {!isViewerRoute && <ThemeAwareBackground variant="absolute" />}

          {/* Mobile & Tablet top header (< 1024px) */}
          <header className="relative z-10 flex shrink-0 items-center justify-between border-b border-subtle bg-surface/95 py-4 backdrop-blur-sm lg:hidden" style={{ paddingInline: "var(--fs-grid-margin)" }}>
            <FileSaathiLogoHorizontal variant={theme} height={24} />
            <div className="flex items-center gap-2">
              <AnimatedThemeToggler
                theme={theme}
                onThemeChange={setTheme}
                duration={400}
                variant="circle"
                className="h-9 w-9"
              />
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-strong bg-surface-elevated p-2 text-text-primary transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                <Menu className="h-4 w-4" />
              </button>
            </div>
          </header>

          <main
            id="main-content"
            tabIndex={-1}
            className={`relative z-10 flex flex-1 flex-col overflow-y-auto overflow-x-hidden focus:outline-none lg:pt-[96px] ${
              isViewerRoute ? "bg-canvas" : ""
            }`}
          >
            <div className="fs-container flex-1 py-4 sm:py-6 lg:pt-0 lg:pb-6">{children}</div>
            <Footer />
          </main>
        </div>

        {viewerTarget && <DocumentViewerModal />}

        <ToastViewport toasts={toasts} onDismiss={dismissToast} />
      </div>
    </MotionConfig>
  );
};
