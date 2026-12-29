import React from "react";
import { cn } from "@/lib/utils";

export const SkeletonLine: React.FC<{ className?: string }> = ({ className }) => (
  <div
    aria-hidden="true"
    className={cn("h-4 w-full animate-pulse rounded-md bg-surface-subtle", className)}
  />
);

export const SkeletonCard: React.FC<{ className?: string; lines?: number }> = ({
  className,
  lines = 2,
}) => (
  <div
    role="status"
    aria-label="Loading"
    className={cn("rounded-xl border border-subtle bg-surface p-4 space-y-2.5", className)}
  >
    <SkeletonLine className="h-3 w-24" />
    {Array.from({ length: lines }).map((_, i) => (
      <SkeletonLine key={i} className={i === lines - 1 ? "w-2/3" : "w-full"} />
    ))}
    <span className="sr-only">Loading content...</span>
  </div>
);

export const SkeletonTable: React.FC<{ rows?: number; className?: string }> = ({
  rows = 5,
  className,
}) => (
  <div
    role="status"
    aria-label="Loading documents"
    className={cn("overflow-hidden rounded-xl border border-subtle bg-surface", className)}
  >
    <div className="border-b border-subtle bg-surface-elevated/60 px-4 py-3">
      <SkeletonLine className="h-3 w-40" />
    </div>
    <div className="divide-y divide-subtle">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div className="flex-1 space-y-2">
            <SkeletonLine className={i % 2 === 0 ? "w-1/2" : "w-2/5"} />
            <SkeletonLine className="h-3 w-24" />
          </div>
          <SkeletonLine className="h-6 w-16 shrink-0 rounded-md" />
          <SkeletonLine className="h-6 w-20 shrink-0 rounded-md" />
        </div>
      ))}
    </div>
    <span className="sr-only">Loading table rows...</span>
  </div>
);
