import React from "react";
import { NavLink } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  BookOpen,
  Eye,
  FileText,
  GitCompare,
  GraduationCap,
  Home,
  LogOut,
  MessageSquareText,
  Settings,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import ShinyText from "@/components/reactbits/ShinyText";
import { KnowviaLogoHorizontal } from "@/components/brand/KnowviaBrandMarks";

const NAV_GROUPS = [
  {
    group: "Workspace",
    items: [
      { to: "/", label: "Home", icon: Home },
      { to: "/documents", label: "My Documents", icon: FileText },
      { to: "/viewer", label: "Document Viewer", icon: Eye },
    ],
  },
  {
    group: "Ask & Understand",
    items: [
      { to: "/chat", label: "Ask AI", icon: MessageSquareText },
      { to: "/summarizer", label: "Summarize & Explain", icon: BookOpen },
      { to: "/compare", label: "Compare Files", icon: GitCompare },
      { to: "/study", label: "Study Helper", icon: GraduationCap },
    ],
  },
  {
    group: "Insights & Setup",
    items: [
      { to: "/analytics", label: "Document Insights", icon: BarChart3 },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

interface SidebarProps {
  onNavigate?: () => void;
  mobile?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({ onNavigate, mobile = false }) => {
  const qc = useQueryClient();
  const user = useAppStore((s) => s.user);
  const resetSessionState = useAppStore((s) => s.resetSessionState);
  const showToast = useAppStore((s) => s.showToast);

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // Clear local client state cleanly even if session already expired
    } finally {
      qc.clear();
      window.history.replaceState(null, "", "/");
      resetSessionState();
      onNavigate?.();
      showToast("Signed out safely.", "info");
    }
  };

  return (
    <aside
      className={cn(
        "flex h-full w-64 shrink-0 flex-col border-r border-slate-800/80 bg-[#141821]",
        mobile ? "shadow-2xl" : "h-screen"
      )}
    >
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
        <div className="min-w-0">
          <KnowviaLogoHorizontal variant="dark" height={28} />
          <div className="mt-1 pl-0.5 text-[11px] font-medium tracking-wide text-[#A5B4FC]/85">
            Ask. Explore. Understand.
          </div>
        </div>
        {mobile && onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#1B2230] hover:text-[#F8FAFC]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {NAV_GROUPS.map((section) => (
          <div key={section.group}>
            <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]/70">
              {section.group}
            </div>
            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    onClick={() => onNavigate?.()}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        isActive
                          ? "bg-[#6366F1]/15 text-[#F8FAFC] border border-[#6366F1]/30"
                          : "text-[#94A3B8] hover:bg-[#1B2230] hover:text-[#F8FAFC]"
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-800/80 p-4 space-y-3 text-xs text-[#94A3B8]">
        {user && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0D12] px-3 py-2">
            <div className="min-w-0">
              <div className="truncate font-medium text-[#F8FAFC]">{user.display_name}</div>
              <div className="truncate text-[11px] text-[#94A3B8]">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Sign out"
              title="Sign out"
              className="shrink-0 rounded-md p-1.5 text-[#94A3B8] hover:bg-[#1B2230] hover:text-red-300 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span>Answer Quality</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
            <ShinyText
              text="Source-Checked"
              color="#22C55E"
              shineColor="#A7F3D0"
              speed={3}
              className="text-xs font-medium"
            />
          </span>
        </div>
      </div>
    </aside>
  );
};
