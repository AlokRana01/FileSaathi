export type RovingKey = "ArrowRight" | "ArrowLeft" | "ArrowDown" | "ArrowUp" | "Home" | "End";

/**
 * Pure roving focus index calculator for accessible tablists and menus.
 * Returns null if the pressed key does not trigger movement or itemCount <= 0.
 */
export function getNextRovingIndex(
  key: string,
  currentIndex: number,
  itemCount: number,
  orientation: "horizontal" | "vertical" = "vertical"
): number | null {
  if (itemCount <= 0) return null;
  const safeIndex = currentIndex < 0 || currentIndex >= itemCount ? 0 : currentIndex;

  if (key === "Home") return 0;
  if (key === "End") return itemCount - 1;

  const nextKey = orientation === "horizontal" ? "ArrowRight" : "ArrowDown";
  const prevKey = orientation === "horizontal" ? "ArrowLeft" : "ArrowUp";

  if (key === nextKey) return (safeIndex + 1) % itemCount;
  if (key === prevKey) return (safeIndex - 1 + itemCount) % itemCount;

  return null;
}
