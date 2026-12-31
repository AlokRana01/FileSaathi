import React, { useRef } from "react";
import { cn } from "@/lib/utils";
import { getNextRovingIndex } from "@/lib/a11y";

export interface TabOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

interface TabsProps<T extends string = string> {
  options: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  variant?: "pill" | "underline";
  fullWidth?: boolean;
  className?: string;
}

export function Tabs<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  variant = "pill",
  fullWidth = false,
  className,
}: TabsProps<T>) {
  const listRef = useRef<HTMLDivElement | null>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    const enabledIndices = options
      .map((opt, idx) => (opt.disabled ? -1 : idx))
      .filter((idx) => idx !== -1);
    const posInEnabled = enabledIndices.indexOf(currentIdx);
    const nextEnabledPos = getNextRovingIndex(e.key, posInEnabled, enabledIndices.length, "horizontal");
    if (nextEnabledPos === null) return;

    e.preventDefault();
    const nextIdx = enabledIndices[nextEnabledPos];
    const nextOpt = options[nextIdx];
    onChange(nextOpt.value);
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[nextIdx]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        variant === "pill"
          ? "inline-flex flex-wrap items-center gap-1 rounded-lg border border-subtle bg-canvas p-1"
          : "inline-flex flex-wrap items-center gap-1 border-b border-subtle",
        fullWidth && "flex w-full",
        className
      )}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "fs-press inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright focus-visible:ring-offset-1 focus-visible:ring-offset-canvas",
              "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45",
              fullWidth && "flex-1",
              variant === "pill"
                ? cn(
                    "min-h-[32px] rounded-md px-3 py-1.5 text-xs",
                    active
                      ? "bg-brand-deep text-white shadow-sm"
                      : "text-text-muted hover:bg-surface-elevated hover:text-text-primary"
                  )
                : cn(
                    "-mb-px min-h-[36px] border-b-2 px-3 py-2 text-xs",
                    active
                      ? "border-brand-bright text-brand-bright"
                      : "border-transparent text-text-muted hover:border-strong hover:text-text-primary"
                  )
            )}
          >
            {opt.icon && <span className="shrink-0" aria-hidden="true">{opt.icon}</span>}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
