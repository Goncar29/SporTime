import type { BodyUnitsStore } from "../application/ports";

const KEY = "sportime.bodyUnits";

/**
 * The unit preference of this device (D3), kept on sign-out like the sound and plate settings.
 * Storage can be blocked or full; the choice then simply is not remembered.
 */
export const localStorageBodyUnitsStore: BodyUnitsStore = {
  get() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(units) {
    try {
      localStorage.setItem(KEY, units);
    } catch {
      // Nothing to do: the choice still applies for this visit.
    }
  },
};
