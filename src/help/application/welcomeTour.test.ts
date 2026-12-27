import { describe, expect, it } from "vite-plus/test";
import type { HelpState } from "../domain/helpState";
import { dismissTip, isTourDue, markTourSeen, readHelpState } from "./helpProgress";
import type { HelpStore } from "./ports";

/** A store kept in memory, as localStorage keeps it between visits. */
function memoryStore(initial: string | null = null) {
  let stored = initial;
  const store: HelpStore = {
    get: () => stored,
    set: (state: HelpState) => {
      stored = JSON.stringify(state);
    },
  };
  return { store, stored: () => stored };
}

const NOW = new Date(2026, 11, 28, 12).getTime();
const NEW = new Date(2026, 11, 27, 9).getTime();
const EXISTING = new Date(2026, 5, 1).getTime();

describe("isTourDue and markTourSeen (welcome-tour D3, D4)", () => {
  it("is due for a new account until marked, once per device", () => {
    const { store } = memoryStore();
    expect(isTourDue(store, NEW, NOW)).toBe(true);
    // Asking marks nothing.
    expect(isTourDue(store, NEW, NOW)).toBe(true);
    markTourSeen(store);
    expect(isTourDue(store, NEW, NOW)).toBe(false);
  });

  it("is kept among the dismissed ids, in the shape stored before, losing nothing", () => {
    const { store, stored } = memoryStore('{"tips":["supersets"],"news":["2026-12-supersets"]}');
    expect(isTourDue(store, NEW, NOW)).toBe(true);
    expect(stored()).toBe('{"tips":["supersets"],"news":["2026-12-supersets"]}');
    markTourSeen(store);
    expect(stored()).toBe('{"tips":["supersets","welcome-tour"],"news":["2026-12-supersets"]}');
    // What an older version, open in another tab, does with it: dismisses a tip and keeps it.
    dismissTip(store, "muscleMap");
    expect(readHelpState(store).tips).toEqual(["supersets", "welcome-tour", "muscleMap"]);
  });

  it("is never due, and writes nothing, for an existing account or an unknown date", () => {
    for (const createdAt of [EXISTING, null]) {
      const { store, stored } = memoryStore();
      expect(isTourDue(store, createdAt, NOW)).toBe(false);
      expect(stored()).toBeNull();
    }
  });

  it("reads a broken value as not seen, and marking it mends the value", () => {
    const { store } = memoryStore("{broken");
    expect(isTourDue(store, NEW, NOW)).toBe(true);
    markTourSeen(store);
    expect(isTourDue(store, NEW, NOW)).toBe(false);
  });

  it("is not due where nothing can be remembered: storage blocked, full or at its quota", () => {
    const blocked: HelpStore = { get: () => null, set: () => undefined };
    const full: HelpStore = {
      get: () => '{"tips":["supersets"],"news":[]}',
      set: () => {
        throw new Error("QuotaExceededError");
      },
    };
    const initial = '{"tips":["supersets"],"news":[]}';
    let stored = initial;
    // Takes back a value as long as the one it had, but not the longer one marking writes.
    const atQuota: HelpStore = {
      get: () => stored,
      set: (state) => {
        const next = JSON.stringify(state);
        if (next.length > initial.length) throw new Error("QuotaExceededError");
        stored = next;
      },
    };
    // The same account is due where it can be remembered.
    expect(isTourDue(memoryStore(initial).store, NEW, NOW)).toBe(true);
    for (const store of [blocked, full, atQuota]) {
      expect(isTourDue(store, NEW, NOW)).toBe(false);
      expect(() => {
        markTourSeen(store);
      }).not.toThrow();
    }
    expect(stored).toBe(initial);
  });
});
