import React, { useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/hooks/useFocusTrap";

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  side?: "left" | "right";
  className?: string;
  visibilityClassName?: string;
  children: React.ReactNode;
}

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const Drawer: React.FC<DrawerProps> = ({
  open,
  onClose,
  ariaLabel,
  side = "left",
  className,
  visibilityClassName,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(panelRef, {
    active: open,
    onEscape: onClose,
    restoreFocus: true,
  });

  const hiddenX = side === "left" ? "-100%" : "100%";

  return (
    <AnimatePresence>
      {open && (
        <div
          className={cn(
            "fixed inset-0 z-50 flex",
            side === "right" ? "justify-end" : "justify-start",
            visibilityClassName
          )}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
        >
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            onClick={onClose}
            className="fixed inset-0 bg-canvas/75 backdrop-blur-sm"
          />
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={{ x: hiddenX }}
            animate={{ x: 0 }}
            exit={{ x: hiddenX }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className={cn(
              "relative z-10 h-full max-w-[85vw] focus:outline-none",
              className
            )}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
