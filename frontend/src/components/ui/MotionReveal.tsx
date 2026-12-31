import React from "react";
import { BlurFade } from "@/components/ui/blur-fade";

interface MotionRevealProps {
  children: React.ReactNode;
  distance?: number;
  delay?: number;
  duration?: number;
  className?: string;
}

/**
 * Shared section reveal delegating to Magic UI BlurFade.
 * To undo BlurFade globally, revert this wrapper back to plain opacity/y motion.
 */
export const MotionReveal: React.FC<MotionRevealProps> = ({
  children,
  distance = 8,
  delay = 0,
  duration = 0.4,
  className,
}) => (
  <BlurFade
    offset={distance}
    delay={delay}
    duration={duration}
    direction="up"
    blur="6px"
    className={className}
  >
    {children}
  </BlurFade>
);
