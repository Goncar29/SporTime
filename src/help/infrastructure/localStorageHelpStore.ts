import type { HelpStore } from "../application/ports";

export const HELP_STORAGE_KEY = "sportime.help";

/**
 * Storage can be blocked or full; what was seen then simply is not remembered. Reading then gives
 * null, and writing throws, so that What's new can tell it would not be remembered (helpProgress).
 */
export const localStorageHelpStore: HelpStore = {
  get() {
    try {
      return localStorage.getItem(HELP_STORAGE_KEY);
    } catch {
      return null;
    }
  },
  set(state) {
    localStorage.setItem(HELP_STORAGE_KEY, JSON.stringify(state));
  },
};
