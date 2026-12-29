import React from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actions,
  className,
}) => (
  <div
    className={cn(
      "flex flex-col items-center justify-center rounded-xl border border-subtle bg-surface px-6 py-10 text-center",
      className
    )}
  >
    {icon && (
      <div
        className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-brand/30 bg-brand/15 text-brand-bright"
        aria-hidden="true"
      >
        {icon}
      </div>
    )}
    <h3 className="font-display text-base font-semibold text-text-primary">{title}</h3>
    {description && (
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-text-muted">{description}</p>
    )}
    {actions && <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
  </div>
);
