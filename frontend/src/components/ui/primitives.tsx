import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean; spotlightColor?: string }
>(({ className, children, interactive = false, spotlightColor: _spotlightColor, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "rounded-xl border border-subtle bg-surface shadow-card",
      interactive &&
        "p-4 transition-colors duration-150 hover:border-brand/45 hover:bg-surface-elevated/80",
      className
    )}
    {...props}
  >
    {children}
  </div>
));
Card.displayName = "Card";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", loading = false, disabled, className, children, ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-brand-deep text-text-primary border border-brand/40 hover:bg-brand-deep/85 hover:border-brand-bright/50 active:bg-brand-deep/75",
      secondary:
        "bg-surface-elevated text-text-primary border border-strong hover:bg-surface-subtle active:bg-surface-subtle/80",
      ghost:
        "bg-transparent text-text-secondary border border-transparent hover:text-text-primary hover:bg-surface-elevated",
      danger:
        "bg-danger/15 text-rose-300 border border-danger/35 hover:bg-danger/25 active:bg-danger/30",
    };
    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "h-8 px-3 text-xs",
      md: "h-9 px-4 text-sm",
      lg: "h-10 px-5 text-sm",
    };
    const isDisabled = Boolean(disabled || loading);
    return (
      <button
        ref={ref}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(
          "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
          "disabled:pointer-events-none disabled:opacity-50",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

/**
 * Temporary backward-compatible pass-through wrapper while pages are migrated
 * off ClickSpark during Phases 3–6.
 */
export const SparkWrapper: React.FC<{
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}> = ({ children, className }) => (
  <span className={cn("inline-flex shrink-0", className)}>{children}</span>
);

export const PageHeader: React.FC<{
  title: React.ReactNode;
  description: string;
  actions?: React.ReactNode;
}> = ({ title, description, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <h1 className="font-display text-xl font-semibold tracking-tight text-text-primary sm:text-2xl">
        {title}
      </h1>
      <p className="mt-1 text-sm text-text-muted">{description}</p>
    </div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export type BadgeTone = "neutral" | "accent" | "insight" | "success" | "warning" | "danger";

export const Badge: React.FC<
  React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }
> = ({ tone = "neutral", className, children, ...props }) => {
  const tones: Record<BadgeTone, string> = {
    neutral: "bg-surface-subtle text-text-secondary border-subtle",
    accent: "bg-brand/15 text-brand-bright border-brand/35",
    insight: "bg-insight/15 text-insight border-insight/35",
    success: "bg-success/15 text-emerald-300 border-success/35",
    warning: "bg-warning/15 text-amber-300 border-warning/35",
    danger: "bg-danger/15 text-rose-300 border-danger/35",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, invalid = false, ...props }, ref) => (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "h-9 w-full min-w-0 rounded-lg border bg-canvas px-3 text-sm text-text-primary placeholder:text-text-muted transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/70 focus-visible:border-brand-bright",
        "disabled:cursor-not-allowed disabled:opacity-50",
        invalid ? "border-danger/70 focus-visible:ring-danger/60 focus-visible:border-danger" : "border-strong",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, invalid = false, ...props }, ref) => (
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "h-9 rounded-lg border bg-canvas pl-3 pr-8 text-sm text-text-primary transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/70 focus-visible:border-brand-bright",
        "disabled:cursor-not-allowed disabled:opacity-50",
        invalid ? "border-danger/70 focus-visible:ring-danger/60 focus-visible:border-danger" : "border-strong",
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = "Select";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, invalid = false, ...props }, ref) => (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "w-full min-w-0 rounded-lg border bg-canvas p-3 text-sm text-text-primary placeholder:text-text-muted transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/70 focus-visible:border-brand-bright",
        "disabled:cursor-not-allowed disabled:opacity-50",
        invalid ? "border-danger/70 focus-visible:ring-danger/60 focus-visible:border-danger" : "border-strong",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";
