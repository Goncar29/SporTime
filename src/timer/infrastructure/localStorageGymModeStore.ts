import type { GymModeStore } from "../application/ports";

const KEY = "sportime.gymMode";

/** Storage can be blocked or full; the choice then simply is not remembered. */
export const localStorageGymModeStore: GymModeStore = {
  get() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(on) {
    try {
      localStorage.setItem(KEY, JSON.stringify(on));
    } catch {
      // Nothing to do: the choice still applies for this visit.
    }
  },
};
