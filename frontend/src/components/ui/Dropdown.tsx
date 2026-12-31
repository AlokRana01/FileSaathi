import React, { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { getNextRovingIndex } from "@/lib/a11y";

export interface DropdownItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  tone?: "default" | "danger";
  onSelect: () => void;
}

interface DropdownProps {
  triggerLabel: React.ReactNode;
  ariaLabel?: string;
  items: DropdownItem[];
  align?: "left" | "right";
  triggerClassName?: string;
  menuClassName?: string;
  showChevron?: boolean;
  disabled?: boolean;
}

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const Dropdown: React.FC<DropdownProps> = ({
  triggerLabel,
  ariaLabel,
  items,
  align = "right",
  triggerClassName,
  menuClassName,
  showChevron = true,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const getEnabledButtons = () => {
    if (!menuRef.current) return [];
    return Array.from(
      menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
    );
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      window.requestAnimationFrame(() => {
        const btns = getEnabledButtons();
        if (btns.length === 0) return;
        const idx = e.key === "ArrowUp" ? btns.length - 1 : 0;
        btns[idx].focus();
      });
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    const btns = getEnabledButtons();
    const cur = btns.indexOf(document.activeElement as HTMLButtonElement);
    const next = getNextRovingIndex(e.key, cur, btns.length, "vertical");
    if (next !== null) {
      e.preventDefault();
      btns[next].focus();
    }
  };

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "fs-press inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-strong bg-surface-elevated px-3 text-xs font-medium text-text-primary",
          "hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45",
          triggerClassName
        )}
      >
        {triggerLabel}
        {showChevron && (
          <ChevronDown
            aria-hidden="true"
            className={cn("h-3.5 w-3.5 text-text-muted transition-transform", open && "rotate-180")}
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={ariaLabel}
            onKeyDown={handleMenuKeyDown}
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.14, ease: EASE_OUT }}
            className={cn(
              "absolute top-[calc(100%+6px)] z-40 min-w-[180px] rounded-xl border border-strong bg-surface-elevated p-1.5 shadow-elevated",
              align === "right" ? "right-0" : "left-0",
              menuClassName
            )}
          >
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                  item.onSelect();
                }}
                className={cn(
                  "fs-press flex min-h-[36px] w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-medium",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright",
                  "disabled:pointer-events-none disabled:opacity-45",
                  item.tone === "danger"
                    ? "text-danger-text hover:bg-danger/15"
                    : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                )}
              >
                {item.icon && <span className="shrink-0" aria-hidden="true">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
