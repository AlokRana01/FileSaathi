import React, { useEffect, useState } from "react";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  return target.isContentEditable;
}

function getGridMeta(width: number): { cols: number; label: string; margin: string; gutter: string } {
  if (width >= 1024) {
    return { cols: 12, label: "Desktop", margin: "72px", gutter: "24px" };
  }
  if (width >= 640) {
    return { cols: 8, label: "Tablet", margin: "24px", gutter: "16px" };
  }
  return { cols: 4, label: "Mobile", margin: "20px", gutter: "16px" };
}

/**
 * Development-only layout grid overlay toggled with the `G` key.
 * Mounted behind `import.meta.env.DEV` so production builds tree-shake it completely.
 */
export const DevGridOverlay: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1440
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      if (e.key === "g" || e.key === "G") {
        setVisible((v) => !v);
      }
    };
    const onResize = () => setViewportWidth(window.innerWidth);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  if (!visible) return null;

  const meta = getGridMeta(viewportWidth);

  return (
    <div
      aria-hidden="true"
      data-dev-grid-overlay="true"
      className="pointer-events-none fixed inset-0 z-[90]"
    >
      <div className="fs-container h-full">
        <div className="fs-grid h-full">
          {Array.from({ length: meta.cols }).map((_, idx) => (
            <div
              key={idx}
              className="h-full border-x border-brand/25 bg-brand/[0.06]"
            />
          ))}
        </div>
      </div>

      <div className="fs-caption fixed bottom-4 left-4 rounded-md border border-brand/40 bg-surface/95 px-2 py-1 font-mono text-brand-bright shadow-card">
        {meta.label} · {viewportWidth}px · {meta.cols}-col · {meta.margin} margin · {meta.gutter} gutter (G)
      </div>
    </div>
  );
};
