export type ToastType = "success" | "error" | "info";

export interface ToastMessage {
  id: number;
  text: string;
  type: ToastType;
}

export const MAX_VISIBLE_TOASTS = 5;

/**
 * Appends a toast notification without silently overwriting existing ones.
 * If the queue exceeds `maxItems`, the oldest notification is dropped first.
 */
export function enqueueToast(
  current: ToastMessage[],
  next: ToastMessage,
  maxItems: number = MAX_VISIBLE_TOASTS
): ToastMessage[] {
  const appended = [...current, next];
  if (appended.length <= maxItems) return appended;
  return appended.slice(appended.length - maxItems);
}

/** Removes a specific toast by id while leaving all others intact. */
export function removeToast(current: ToastMessage[], id: number): ToastMessage[] {
  return current.filter((t) => t.id !== id);
}
