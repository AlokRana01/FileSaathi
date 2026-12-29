import React from "react";
import { cn } from "@/lib/utils";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import ClickSpark from "@/components/reactbits/ClickSpark";

export const Card: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean; spotlightColor?: string }
> = ({ className, children, interactive = false, spotlightColor = "rgba(99, 102, 241, 0.24)", style, ...props }) => {
  if (interactive) {
    return (
      <SpotlightCard
        theme="dark"
        spotlightColor={spotlightColor}
        spotlightSize={200}
        intensity={0.22}
        borderGlow={0.65}
        smoothing={0.25}
        className={cn("!rounded-xl !p-4 shadow-sm", className)}
        style={
          {
            "--spotlight-card-surface": "#141821",
            "--spotlight-card-border": "rgba(30, 41, 59, 0.85)",
            "--spotlight-card-shadow": "0 4px 20px -10px rgba(0,0,0,0.6)",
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
      className={cn("rounded-xl border border-slate-800/80 bg-[#141821] shadow-sm", className)}
      style={style}
      {...props}
    >
      {children}
    </div>
  );
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export const Button: React.FC<ButtonProps> = ({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}) => {
  const variants = {
    primary: "bg-[#6366F1] text-white hover:bg-[#5558E6] active:bg-[#4F46E5] disabled:opacity-50",
    secondary: "bg-[#1B2230] text-[#F8FAFC] border border-slate-700/80 hover:bg-slate-800 active:bg-slate-700/80 disabled:opacity-50",
    ghost: "bg-transparent text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1B2230] disabled:opacity-50",
    danger: "bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25 disabled:opacity-50",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs",
    md: "h-9 px-4 text-sm",
    lg: "h-10 px-5 text-sm",
  };
  return (
    <button
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[#6366F1]/50 disabled:pointer-events-none",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
};

export const SparkWrapper: React.FC<{
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}> = ({ children, className, disabled = false }) => (
  <ClickSpark
    sparkColor={["#6366F1", "#818CF8", "#22C55E"]}
    sparkCount={7}
    sparkRadius={16}
    duration={350}
    disabled={disabled}
    className={cn("!w-auto !h-auto inline-flex shrink-0", className)}
  >
    {children}
  </ClickSpark>
);

export const PageHeader: React.FC<{
  title: React.ReactNode;
  description: string;
  actions?: React.ReactNode;
}> = ({ title, description, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <h1 className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl">{title}</h1>
      <p className="mt-1 text-sm text-[#94A3B8]">{description}</p>
    </div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const Badge: React.FC<
  React.HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "accent" | "success" | "warning" | "danger" }
> = ({ tone = "neutral", className, children, ...props }) => {
  const tones = {
    neutral: "bg-[#1B2230] text-[#94A3B8] border-slate-700/70",
    accent: "bg-[#6366F1]/15 text-indigo-300 border-[#6366F1]/30",
    success: "bg-[#22C55E]/15 text-emerald-300 border-[#22C55E]/30",
    warning: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    danger: "bg-red-500/15 text-red-300 border-red-500/30",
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

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({ className, ...props }) => (
  <input
    className={cn(
      "h-9 w-full min-w-0 rounded-lg border border-slate-700/80 bg-[#0B0D12] px-3 text-sm text-[#F8FAFC] placeholder:text-[#94A3B8]/60 focus:border-[#6366F1] focus:outline-none focus:ring-1 focus:ring-[#6366F1]/40",
      className
    )}
    {...props}
  />
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className, children, ...props }) => (
  <select
    className={cn(
      "h-9 rounded-lg border border-slate-700/80 bg-[#0B0D12] pl-3 pr-8 text-sm text-[#F8FAFC] focus:border-[#6366F1] focus:outline-none focus:ring-1 focus:ring-[#6366F1]/40",
      className
    )}
    {...props}
  >
    {children}
  </select>
);

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({ className, ...props }) => (
  <textarea
    className={cn(
      "w-full min-w-0 rounded-lg border border-slate-700/80 bg-[#0B0D12] p-3 text-sm text-[#F8FAFC] placeholder:text-[#94A3B8]/60 focus:border-[#6366F1] focus:outline-none focus:ring-1 focus:ring-[#6366F1]/40",
      className
    )}
    {...props}
  />
);
