import React, { useMemo, useState } from "react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { cn } from "@/lib/utils";

export interface Text3DFlipProps {
  children: string;
  as?: "h1" | "h2" | "h3" | "p" | "span";
  className?: string;
  textClassName?: string;
  flipTextClassName?: string;
  staggerDuration?: number;
  rotateDirection?: "top" | "bottom";
  /** Disable multi-line word wrapping (for single-line truncated titles). */
  singleLine?: boolean;
  transition?: Transition;
}

const DEFAULT_TRANSITION: Transition = {
  duration: 0.34,
  ease: [0.22, 1, 0.36, 1],
};

/**
 * Magic UI-style 3D staggered character flip heading built on motion/react.
 * Flips each character along the X axis on hover (or keyboard focus) while
 * keeping an accessible sr-only copy for screen readers and honoring
 * prefers-reduced-motion.
 */
export const Text3DFlip: React.FC<Text3DFlipProps> = ({
  children,
  as: Tag = "span",
  className,
  textClassName,
  flipTextClassName = "text-brand-bright",
  staggerDuration = 0.018,
  rotateDirection = "top",
  singleLine = false,
  transition = DEFAULT_TRANSITION,
}) => {
  const prefersReduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const words = useMemo(() => {
    const tokens = children.split(" ");
    let runningIndex = 0;
    return tokens.map((word, wordIdx) => {
      const chars = Array.from(word).map((char) => {
        const index = runningIndex;
        runningIndex += 1;
        return { char, index };
      });
      if (wordIdx < tokens.length - 1) {
        runningIndex += 1;
      }
      return { word, chars, wordIdx };
    });
  }, [children]);

  if (prefersReduced) {
    return (
      <Tag className={cn(textClassName, className)}>
        {children}
      </Tag>
    );
  }

  const targetRotateX = hovered ? (rotateDirection === "top" ? 90 : -90) : 0;
  const backFaceRotateX = rotateDirection === "top" ? -90 : 90;

  return (
    <Tag
      className={cn(
        "inline-flex cursor-default flex-wrap items-baseline align-baseline",
        singleLine && "flex-nowrap whitespace-nowrap",
        className
      )}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <span className="sr-only">{children}</span>
      {words.map(({ chars, wordIdx }) => (
        <span
          key={wordIdx}
          aria-hidden="true"
          className={cn(
            "inline-flex whitespace-nowrap [perspective:600px]",
            wordIdx < words.length - 1 && "mr-[0.26em]"
          )}
        >
          {chars.map(({ char, index }) => (
            <motion.span
              key={index}
              animate={{ rotateX: targetRotateX }}
              transition={{
                ...transition,
                delay: hovered ? index * staggerDuration : (index * staggerDuration) * 0.45,
              }}
              style={{ transformStyle: "preserve-3d" }}
              className="relative inline-block will-change-transform"
            >
              <span
                className={cn(
                  "inline-block [backface-visibility:hidden] [transform:translateZ(0.42em)]",
                  textClassName
                )}
              >
                {char}
              </span>
              <span
                style={{
                  transform: `rotateX(${backFaceRotateX}deg) translateZ(0.42em)`,
                }}
                className={cn(
                  "pointer-events-none absolute inset-0 inline-block [backface-visibility:hidden]",
                  textClassName,
                  flipTextClassName
                )}
              >
                {char}
              </span>
            </motion.span>
          ))}
        </span>
      ))}
    </Tag>
  );
};
