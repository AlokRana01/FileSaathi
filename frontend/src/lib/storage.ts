export const ONBOARDING_STORAGE_KEY = "filesaathi_onboarding_dismissed";
export const LEGACY_ONBOARDING_STORAGE_KEY = "documind_onboarding_dismissed";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getBrowserStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Reads onboarding dismissal state with backward-compatible migration from
 * the legacy `documind_onboarding_dismissed` key.
 */
export function readOnboardingDismissed(storage: StorageLike | null = getBrowserStorage()): boolean {
  if (!storage) return false;
  try {
    if (storage.getItem(ONBOARDING_STORAGE_KEY) === "true") {
      return true;
    }
    if (storage.getItem(LEGACY_ONBOARDING_STORAGE_KEY) === "true") {
      storage.setItem(ONBOARDING_STORAGE_KEY, "true");
      storage.removeItem(LEGACY_ONBOARDING_STORAGE_KEY);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Persists onboarding dismissal under the canonical key and clears any legacy key. */
export function persistOnboardingDismissed(storage: StorageLike | null = getBrowserStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(ONBOARDING_STORAGE_KEY, "true");
    storage.removeItem(LEGACY_ONBOARDING_STORAGE_KEY);
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}
