import React, { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, LogOut, SlidersHorizontal } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { FileSaathiLogoHorizontal } from "@/components/brand/FileSaathiBrandMarks";
import { useAppStore } from "@/store/useAppStore";
import {
  getActiveNavKey,
  getUserInitials,
  INSIGHTS_NAV_ITEM,
  PRIMARY_NAV_ITEMS,
  SETTINGS_NAV_ITEM,
  TOOLS_MENU_ITEMS,
} from "./navConfig";

type OpenMenu = "tools" | "account" | null;

interface RippleState {
  id: number;
  x: number;
  y: number;
}

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

function useClickRipple() {
  const [ripple, setRipple] = useState<RippleState | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const triggerRipple = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
    const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
    const id = Date.now() + Math.random();
    setRipple({ id, x, y });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setRipple(null), 260);
  };

  const rippleEl = ripple ? (
    <span
      key={ripple.id}
      aria-hidden="true"
      className="nav-ripple pointer-events-none absolute rounded-full bg-white/30"
      style={{
        left: `${ripple.x}px`,
        top: `${ripple.y}px`,
        width: "44px",
        height: "44px",
        marginLeft: "-22px",
        marginTop: "-22px",
      }}
    />
  ) : null;

  return { triggerRipple, rippleEl };
}

interface PillLinkProps {
  to: string;
  label: string;
  active: boolean;
  onNavigate?: () => void;
}

