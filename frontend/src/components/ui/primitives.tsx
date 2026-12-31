import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import ClickSpark from "@/components/reactbits/ClickSpark";
import { Text3DFlip } from "@/components/ui/Text3DFlip";
import { useTheme } from "@/components/theme/ThemeProvider";

export const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean; spotlightColor?: string }
>(({ className, children, interactive = false, spotlightColor, style, ...props }, ref) => {
  const { theme } = useTheme();
  const isLight = theme === "light";
  const resolvedSpotlight =
    spotlightColor ?? (isLight ? "rgba(13, 148, 136, 0.14)" : "rgba(20, 184, 166, 0.22)");

  if (interactive) {
    return (
      <SpotlightCard
        theme={theme}
        spotlightColor={resolvedSpotlight}
        spotlightSize={200}
        intensity={isLight ? 0.14 : 0.22}
        borderGlow={isLight ? 0.45 : 0.65}
        smoothing={0.25}
        className={cn("!rounded-xl !p-4 shadow-card", className)}
        style={
          {
            "--spotlight-card-surface": "var(--fs-surface)",
            "--spotlight-card-border": "var(--fs-border)",
            "--spotlight-card-shadow": "var(--fs-shadow-card)",
            ...style,
          } as React.CSSProperties
        }
        {...props}
      >
        {children}
      </SpotlightCard>
    );
  }

  return (
    <div
      ref={ref}
      className={cn("rounded-xl border border-subtle bg-surface shadow-card", className)}
      style={style}
      {...props}
    >
      {children}
    </div>
  );
});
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
        "bg-brand-deep text-white border border-brand/45 hover:bg-brand-deep-hover hover:border-brand-bright/50 active:bg-brand-deep",
      secondary:
        "bg-surface-elevated text-text-primary border border-strong hover:bg-surface-hover active:bg-surface-subtle",
      ghost:
        "bg-transparent text-text-secondary border border-transparent hover:text-text-primary hover:bg-surface-hover",
      danger:
        "bg-danger/15 text-danger-text border border-danger/40 hover:bg-danger/25 active:bg-danger/30",
    };
    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "h-8 px-3 text-xs",
      md: "h-9 px-4 text-sm",
      lg: "h-10 px-5 text-sm",
    };
    const rippleColors: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary: "rgba(255, 255, 255, 0.34)",
      secondary: "var(--fs-ripple-default, rgba(94, 234, 212, 0.32))",
      ghost: "var(--fs-ripple-default, rgba(94, 234, 212, 0.28))",
      danger: "rgba(225, 29, 72, 0.24)",
    };
    const isDisabled = Boolean(disabled || loading);
    return (
      <button
        ref={ref}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        data-ripple-color={rippleColors[variant]}
        className={cn(
          "fs-press inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45",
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
 * Wraps primary CTA actions with the original ClickSpark 2D canvas burst
 * tuned to FileSaathi's official brand palette.
 */
export const SparkWrapper: React.FC<{
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}> = ({ children, className, disabled = false }) => {
  const { theme } = useTheme();
  const sparkColors =
    theme === "light" ? ["#0F766E", "#0D9488", "#D97706"] : ["#14B8A6", "#5EEAD4", "#FBBF24"];
  return (
    <ClickSpark
      sparkColor={sparkColors}
      sparkCount={7}
      sparkRadius={16}
      duration={350}
      disabled={disabled}
      className={cn("!w-auto !h-auto inline-flex shrink-0", className)}
    >
      {children}
    </ClickSpark>
  );
};

export const PageHeader: React.FC<{
  title: React.ReactNode;
  description: string;
  actions?: React.ReactNode;
}> = ({ title, description, actions }) => (
  <div className="flex flex-col gap-4 border-b border-subtle/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      <h1 className="fs-h1 text-text-primary">
        {typeof title === "string" ? <Text3DFlip>{title}</Text3DFlip> : title}
      </h1>
      <p className="fs-small mt-2 max-w-2xl text-text-muted">{description}</p>
    </div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export type BadgeTone = "neutral" | "accent" | "insight" | "info" | "success" | "warning" | "danger";

export const Badge: React.FC<
  React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }
> = ({ tone = "neutral", className, children, ...props }) => {
  const tones: Record<BadgeTone, string> = {
    neutral: "bg-surface-subtle text-text-secondary border-subtle",
    accent: "bg-brand/15 text-brand-bright border-brand/35",
    insight: "bg-insight/15 text-insight border-insight/35",
    info: "bg-info/15 text-info-text border-info/35",
    success: "bg-success/15 text-success-text border-success/35",
    warning: "bg-warning/15 text-warning-text border-warning/35",
    danger: "bg-danger/15 text-danger-text border-danger/35",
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
        "h-9 w-full min-w-0 rounded-lg border bg-canvas px-3 text-sm text-text-primary placeholder:text-text-muted transition-colors duration-[var(--fs-duration-fast)]",
        "hover:border-brand/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/70 focus-visible:border-brand-bright",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-strong",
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
        "h-9 rounded-lg border bg-canvas pl-3 pr-8 text-sm text-text-primary transition-colors duration-[var(--fs-duration-fast)]",
        "hover:border-brand/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/70 focus-visible:border-brand-bright",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-strong",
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
        "w-full min-w-0 rounded-lg border bg-canvas p-3 text-sm text-text-primary placeholder:text-text-muted transition-colors duration-[var(--fs-duration-fast)]",
        "hover:border-brand/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/70 focus-visible:border-brand-bright",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-strong",
        invalid ? "border-danger/70 focus-visible:ring-danger/60 focus-visible:border-danger" : "border-strong",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";
