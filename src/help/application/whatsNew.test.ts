import { describe, expect, it } from "vite-plus/test";
import type { HelpState } from "../domain/helpState";
import { NEWS } from "../domain/news";
import type { HelpStore } from "./ports";
import { dismissTip, markNewsSeen, newsToShow, readHelpState } from "./helpProgress";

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

const IDS = [
  "2026-12-feedback",
  "2026-12-gym-mode",
  "2026-12-weekly-muscles",
  "2026-12-progress-measures",
  "2026-12-next-weight",
  "2026-12-my-exercises",
  "2026-12-supersets",
  "2026-12-muscle-map",
];
/** An account from before these entries, and one created on their day (local time). */
const EXISTING = new Date(2026, 5, 1).getTime();
const NEW = new Date(2026, 11, 29, 9).getTime();

describe("newsToShow (D4, D6, D7)", () => {
  it("shows an existing account every entry on a device that never saw any", () => {
    const memory = memoryStore();
    expect(newsToShow(memory.store, NEWS, EXISTING)).toEqual(IDS);
    // Showing them does not mark them seen: closing does.
    expect(readHelpState(memory.store).news).toEqual([]);
    expect(newsToShow(memory.store, NEWS, EXISTING)).toEqual(IDS);
  });

  it("shows an account created on or after the entries' day nothing, and marks nothing", () => {
    const memory = memoryStore();
    expect(newsToShow(memory.store, NEWS, NEW)).toEqual([]);
    expect(memory.stored()).toBeNull();
  });

  it("shows nothing while the account's creation time is unknown, and marks nothing", () => {
    const memory = memoryStore();
    expect(newsToShow(memory.store, NEWS, null)).toEqual([]);
    expect(memory.stored()).toBeNull();
  });

  it("shows the entries this device has not seen, in their order, until marked seen", () => {
    const memory = memoryStore(
      JSON.stringify({
        tips: ["supersets"],
        news: [
          "2026-12-feedback",
          "2026-12-gym-mode",
          "2026-12-weekly-muscles",
          "2026-12-progress-measures",
          "2026-12-next-weight",
          "2026-12-my-exercises",
          "2026-12-muscle-map",
        ],
      }),
    );
    expect(newsToShow(memory.store, NEWS, EXISTING)).toEqual(["2026-12-supersets"]);
    // Asking again changes nothing: only closing the sheet marks them.
    expect(newsToShow(memory.store, NEWS, EXISTING)).toEqual(["2026-12-supersets"]);
    markNewsSeen(memory.store, ["2026-12-supersets"]);
    expect(newsToShow(memory.store, NEWS, EXISTING)).toEqual([]);
    expect(readHelpState(memory.store)).toEqual({
      tips: ["supersets"],
      news: [
        "2026-12-feedback",
        "2026-12-gym-mode",
        "2026-12-weekly-muscles",
        "2026-12-progress-measures",
        "2026-12-next-weight",
        "2026-12-my-exercises",
        "2026-12-muscle-map",
        "2026-12-supersets",
      ],
    });
  });

  it("reads a broken value as nothing seen, and closing then mends it for good", () => {
    for (const broken of [
      "{broken",
      "[1, 2]",
      '"text"',
      "null",
      JSON.stringify({ tips: ["muscleMap"], news: "2026-12-supersets" }),
    ]) {
      const memory = memoryStore(broken);
      expect(newsToShow(memory.store, NEWS, EXISTING)).toEqual(IDS);
      markNewsSeen(memory.store, IDS);
      expect(newsToShow(memory.store, NEWS, EXISTING)).toEqual([]);
    }
    // The dismissed tips of a value whose news alone is broken are kept.
    const memory = memoryStore(JSON.stringify({ tips: ["muscleMap"], news: 7 }));
    newsToShow(memory.store, NEWS, EXISTING);
    markNewsSeen(memory.store, IDS);
    expect(readHelpState(memory.store)).toEqual({ tips: ["muscleMap"], news: IDS });
  });

  it("shows nothing where storage keeps nothing, so the sheet never comes back at every start", () => {
    // A blocked store reads nothing and keeps nothing, as localStorageHelpStore does.
    const blocked: HelpStore = { get: () => null, set: () => undefined };
    expect(newsToShow(blocked, NEWS, EXISTING)).toEqual([]);
    expect(newsToShow(blocked, NEWS, EXISTING)).toEqual([]);
  });

  it("shows nothing where a value is kept but can no longer be written, as on a full storage (W2)", () => {
    // The value read back is the old one, so only the failed write tells that closing would not
    // be remembered and the sheet would come back at every start.
    const full: HelpStore = {
      get: () => '{"tips":["supersets"],"news":[]}',
      set: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(newsToShow(full, NEWS, EXISTING)).toEqual([]);
    expect(newsToShow(full, NEWS, EXISTING)).toEqual([]);
    // Dismissing a tip or closing the sheet there still does not break.
    expect(() => dismissTip(full, "muscleMap")).not.toThrow();
    expect(() => markNewsSeen(full, IDS)).not.toThrow();
  });

  it("shows nothing where a value of the same size still fits but the one closing writes does not", () => {
    // At its quota, storage takes back a value as long as the one it had, but nothing longer.
    const initial = '{"tips":["supersets"],"news":[]}';
    let stored = initial;
    const atQuota: HelpStore = {
      get: () => stored,
      set: (state: HelpState) => {
        const next = JSON.stringify(state);
        if (next.length > initial.length) throw new Error("QuotaExceededError");
        stored = next;
      },
    };
    expect(newsToShow(atQuota, NEWS, EXISTING)).toEqual([]);
    expect(stored).toBe(initial);
  });

  it("keeps what was stored: a tip dismissed before still counts, in the same shape", () => {
    const memory = memoryStore();
    dismissTip(memory.store, "supersets");
    expect(newsToShow(memory.store, NEWS, EXISTING)).toEqual(IDS);
    expect(JSON.parse(memory.stored() ?? "null")).toEqual({ tips: ["supersets"], news: [] });
  });
});