const PillNavLink: React.FC<PillLinkProps> = ({ to, label, active, onNavigate }) => {
  const { triggerRipple, rippleEl } = useClickRipple();
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      onClick={(e) => {
        triggerRipple(e);
        onNavigate?.();
      }}
      className={cn(
        "floating-nav-item group relative inline-flex min-h-[44px] shrink-0 items-center justify-center overflow-hidden rounded-full px-4 text-sm font-medium whitespace-nowrap select-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#818CF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10141F]",
        active ? "text-[#F8FAFC]" : "text-[#CBD5E1] hover:text-[#F8FAFC]"
      )}
    >
      {active && (
        <motion.span
          layoutId="floating-nav-active-pill"
          transition={{ duration: 0.22, ease: EASE_OUT }}
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[#3A3D6E]/80"
        />
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full bg-white/[0.08] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
      />
      {rippleEl}
      <span className="relative z-10">{label}</span>
    </Link>
  );
};

export const FloatingNavbar: React.FC = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useAppStore((s) => s.user);
  const resetSessionState = useAppStore((s) => s.resetSessionState);
  const showToast = useAppStore((s) => s.showToast);

  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const toolsBtnRef = useRef<HTMLButtonElement | null>(null);
  const accountBtnRef = useRef<HTMLButtonElement | null>(null);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const toolsCloseTimerRef = useRef<number | null>(null);
  const toolsOpenedByHoverRef = useRef(false);
  const toolsMenuId = useId();
  const accountMenuId = useId();

  useEffect(() => {
    return () => {
      if (toolsCloseTimerRef.current !== null) window.clearTimeout(toolsCloseTimerRef.current);
    };
  }, []);

  const clearToolsCloseTimer = () => {
    if (toolsCloseTimerRef.current !== null) {
      window.clearTimeout(toolsCloseTimerRef.current);
      toolsCloseTimerRef.current = null;
    }
  };

  const handleToolsPointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    clearToolsCloseTimer();
    if (openMenu !== "tools") {
      toolsOpenedByHoverRef.current = true;
      setOpenMenu("tools");
    }
  };

  const handleToolsPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || !toolsOpenedByHoverRef.current) return;
    clearToolsCloseTimer();
    toolsCloseTimerRef.current = window.setTimeout(() => {
      toolsOpenedByHoverRef.current = false;
      setOpenMenu((prev) => (prev === "tools" ? null : prev));
    }, 140);
  };

  const { triggerRipple: toolsRipple, rippleEl: toolsRippleEl } = useClickRipple();
  const { triggerRipple: settingsRipple, rippleEl: settingsRippleEl } = useClickRipple();
  const { triggerRipple: accountRipple, rippleEl: accountRippleEl } = useClickRipple();

  const activeKey = getActiveNavKey(pathname);
  const toolsActive = activeKey === "tools";
  const settingsActive = activeKey === "settings";
  const initials = getUserInitials(user?.display_name, user?.email);

  // Close menus on route change
  useEffect(() => {
    clearToolsCloseTimer();
    toolsOpenedByHoverRef.current = false;
    setOpenMenu(null);
  }, [pathname]);

  // Reset hover-open state whenever Tools is no longer the active menu
  useEffect(() => {
    if (openMenu !== "tools") {
      clearToolsCloseTimer();
      toolsOpenedByHoverRef.current = false;
    }
  }, [openMenu]);

  // Close on Escape (returning focus to trigger) and outside click
  useEffect(() => {
    if (!openMenu) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        const returnBtn = openMenu === "tools" ? toolsBtnRef.current : accountBtnRef.current;
        setOpenMenu(null);
        returnBtn?.focus();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [openMenu]);

  // Focus first item when opening menu via keyboard ArrowDown
  const handleTriggerKeyDown = (
    menu: Exclude<OpenMenu, null>,
    e: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (menu === "tools") {
        clearToolsCloseTimer();
        toolsOpenedByHoverRef.current = false;
      }
      const focusFirst = () => {
        const container = menu === "tools" ? toolsMenuRef.current : accountMenuRef.current;
        const first = container?.querySelector<HTMLElement>('[role="menuitem"]');
        first?.focus();
      };
      if (openMenu === menu) {
        focusFirst();
      } else {
        setOpenMenu(menu);
        window.requestAnimationFrame(focusFirst);
      }
    }
  };

  const handleMenuKeyDown = (
    menu: Exclude<OpenMenu, null>,
    e: React.KeyboardEvent<HTMLDivElement>
  ) => {
    const container = menu === "tools" ? toolsMenuRef.current : accountMenuRef.current;
    if (!container) return;
    const items = Array.from(container.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    if (items.length === 0) return;
    const curIdx = items.indexOf(document.activeElement as HTMLElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(curIdx + 1) % items.length].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(curIdx - 1 + items.length) % items.length].focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (e.key === "Tab") {
      setOpenMenu(null);
    }
  };

  const handleLogout = async () => {
    setOpenMenu(null);
    try {
      await api.auth.logout();
    } catch {
      // Clear local client state cleanly even if session already expired
    } finally {
      qc.clear();
      window.history.replaceState(null, "", "/");
      resetSessionState();
      showToast("Signed out safely.", "info");
    }
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-30 hidden justify-center px-4 lg:flex">
      <motion.nav
        ref={navRef}
        aria-label="Primary navigation"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: EASE_OUT }}
        className="pointer-events-auto relative flex items-center gap-1 rounded-full border border-slate-700/70 bg-[#10141F]/90 px-3 py-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.5)] backdrop-blur-md"
      >
        {/* Brand Logo */}
        <Link
          to="/"
          aria-label="FileSaathi Home"
          className="floating-nav-item inline-flex min-h-[44px] shrink-0 items-center rounded-full px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#818CF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10141F]"
        >
          <FileSaathiLogoHorizontal variant="dark" height={26} />
        </Link>

        {/* Primary Links */}
        {PRIMARY_NAV_ITEMS.map((item) => {
          const isActive = item.end
            ? pathname === item.to
            : pathname === item.to || pathname.startsWith(`${item.to}/`);
          return (
            <PillNavLink
              key={item.to}
              to={item.to}
              label={item.label}
              active={isActive}
              onNavigate={() => setOpenMenu(null)}
            />
          );
        })}

        {/* Tools Dropdown Trigger (opens on hover, click, and keyboard) */}
        <div
          className="relative"
          onPointerEnter={handleToolsPointerEnter}
          onPointerLeave={handleToolsPointerLeave}
        >
          <button
            ref={toolsBtnRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={openMenu === "tools"}
            aria-controls={toolsMenuId}
            data-active={toolsActive ? "true" : "false"}
            onClick={(e) => {
              toolsRipple(e);
              clearToolsCloseTimer();
              if (openMenu === "tools" && toolsOpenedByHoverRef.current) {
                toolsOpenedByHoverRef.current = false;
                return;
              }
              toolsOpenedByHoverRef.current = false;
              setOpenMenu((prev) => (prev === "tools" ? null : "tools"));
            }}
            onKeyDown={(e) => handleTriggerKeyDown("tools", e)}
            className={cn(
              "floating-nav-item group relative inline-flex min-h-[44px] shrink-0 items-center gap-1.5 overflow-hidden rounded-full px-4 text-sm font-medium whitespace-nowrap select-none",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#818CF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10141F]",
              toolsActive || openMenu === "tools"
                ? "text-[#F8FAFC]"
                : "text-[#CBD5E1] hover:text-[#F8FAFC]"
            )}
          >
            {toolsActive && (
              <motion.span
                layoutId="floating-nav-active-pill"
                transition={{ duration: 0.22, ease: EASE_OUT }}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-[#3A3D6E]/80"
              />
            )}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-white/[0.08] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
            />
            {toolsRippleEl}
            <span className="relative z-10">Tools</span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "floating-nav-chevron relative z-10 h-3.5 w-3.5",
                openMenu === "tools" && "rotate-180"
              )}
            />
          </button>

          <AnimatePresence>
            {openMenu === "tools" && (
              <motion.div
                ref={toolsMenuRef}
                id={toolsMenuId}
                role="menu"
                aria-label="Tools menu"
                onKeyDown={(e) => handleMenuKeyDown("tools", e)}
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                style={{ transformOrigin: "top left" }}
                className="absolute left-0 top-[calc(100%+12px)] z-40 min-w-[220px] rounded-2xl border border-slate-700/70 bg-[#141926]/95 p-2 shadow-[0_18px_48px_rgba(0,0,0,0.55)] backdrop-blur-md before:absolute before:-top-3 before:inset-x-0 before:h-3 before:content-['']"
              >
                {TOOLS_MENU_ITEMS.map((item, idx) => {
                  const itemActive =
                    pathname === item.to || pathname.startsWith(`${item.to}/`);
                  return (
                    <motion.div
                      key={item.to}
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -2 }}
                      transition={{
                        duration: 0.16,
                        delay: idx * 0.03,
                        ease: EASE_OUT,
                      }}
                    >
                      <Link
                        to={item.to}
                        role="menuitem"
                        aria-current={itemActive ? "page" : undefined}
                        onClick={() => setOpenMenu(null)}
                        className={cn(
                          "floating-nav-item flex min-h-[44px] w-full items-center rounded-xl px-4 text-sm font-medium transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#818CF8]",
                          itemActive
                            ? "bg-[#3A3D6E]/75 text-[#F8FAFC]"
                            : "text-[#CBD5E1] hover:bg-white/[0.08] hover:text-[#F8FAFC]"
                        )}
                      >
                        {item.label}
                      </Link>
                    </motion.div>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Insights */}
        <PillNavLink
          to={INSIGHTS_NAV_ITEM.to}
          label={INSIGHTS_NAV_ITEM.label}
          active={activeKey === "insights"}
          onNavigate={() => setOpenMenu(null)}
        />

        {/* Divider */}
        <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-slate-700/70" />

        {/* Settings circular button */}
        <Link
          to={SETTINGS_NAV_ITEM.to}
          aria-label="Settings"
          title="Settings"
          aria-current={settingsActive ? "page" : undefined}
          onClick={(e) => {
            settingsRipple(e);
            setOpenMenu(null);
          }}
          className={cn(
            "floating-nav-item group relative inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border select-none",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#818CF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10141F]",
            settingsActive
              ? "border-[#6366F1]/70 text-[#F8FAFC]"
              : "border-slate-700/70 bg-[#151A27] text-[#CBD5E1] hover:text-[#F8FAFC]"
          )}
        >
          {settingsActive && (
            <motion.span
              layoutId="floating-nav-active-pill"
              transition={{ duration: 0.22, ease: EASE_OUT }}
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[#3A3D6E]/80"
            />
          )}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full bg-white/[0.08] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          />
          {settingsRippleEl}
          <SlidersHorizontal className="relative z-10 h-4 w-4" />
        </Link>

        {/* Account Menu circular avatar button */}
        <div className="relative">
          <button
            ref={accountBtnRef}
            type="button"
            aria-label="Account menu"
            aria-haspopup="menu"
            aria-expanded={openMenu === "account"}
            aria-controls={accountMenuId}
            onClick={(e) => {
              accountRipple(e);
              setOpenMenu((prev) => (prev === "account" ? null : "account"));
            }}
            onKeyDown={(e) => handleTriggerKeyDown("account", e)}
            className={cn(
              "floating-nav-item group relative inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border text-xs font-semibold tracking-wide select-none",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#818CF8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10141F]",
              openMenu === "account"
                ? "border-[#6366F1]/70 bg-[#252B42] text-[#F8FAFC]"
                : "border-slate-700/70 bg-[#151A27] text-[#F8FAFC]"
            )}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-white/[0.08] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
            />
            {accountRippleEl}
            <span className="relative z-10">{initials}</span>
          </button>

          <AnimatePresence>
            {openMenu === "account" && (
              <motion.div
                ref={accountMenuRef}
                id={accountMenuId}
                role="menu"
                aria-label="Account menu"
                onKeyDown={(e) => handleMenuKeyDown("account", e)}
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                style={{ transformOrigin: "top right" }}
                className="absolute right-0 top-[calc(100%+12px)] z-40 min-w-[230px] rounded-2xl border border-slate-700/70 bg-[#141926]/95 p-2 shadow-[0_18px_48px_rgba(0,0,0,0.55)] backdrop-blur-md"
              >
                {user && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.16, ease: EASE_OUT }}
                    className="mb-1 border-b border-slate-800/80 px-3.5 py-2.5"
                  >
                    <div className="truncate text-sm font-semibold text-[#F8FAFC]">
                      {user.display_name}
                    </div>
                    <div className="truncate text-xs text-[#94A3B8]">{user.email}</div>
                  </motion.div>
                )}
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -2 }}
                  transition={{ duration: 0.16, delay: 0.03, ease: EASE_OUT }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      navigate("/settings");
                    }}
                    className="floating-nav-item flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3.5 text-sm font-medium text-[#CBD5E1] transition-colors hover:bg-white/[0.08] hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#818CF8]"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    Settings
                  </button>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -2 }}
                  transition={{ duration: 0.16, delay: 0.06, ease: EASE_OUT }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    className="floating-nav-item flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3.5 text-sm font-medium text-red-300 transition-colors hover:bg-red-500/15 hover:text-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.nav>
    </div>
  );
};
