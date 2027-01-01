import React, { useEffect, useRef } from "react";
import { useTheme } from "@/components/theme/ThemeProvider";
import Aurora from "@/components/reactbits/Aurora";

interface ThemeAwareBackgroundProps {
  /** Use "fixed" on scrollable marketing/auth pages and "absolute" inside AppShell. */
  variant?: "absolute" | "fixed";
  className?: string;
}

const DARK_AURORA_STOPS = ["#0B0D12", "#0F766E", "#14B8A6", "#5EEAD4"];
const LIGHT_AURORA_STOPS = ["#F4F7FA", "#CCFBF1", "#99F6E4", "#5EEAD4"];

/**
 * Single reusable, theme-aware interactive background combining:
 * 1. Existing WebGL2 Aurora for restrained ambient teal lighting.
 * 2. TechDataSeeders-inspired dual-layer CSS dot matrix with a smooth
 *    cursor-masked radial reveal and soft spotlight halo.
 *
 * Uses the existing ThemeProvider (`useTheme`) with zero separate theme state,
 * zero React re-renders on pointer move, and automatic idle rAF shutdown.
 */
export const ThemeAwareBackground: React.FC<ThemeAwareBackgroundProps> = ({
  variant = "absolute",
  className = "",
}) => {
  const { theme } = useTheme();
  const isLight = theme === "light";
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;

    const finePointer = window.matchMedia?.("(pointer: fine)").matches ?? false;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (!finePointer || reduceMotion) {
      el.style.setProperty("--fs-bg-dot-active", "0");
      return;
    }

    let raf = 0;
    let targetX = -999;
    let targetY = -999;
    let currentX = -999;
    let currentY = -999;
    let active = false;
    let rectCache = el.getBoundingClientRect();

    const updateRect = () => {
      rectCache = el.getBoundingClientRect();
    };

    const stopLoop = () => {
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const step = () => {
      raf = 0;
      if (document.hidden) return;

      const dx = targetX - currentX;
      const dy = targetY - currentY;
      // Smoothly trail cursor so motion complements Aurora without jitter
      currentX += dx * 0.22;
      currentY += dy * 0.22;

      el.style.setProperty("--fs-mx", `${currentX.toFixed(1)}px`);
      el.style.setProperty("--fs-my", `${currentY.toFixed(1)}px`);

      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
        raf = window.requestAnimationFrame(step);
      }
    };

    const schedule = () => {
      if (!raf && !document.hidden) {
        raf = window.requestAnimationFrame(step);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const x = e.clientX - rectCache.left;
      const y = e.clientY - rectCache.top;
      const inside = x >= 0 && y >= 0 && x <= rectCache.width && y <= rectCache.height;

      if (!inside) {
        if (active) {
          active = false;
          el.style.setProperty("--fs-bg-dot-active", "0");
        }
        return;
      }

      targetX = x;
      targetY = y;
      if (!active) {
        // Snap on entry so the reveal opens right at the cursor instead of streaking from (-999, -999)
        currentX = x;
        currentY = y;
        active = true;
        el.style.setProperty("--fs-mx", `${x.toFixed(1)}px`);
        el.style.setProperty("--fs-my", `${y.toFixed(1)}px`);
        el.style.setProperty("--fs-bg-dot-active", "1");
      }
      schedule();
    };

    const onLeave = () => {
      active = false;
      el.style.setProperty("--fs-bg-dot-active", "0");
      stopLoop();
    };

    const onVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        updateRect();
      }
    };

    const resizeObserver = new ResizeObserver(updateRect);
    resizeObserver.observe(el);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", updateRect, { passive: true });
    window.addEventListener("scroll", updateRect, { passive: true });
    window.addEventListener("blur", onLeave);
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopLoop();
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect);
      window.removeEventListener("blur", onLeave);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none select-none inset-0 z-0 overflow-hidden ${
        variant === "fixed" ? "fixed" : "absolute"
      } ${className}`.trim()}
    >
      <Aurora
        colorStops={isLight ? LIGHT_AURORA_STOPS : DARK_AURORA_STOPS}
        amplitude={0.9}
        blend={0.58}
        speed={0.4}
        height={0.52}
        scale={1.05}
        glow={isLight ? 0.2 : 0.4}
        layers={2}
        direction="top"
        mouseInteraction={true}
        intro={false}
        lightMode={isLight}
        opacity={isLight ? 0.38 : 0.4}
      />
      <div className="fs-bg-dots-base absolute inset-0" />
      <div className="fs-bg-dots-reveal absolute inset-0" />
      <div className="fs-bg-spotlight absolute inset-0" />
    </div>
  );
};
