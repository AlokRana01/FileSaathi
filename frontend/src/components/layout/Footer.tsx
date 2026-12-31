import React from "react";
import { cn } from "@/lib/utils";

interface FooterProps {
  className?: string;
}

/**
 * Shared single-line compact footer rendered across all authenticated routes
 * (via AppShell) and the unauthenticated landing/auth page (via AuthPage).
 * Theme-aware via semantic tokens; never sticky or fixed.
 */
export const Footer: React.FC<FooterProps> = ({ className }) => (
  <footer
    className={cn(
      "w-full shrink-0 border-t border-subtle bg-transparent py-3.5 text-center text-xs text-text-muted",
      className
    )}
    style={{ paddingInline: "var(--fs-grid-margin)" }}
  >
    <p className="mx-auto max-w-grid leading-relaxed sm:whitespace-nowrap">
      <span>Designed &amp; Developed by Alok Rana</span>
      <span aria-hidden="true"> · </span>
      <span className="whitespace-nowrap">MSc Data Science Project · © 2026 FileSaathi</span>
    </p>
  </footer>
);
