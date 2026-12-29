import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { Menu } from "lucide-react";
import { FloatingNavbar } from "./FloatingNavbar";
import { Sidebar } from "./Sidebar";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import { FileSaathiLogoHorizontal } from "@/components/brand/FileSaathiBrandMarks";
import { useAppStore } from "@/store/useAppStore";
import Aurora from "@/components/reactbits/Aurora";
import DotGrid from "@/components/reactbits/DotGrid";
import TargetCursor from "@/components/reactbits/TargetCursor";

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const isViewerRoute = pathname.startsWith("/viewer");
  const toast = useAppStore((s) => s.toast);
  const viewerTarget = useAppStore((s) => s.viewerTarget);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative flex h-screen w-full overflow-hidden bg-[#0B0D12] text-[#F8FAFC]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-[#6366F1] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <TargetCursor
        targetSelector="a, button:not(:disabled), [role='button'], [role='menuitem'], [role='switch'], select, .cursor-target"
        spinDuration={2.2}
        hoverDuration={0.18}
        parallaxOn={true}
        hideDefaultCursor={false}
        size={32}
        cornerSize={10}
        thickness={2.5}
        padding={5}
        matchRadius={true}
        dotSize={4}
        blendMode="difference"
      />
      {/* Desktop & Laptop floating pill navbar (>= 1024px) */}
      <FloatingNavbar />

      {/* Mobile & Tablet slide-over navigation drawer (< 1024px) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-50 h-full">
            <Sidebar mobile onNavigate={() => setMobileNavOpen(false)} />
          </div>
        </div>
      )}

      {/* Main viewport with isolated solid dark backing + React Bits Aurora & DotGrid */}
      <div className="relative isolate z-10 flex min-w-0 flex-1 flex-col overflow-hidden bg-[#0B0D12]">
        {!isViewerRoute && (
          <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
            <Aurora
              colorStops={["#101827", "#4F46E5", "#6366F1", "#A5B4FC"]}
              amplitude={0.95}
              blend={0.55}
              speed={0.45}
              height={0.55}
              scale={1.05}
              glow={0.45}
              layers={2}
              direction="top"
              mouseInteraction={true}
              intro={false}
              opacity={0.48}
            />
            <div className="absolute inset-0">
              <DotGrid
                dotSize={2.2}
                gap={32}
                baseColor="#334155"
                activeColor="#818CF8"
                proximity={100}
                opacity={0.22}
                fade={0.95}
                mouseInteraction={true}
                clickShock={false}
                intro={false}
              />
            </div>
          </div>
        )}

        {/* Mobile & Tablet top header (< 1024px) */}
        <header className="relative z-10 flex shrink-0 items-center justify-between border-b border-slate-800/80 bg-[#141821]/95 px-4 py-3 backdrop-blur-sm lg:hidden">
          <FileSaathiLogoHorizontal variant="dark" height={24} />
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-lg border border-slate-700/80 bg-[#1B2230] p-2 text-[#F8FAFC] hover:bg-slate-800"
          >
            <Menu className="h-4 w-4" />
          </button>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className={`relative z-10 flex-1 overflow-y-auto overflow-x-hidden focus:outline-none lg:pt-[84px] ${
            isViewerRoute ? "bg-[#0B0D12]" : ""
          }`}
        >
          <div className="mx-auto max-w-[1440px] p-4 sm:p-6">{children}</div>
        </main>
      </div>

      {viewerTarget && <DocumentViewerModal />}

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border px-4 py-2.5 text-sm shadow-lg ${
            toast.type === "error"
              ? "border-red-500/40 bg-[#1B2230] text-red-300"
              : toast.type === "success"
              ? "border-[#22C55E]/40 bg-[#1B2230] text-emerald-300"
              : "border-[#6366F1]/40 bg-[#1B2230] text-[#F8FAFC]"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
    </MotionConfig>
  );
};
