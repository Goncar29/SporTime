// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { defaultConfig } from "../../workouts/domain/workout";
import {
  addMonths,
  dayKey,
  loadedSince,
  monthGrid,
  monthReachesBefore,
  sessionsByDay,
  sessionsOfDay,
} from "./calendar";
import type { HistoryEntry } from "./historyEntry";

// Local-time constructors only, so every case holds in any timezone (D4).
const at = (year: number, month: number, date: number, hour = 18, minute = 0) =>
  new Date(year, month, date, hour, minute).getTime();

const timer = (id: string, finishedAt: number): HistoryEntry => ({
  id,
  config: defaultConfig("tabata"),
  finishedAt,
  activeMs: 1,
  marks: 0,
});

const routine = (id: string, finishedAt: number): HistoryEntry => ({
  id,
  routine: "Día A",
  exercises: [],
  finishedAt,
  activeMs: 1,
});

const days = (grid: (number | null)[][]) => grid.flat().filter((day) => day !== null);

describe("dayKey", () => {
  it("names the local day, zero-padded", () => {
    expect(dayKey(at(2026, 0, 5))).toBe("2026-01-05");
    expect(dayKey(at(2026, 11, 31))).toBe("2026-12-31");
  });

  it("keeps a session at 23:50 and one at 00:10 on their own day (D4)", () => {
    expect(dayKey(at(2026, 2, 14, 23, 50))).toBe("2026-03-14");
    expect(dayKey(at(2026, 2, 15, 0, 10))).toBe("2026-03-15");
  });

  it("keeps both ends of a clock-change day on that day (D4)", () => {
    // Europe moves its clocks on 29 March 2026, the US on 8 March 2026.
    for (const date of [8, 29]) {
      expect(dayKey(at(2026, 2, date, 0, 30))).toBe(`2026-03-${String(date).padStart(2, "0")}`);
      expect(dayKey(at(2026, 2, date, 23, 30))).toBe(`2026-03-${String(date).padStart(2, "0")}`);
    }
  });
});

describe("sessionsByDay", () => {
  it("splits each day's sessions into routines and timers, in the given order (S2)", () => {
    const entries = [
      timer("t2", at(2026, 2, 15, 0, 10)),
      routine("r2", at(2026, 2, 14, 23, 50)),
      timer("t1", at(2026, 2, 14, 9)),
      routine("r1", at(2026, 2, 14, 8)),
    ];
    const byDay = sessionsByDay(entries);
    expect([...byDay.keys()]).toEqual(["2026-03-15", "2026-03-14"]);
    expect(byDay.get("2026-03-14")).toEqual({
      routines: [entries[1], entries[3]],
      timers: [entries[2]],
    });
    expect(byDay.get("2026-03-15")).toEqual({ routines: [], timers: [entries[0]] });
  });

  it("is empty without sessions", () => {
    expect(sessionsByDay([]).size).toBe(0);
  });
});

describe("sessionsOfDay", () => {
  it("lists a grouped day's routines and timers together, newest first (S3)", () => {
    const entries = [
      routine("r2", at(2026, 2, 14, 23, 50)),
      timer("t2", at(2026, 2, 14, 20)),
      timer("t1", at(2026, 2, 14, 9)),
      routine("r1", at(2026, 2, 14, 8)),
    ];
    expect(sessionsOfDay(sessionsByDay(entries).get("2026-03-14"))).toEqual(entries);
  });

  it("is empty for a day without sessions", () => {
    expect(sessionsOfDay(undefined)).toEqual([]);
  });
});

describe("monthGrid", () => {
  it("lays out a month starting on Sunday, Monday first (D1)", () => {
    expect(new Date(2026, 2, 1).getDay()).toBe(0);
    const grid = monthGrid(2026, 2);
    expect(grid[0]).toEqual([null, null, null, null, null, null, 1]);
    expect(grid.at(-1)).toEqual([30, 31, null, null, null, null, null]);
    expect(grid).toHaveLength(6);
  });

  it("starts a month starting on Monday in the first column", () => {
    expect(new Date(2026, 5, 1).getDay()).toBe(1);
    const grid = monthGrid(2026, 5);
    expect(grid[0]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(grid.at(-1)).toEqual([29, 30, null, null, null, null, null]);
  });

  it.each([
    [2026, 1, 28],
    [2028, 1, 29],
    [2026, 3, 30],
    [2026, 0, 31],
  ])("has every day of %i-%i once: %i days", (year, month, count) => {
    const grid = monthGrid(year, month);
    expect(days(grid)).toEqual(Array.from({ length: count }, (_, index) => index + 1));
    for (const week of grid) expect(week).toHaveLength(7);
  });

  it("puts each day under its own weekday, also across a clock change (D4)", () => {
    for (const month of [2, 9, 10]) {
      monthGrid(2026, month).forEach((week) =>
        week.forEach((day, column) => {
          if (day !== null) expect((new Date(2026, month, day).getDay() + 6) % 7).toBe(column);
        }),
      );
    }
  });
});

describe("addMonths", () => {
  it("moves across the year", () => {
    expect(addMonths({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(addMonths({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
    expect(addMonths({ year: 2026, month: 5 }, -1)).toEqual({ year: 2026, month: 4 });
  });
});

describe("loadedSince", () => {
  const entries = [routine("r", at(2026, 2, 20)), timer("t", at(2026, 2, 3, 23, 50))];

  it("is null when the history is not full (S4)", () => {
    expect(loadedSince(entries, false)).toBeNull();
  });

  it("is null without sessions", () => {
    expect(loadedSince([], true)).toBeNull();
  });

  it("is the local start of the oldest session's day when full (S4, D5)", () => {
    expect(loadedSince(entries, true)).toBe(new Date(2026, 2, 3).getTime());
  });
});

describe("monthReachesBefore", () => {
  const since = new Date(2026, 2, 3).getTime();

  it("is true for a month that starts before the loaded data (D5)", () => {
    expect(monthReachesBefore(2026, 2, since)).toBe(true);
    expect(monthReachesBefore(2026, 1, since)).toBe(true);
  });

  it("is true for the month of the oldest loaded day when it is the 1st, which may be cut (R3-001)", () => {
    expect(monthReachesBefore(2026, 2, new Date(2026, 2, 1).getTime())).toBe(true);
  });

  it("is false for a month after the oldest loaded day, or when nothing is cut", () => {
    expect(monthReachesBefore(2026, 3, since)).toBe(false);
    expect(monthReachesBefore(2026, 3, new Date(2026, 2, 31).getTime())).toBe(false);
    expect(monthReachesBefore(2026, 2, null)).toBe(false);
  });
});
