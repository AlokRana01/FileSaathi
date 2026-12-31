import React from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { useTheme } from "@/components/theme/ThemeProvider";

export interface BentoGridProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/**
 * Magic UI-inspired responsive Bento Grid container.
 * Uses CSS grid with consistent FileSaathi spacing tokens; callers define
 * grid columns and per-card spans for asymmetric Bento compositions.
 */
export const BentoGrid: React.FC<BentoGridProps> = ({
  children,
  className,
  ...props
}) => (
  <div
    className={cn(
      "grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3",
      className
    )}
    {...props}
  >
    {children}
  </div>
);

export interface BentoCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  name: string;
  description: string;
  Icon: React.ElementType;
  background?: React.ReactNode;
  badge?: string;
  cta?: string;
  onAction?: () => void;
  spotlightColor?: string;
  /** Render the visual background layer inside a structured preview frame above text. */
  structured?: boolean;
}

/**
 * Magic UI-inspired BentoCard with dark FileSaathi surface tokens, subtle
 * SpotlightCard radial glow on hover, restrained teal border feedback,
 * and optional hover-reveal CTA button.
 */
export const BentoCard: React.FC<BentoCardProps> = ({
  name,
  description,
  Icon,
  background,
  badge,
  cta,
  onAction,
  spotlightColor,
  structured = false,
  className,
  children,
  ...props
}) => {
  const { theme } = useTheme();
  const isLight = theme === "light";
  const resolvedSpotlight =
    spotlightColor ?? (isLight ? "rgba(13, 148, 136, 0.12)" : "rgba(20, 184, 166, 0.20)");

  return (
  <SpotlightCard
    theme={theme}
    spotlightColor={resolvedSpotlight}
    spotlightSize={260}
    intensity={isLight ? 0.12 : 0.2}
    borderGlow={isLight ? 0.42 : 0.55}
    smoothing={0.25}
    className={cn(
      "group relative flex flex-col justify-between overflow-hidden !rounded-xl !p-0 border border-subtle shadow-card transition-[border-color] duration-[var(--fs-duration-base)] hover:border-brand/45",
      className
    )}
    style={
      {
        "--spotlight-card-surface": "var(--fs-surface)",
        "--spotlight-card-border": "var(--fs-border)",
        "--spotlight-card-shadow": "var(--fs-shadow-card)",
      } as React.CSSProperties
    }
    {...props}
  >
    {structured ? (
      <>
        {background && (
          <div
            aria-hidden="true"
            className="relative overflow-hidden border-b border-subtle/70 bg-canvas/55 p-3.5 sm:h-[144px] sm:p-4"
          >
            {background}
          </div>
        )}
        <div className="relative z-10 flex flex-1 flex-col justify-between gap-2 p-4 sm:p-5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand/30 bg-brand/10 text-brand-bright transition-transform duration-[var(--fs-duration-base)] ease-out group-hover:scale-105"
              >
                <Icon className="h-4 w-4" />
              </span>
              {badge && (
                <span className="fs-caption inline-flex items-center rounded-full border border-subtle bg-surface-subtle px-2 py-0.5 text-text-muted">
                  {badge}
                </span>
              )}
            </div>
            <h3 className="fs-h3 pt-0.5 text-text-primary">{name}</h3>
            <p className="fs-small text-text-muted">{description}</p>
          </div>
          {cta && onAction && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onAction}
                className="fs-press inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-brand-bright transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                <span>{cta}</span>
                <ArrowRight className="fs-arrow-shift h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </>
    ) : (
      <div className="relative z-10 flex h-full flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand/30 bg-brand/10 text-brand-bright"
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="fs-h3 truncate text-text-primary">{name}</h3>
              {description && <p className="fs-caption truncate text-text-muted">{description}</p>}
            </div>
          </div>
          {cta && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="fs-press inline-flex shrink-0 items-center gap-1 rounded-md border border-subtle bg-surface-elevated px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-brand/50 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
            >
              <span>{cta}</span>
              <ArrowRight className="fs-arrow-shift h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
        {children && <div className="mt-3 flex flex-1 flex-col">{children}</div>}
      </div>
    )}
  </SpotlightCard>
  );
};
