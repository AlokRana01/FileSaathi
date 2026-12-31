import { useEffect } from "react";

const DEFAULT_RIPPLE_COLOR = "var(--fs-ripple-default, rgba(94, 234, 212, 0.34))";
const RIPPLE_DURATION_MS = 600;

/**
 * Applies the Magic UI RippleButton expanding circular ripple animation to
 * every enabled <button> across the application via a single delegated click
 * listener. Uses GPU-composited transform/opacity keyframes (.fs-ripple-wave),
 * respects prefers-reduced-motion, never clips focus rings or sibling menus,
 * and skips .floating-nav-item buttons (which already render .nav-ripple).
 */
export function GlobalButtonRipple() {
  useEffect(() => {
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");

    const handleClick = (event: MouseEvent) => {
      if (prefersReduced?.matches) return;
      const target = event.target instanceof Element ? event.target : null;
      const button = target?.closest("button");
      if (!button) return;
      if (button.disabled || button.getAttribute("aria-disabled") === "true") return;
      if (button.hasAttribute("data-no-ripple")) return;
      if (button.classList.contains("floating-nav-item")) return;

      const rect = button.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const computedPos = window.getComputedStyle(button).position;
      const madeRelative = computedPos === "static";
      if (madeRelative) {
        button.style.position = "relative";
        button.dataset.fsRippleRelative = "1";
      }

      let layer = button.querySelector<HTMLSpanElement>(":scope > .fs-ripple-layer");
      if (!layer) {
        layer = document.createElement("span");
        layer.className = "fs-ripple-layer";
        layer.setAttribute("aria-hidden", "true");
        button.appendChild(layer);
      }

      // Originates at click coordinates for pointer clicks, or center for keyboard activation
      const isKeyboard = event.detail === 0;
      const size = Math.max(rect.width, rect.height);
      const clientX = isKeyboard ? rect.left + rect.width / 2 : event.clientX;
      const clientY = isKeyboard ? rect.top + rect.height / 2 : event.clientY;
      const x = clientX - rect.left - size / 2;
      const y = clientY - rect.top - size / 2;

      const wave = document.createElement("span");
      wave.className = "fs-ripple-wave";
      wave.style.width = `${size}px`;
      wave.style.height = `${size}px`;
      wave.style.left = `${x}px`;
      wave.style.top = `${y}px`;
      wave.style.backgroundColor = button.dataset.rippleColor || DEFAULT_RIPPLE_COLOR;
      wave.style.setProperty("--fs-ripple-duration", `${RIPPLE_DURATION_MS}ms`);

      layer.appendChild(wave);

      const cleanup = () => {
        wave.remove();
        if (layer && layer.childElementCount === 0) {
          layer.remove();
          if (button.dataset.fsRippleRelative === "1") {
            button.style.position = "";
            delete button.dataset.fsRippleRelative;
          }
        }
      };

      wave.addEventListener("animationend", cleanup, { once: true });
      window.setTimeout(cleanup, RIPPLE_DURATION_MS + 80);
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
    };
  }, []);

  return null;
}
