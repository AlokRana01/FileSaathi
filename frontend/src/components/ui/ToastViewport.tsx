import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import type { ToastMessage, ToastType } from "@/lib/toastQueue";
import { cn } from "@/lib/utils";

interface ToastViewportProps {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}

const TOAST_META: Record<ToastType, { icon: React.ReactNode; classes: string; role: "status" | "alert" }> = {
  success: {
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-success-text" aria-hidden="true" />,
    classes: "border-success/40 bg-surface-elevated text-success-text",
    role: "status",
  },
  error: {
    icon: <AlertCircle className="h-4 w-4 shrink-0 text-danger-text" aria-hidden="true" />,
    classes: "border-danger/45 bg-surface-elevated text-danger-text",
    role: "alert",
  },
  info: {
    icon: <Info className="h-4 w-4 shrink-0 text-info-text" aria-hidden="true" />,
    classes: "border-info/40 bg-surface-elevated text-text-primary",
    role: "status",
  },
};

export const ToastViewport: React.FC<ToastViewportProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-[calc(100vw-2.5rem)] max-w-sm flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const meta = TOAST_META[toast.type];
          return (
            <motion.div
              key={toast.id}
              role={meta.role}
              aria-live={toast.type === "error" ? "assertive" : "polite"}
              aria-atomic="true"
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                "pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-elevated",
                meta.classes
              )}
            >
              <span className="mt-0.5">{meta.icon}</span>
              <span className="min-w-0 flex-1 break-words leading-snug">{toast.text}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => onDismiss(toast.id)}
                className="shrink-0 rounded-md p-0.5 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
