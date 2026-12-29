import React from "react";
import { motion } from "motion/react";

interface MotionRevealProps {
  children: React.ReactNode;
  distance?: number;
  delay?: number;
  duration?: number;
  className?: string;
}

/** Lightweight mount reveal built on motion/react (replaces GSAP AnimatedContent). */
export const MotionReveal: React.FC<MotionRevealProps> = ({
  children,
  distance = 12,
  delay = 0,
  duration = 0.28,
  className,
}) => (
  <motion.div
    initial={{ opacity: 0, y: distance }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration, delay, ease: [0.22, 1, 0.36, 1] }}
    className={className}
  >
    {children}
  </motion.div>
);
