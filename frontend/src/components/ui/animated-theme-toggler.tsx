import React, { useCallback, useRef } from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export type ThemeValue = "light" | "dark";

export interface AnimatedThemeTogglerProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  /** Controlled theme value supplied by ThemeProvider. */
  theme: ThemeValue;
  /** Controlled callback invoked when the user toggles the theme. */
  onThemeChange: (next: ThemeValue) => void;
  /** Circle clip-path animation duration in milliseconds. */
  duration?: number;
  /** Transition shape variant (circle reveal from button position). */
  variant?: "circle";
}

/**
 * Magic UI Animated Theme Toggler adapted for controlled React state.
 * Uses the native View Transitions API to reveal the incoming theme with a
 * smooth expanding circle originating from the toggle button center.
 * Falls back cleanly when View Transitions are unavailable or when
 * prefers-reduced-motion: reduce is active.
 */
export const AnimatedThemeToggler: React.FC<AnimatedThemeTogglerProps> = ({
  theme,
  onThemeChange,
  duration = 400,
  variant: _variant = "circle",
  className,
  onClick,
  ...props
}) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isDark = theme === "dark";

  const handleToggle = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      if (e.defaultPrevented) return;

      const next: ThemeValue = isDark ? "light" : "dark";
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      const startViewTransition = (
        document as Document & {
          startViewTransition?: (cb: () => void) => { ready: Promise<void> };
        }
      ).startViewTransition?.bind(document);

      if (!startViewTransition || prefersReduced || !buttonRef.current) {
        onThemeChange(next);
        return;
      }

      const rect = buttonRef.current.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const transition = startViewTransition(() => {
        flushSync(() => {
          onThemeChange(next);
        });
      });

      try {
        await transition.ready;
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration,
            easing: "ease-in-out",
            pseudoElement: "::view-transition-new(root)",
          }
        );
      } catch {
        // Fallback silently if transition is interrupted by rapid toggling
      }
    },
    [duration, isDark, onClick, onThemeChange]
  );

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={(e) => void handleToggle(e)}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={!isDark}
      data-no-ripple="true"
      className={cn(
        "fs-press relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-subtle bg-surface-elevated text-text-secondary transition-colors hover:border-brand/50 hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
        className
      )}
      {...props}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-insight transition-transform duration-200" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-brand-bright transition-transform duration-200" aria-hidden="true" />
      )}
    </button>
  );
};
