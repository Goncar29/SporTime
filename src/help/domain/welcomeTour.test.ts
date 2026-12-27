// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { HELP_TOPICS } from "./helpTopic";
import { TOUR_ID, TOUR_SHIPPED, TOUR_STEPS, isNewAccount } from "./welcomeTour";

/** Local times, as the day it shipped starts at local midnight. */
const at = (year: number, month: number, day: number, hours = 0, minutes = 0) =>
  new Date(year, month - 1, day, hours, minutes).getTime();

describe("the welcome tour (welcome-tour D1-D4)", () => {
  it("shipped on 2026-12-27, under an id that never changes", () => {
    expect(TOUR_SHIPPED).toBe("2026-12-27");
    expect(TOUR_ID).toBe("welcome-tour");
    // The tips share the list it is kept in, so it is none of theirs.
    expect(HELP_TOPICS).not.toContain(TOUR_ID);
  });

  it("goes through what the app is, the timers, the routines, and the history with its progress", () => {
    expect(TOUR_STEPS).toEqual([
      { id: "welcome", topics: [] },
      { id: "timers", topics: ["timers"] },
      { id: "routines", topics: ["routines"] },
      { id: "history", topics: ["history", "progress"] },
    ]);
  });
});

describe("isNewAccount (D3)", () => {
  it.each([
    [
      "created the last minute before the day it shipped",
      at(2026, 12, 26, 23, 59),
      at(2026, 12, 27),
      false,
    ],
    ["created long before", at(2025, 3, 1), at(2026, 12, 27), false],
    ["created as that day starts", at(2026, 12, 27), at(2026, 12, 27), true],
    ["created on that day", at(2026, 12, 27, 15), at(2026, 12, 27, 15, 1), true],
    ["created 30 days ago, whatever the hour", at(2026, 12, 27, 8), at(2027, 1, 26, 22), true],
    ["created 31 days ago, whatever the hour", at(2026, 12, 27, 22), at(2027, 1, 27, 0), false],
    ["created months later, today", at(2027, 6, 3, 9), at(2027, 6, 3, 9), true],
    ["created months later, 30 days ago", at(2027, 6, 3, 9), at(2027, 7, 3, 9), true],
    ["created months later, 31 days ago", at(2027, 6, 3, 9), at(2027, 7, 4, 9), false],
    // The creation time is the server's: a clock behind it still has a new account.
    ["created after a clock a little behind", at(2026, 12, 27, 9), at(2026, 12, 27, 8, 58), true],
    ["created after a clock a year behind", at(2026, 12, 27, 9), at(2025, 12, 27, 9), true],
    ["created before it shipped, with a clock behind", at(2026, 12, 1), at(2026, 11, 1), false],
  ] as const)("an account %s", (_, createdAt, now, isNew) => {
    expect(isNewAccount(createdAt, now)).toBe(isNew);
  });

  it("is false while the creation time is unknown, or is no time", () => {
    expect(isNewAccount(null, at(2026, 12, 28))).toBe(false);
    expect(isNewAccount(Number.NaN, at(2026, 12, 28))).toBe(false);
  });
});
