import React from "react";
import { NavLink } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Eye,
  Files,
  FileText,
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
import { useTheme } from "@/components/theme/ThemeProvider";
import { FileSaathiLogoHorizontal } from "@/components/brand/FileSaathiBrandMarks";
import { TOOLS_MENU_ITEMS, type ToolIconKey } from "./navConfig";

const TOOL_ICONS: Record<ToolIconKey, React.ElementType> = {
  "file-text": FileText,
  files: Files,
  "graduation-cap": GraduationCap,
};

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{ to: string; label: string; icon: React.ElementType; description?: string }>;
}> = [
  {
    group: "Workspace",
    items: [
      { to: "/", label: "Home", icon: Home },
      { to: "/documents", label: "My Documents", icon: FileText },
      { to: "/viewer", label: "Document Viewer", icon: Eye },
      { to: "/chat", label: "Ask AI", icon: MessageSquareText },
    ],
  },
  {
    group: "Tools",
    items: TOOLS_MENU_ITEMS.map((item) => ({
      to: item.to,
      label: item.label,
      description: item.description,
      icon: TOOL_ICONS[item.iconKey],
    })),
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
  const { theme } = useTheme();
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
        "flex h-full w-64 shrink-0 flex-col border-r border-subtle bg-surface",
        mobile ? "shadow-elevated" : "h-screen"
      )}
    >
      <div className="flex items-center justify-between border-b border-subtle px-5 py-4">
        <div className="min-w-0">
          <FileSaathiLogoHorizontal variant={theme} height={28} />
          <div className="fs-caption mt-1 pl-0.5 font-medium text-brand-bright/85">
            Ask. Explore. Understand.
          </div>
        </div>
        {mobile && onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-elevated hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {NAV_GROUPS.map((section) => (
          <div key={section.group}>
            <div className="fs-eyebrow mb-2 px-3 text-text-muted/80">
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
                        "flex min-h-[40px] gap-3 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright",
                        item.description ? "items-start" : "items-center",
                        isActive
                          ? "border-brand/35 bg-brand/15 text-text-primary"
                          : "border-transparent text-text-secondary hover:bg-surface-elevated hover:text-text-primary"
                      )
                    }
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        item.description && "mt-0.5 text-brand-bright"
                      )}
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{item.label}</span>
                      {item.description && (
                        <span className="mt-0.5 block text-[11px] font-normal leading-snug text-text-muted">
                          {item.description}
                        </span>
                      )}
                    </span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-subtle p-4 text-xs text-text-muted">
        {user && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-subtle bg-canvas px-3 py-2">
            <div className="min-w-0">
              <div className="truncate font-medium text-text-primary">{user.display_name}</div>
              <div className="fs-caption truncate text-text-muted">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Sign out"
              title="Sign out"
              className="shrink-0 rounded-md p-2 text-text-muted transition-colors hover:bg-surface-hover hover:text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
