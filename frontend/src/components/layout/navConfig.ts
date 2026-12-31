export interface NavLinkItem {
  to: string;
  label: string;
  end?: boolean;
}

export const PRIMARY_NAV_ITEMS: NavLinkItem[] = [
  { to: "/", label: "Home", end: true },
  { to: "/documents", label: "Documents" },
  { to: "/chat", label: "Ask AI" },
];

export type ToolIconKey = "file-text" | "files" | "graduation-cap";

export interface ToolNavMenuItem extends NavLinkItem {
  description: string;
  cta: string;
  iconKey: ToolIconKey;
}

export const TOOLS_MENU_ITEMS: ToolNavMenuItem[] = [
  {
    to: "/summarizer",
    label: "Summarize & Explain",
    description: "Turn lengthy documents into clear summaries and explanations.",
    cta: "Open tool",
    iconKey: "file-text",
  },
  {
    to: "/compare",
    label: "Compare Files",
    description: "Identify differences and similarities between two documents.",
    cta: "Compare docs",
    iconKey: "files",
  },
  {
    to: "/study",
    label: "Study Helper",
    description: "Understand concepts and study more effectively using your documents.",
    cta: "Start studying",
    iconKey: "graduation-cap",
  },
];

export const INSIGHTS_NAV_ITEM: NavLinkItem = {
  to: "/analytics",
  label: "Insights",
};

export const SETTINGS_NAV_ITEM: NavLinkItem = {
  to: "/settings",
  label: "Settings",
};

export function isToolsRoute(pathname: string): boolean {
  return TOOLS_MENU_ITEMS.some(
    (item) => pathname === item.to || pathname.startsWith(`${item.to}/`)
  );
}

export type ActiveNavKey =
  | "home"
  | "documents"
  | "chat"
  | "tools"
  | "insights"
  | "settings"
  | null;

export function getActiveNavKey(pathname: string): ActiveNavKey {
  if (pathname === "/") return "home";
  if (pathname === "/documents" || pathname.startsWith("/documents/")) return "documents";
  if (pathname === "/chat" || pathname.startsWith("/chat/")) return "chat";
  if (isToolsRoute(pathname)) return "tools";
  if (pathname === "/analytics" || pathname.startsWith("/analytics/")) return "insights";
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings";
  return null;
}

export function getUserInitials(displayName?: string | null, email?: string | null): string {
  const source = (displayName || "").trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  const mail = (email || "").split("@")[0].trim();
  if (mail) {
    return mail.slice(0, 2).toUpperCase();
  }
  return "U";
}
