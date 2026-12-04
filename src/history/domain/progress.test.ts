// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryEntry } from "./historyEntry";
import {
  lastSets,
  streakEdge,
  trainedExercises,
  weekStart,
  weeklyStreak,
  weightProgress,
} from "./progress";

const day = (month: number, date: number, hour = 18) => new Date(2026, month, date, hour).getTime();

const timer = (finishedAt: number): HistoryEntry => ({
  id: `t${finishedAt}`,
  config: defaultConfig("tabata"),
  finishedAt,
  activeMs: 1,
  marks: 0,
});

// Newest first, as the history is listed.
const entries: HistoryEntry[] = [
  {
    id: "r3",
    routine: "Día A",
    exercises: [{ name: "Remo", sets: [{ reps: 12 }] }],
    finishedAt: day(11, 3),
    activeMs: 1,
  },
  timer(day(11, 2)),
  {
    id: "r2",
    routine: "Día A",
    exercises: [
      {
        name: "press  BANCA ",
        sets: [
          { reps: 10, weight: 60, weightUnit: "kg" },
          { reps: 8, weight: 65, weightUnit: "kg" },
        ],
      },
    ],
    finishedAt: day(10, 26),
    activeMs: 1,
  },
  {
    id: "r1",
    routine: "Día A",
    exercises: [
      { name: "Press banca", sets: [{ reps: 10, weight: 110, weightUnit: "lb" }, { reps: 10 }] },
    ],
    finishedAt: day(10, 19),
    activeMs: 1,
  },
];

describe("lastSets (S4)", () => {
  it("finds the sets of the newest session with that exercise, ignoring case and spaces", () => {
    expect(lastSets(entries, "Press Banca")).toEqual([
      { reps: 10, weight: 60, weightUnit: "kg" },
      { reps: 8, weight: 65, weightUnit: "kg" },
    ]);
    expect(lastSets(entries, "Sentadilla")).toBeUndefined();
    expect(lastSets(entries, undefined)).toBeUndefined();
  });
});

describe("weightProgress (S4, S6)", () => {
  it("gives the heaviest set of each session, oldest first, in the newest session's unit", () => {
    expect(weightProgress(entries, "press banca")).toEqual({
      unit: "kg",
      points: [
        { finishedAt: day(10, 19), weight: 49.9 },
        { finishedAt: day(10, 26), weight: 65 },
      ],
    });
  });

  it("has no points for an exercise never done with a weight", () => {
    expect(weightProgress(entries, "Remo")).toEqual({ unit: "kg", points: [] });
  });
});

describe("trainedExercises", () => {
  it("lists each exercise done with a weight once, by its newest name, newest first", () => {
    expect(trainedExercises(entries)).toEqual(["press  BANCA "]);
  });
});

describe("weeklyStreak (S5, S6)", () => {
  it("counts weeks in a row, Monday to Sunday, with routine or timer sessions", () => {
    // Thursday 3 Dec: this week (r3, Wed 2 timer), 23-29 Nov (r2), 16-22 Nov (r1).
    expect(weeklyStreak(entries, day(11, 3, 20))).toBe(3);
  });

  it("does not break before this week ends, but does once a whole week is missed", () => {
    const older = entries.slice(2);
    // Sunday 6 Dec: nothing yet this week (from 30 Nov), but last week had r2.
    expect(weeklyStreak(older, day(11, 6))).toBe(2);
    // Monday 7 Dec: the week of 30 Nov had nothing.
    expect(weeklyStreak(older, day(11, 7))).toBe(0);
  });

  it("is zero without sessions", () => {
    expect(weeklyStreak([], day(11, 3))).toBe(0);
  });
});

describe("weekStart (T13, S15)", () => {
  const midnight = (month: number, date: number) => new Date(2026, month, date).getTime();

  it("is the local midnight of the Monday that starts the week, whatever the day and hour", () => {
    // Thursday 3 Dec 2026, late evening; the week starts on Monday 30 Nov.
    expect(weekStart(day(11, 3, 23))).toBe(midnight(10, 30));
    expect(weekStart(midnight(10, 30))).toBe(midnight(10, 30));
    // Sunday 6 Dec, just before midnight, is still the week of 30 Nov.
    expect(weekStart(new Date(2026, 11, 6, 23, 59).getTime())).toBe(midnight(10, 30));
    expect(weekStart(day(11, 3), 1)).toBe(midnight(11, 7));
    expect(weekStart(day(11, 3), -2)).toBe(midnight(10, 16));
  });

  it("stays on local Monday midnights across clock changes, week after week for a whole year", () => {
    // Every clock change of this time zone in 2026 falls inside one of these weeks (Europe's
    // on 29 Mar and 25 Oct, America's on 8 Mar and 1 Nov, the south's in April and September),
    // where a week is 167 or 169 hours, not 7 × 24.
    let monday = midnight(0, 5);
    for (let week = 0; week < 53; week++) {
      const next = weekStart(monday, 1);
      const date = new Date(next);
      expect([date.getDay(), date.getHours(), date.getMinutes()]).toEqual([1, 0, 0]);
      expect(next).toBe(new Date(2026, 0, 5 + 7 * (week + 1)).getTime());
      expect(weekStart(next, -1)).toBe(monday);
      expect(weekStart(next - 1)).toBe(monday);
      monday = next;
    }
  });
});

describe("streakEdge (T13, S15)", () => {
  /** One timer session a week, the newest in the week of `newest`, going back `weeks` weeks. */
  const weekly = (newest: number, weeks: number) =>
    Array.from({ length: weeks }, (_, index) => timer(weekStart(newest, -index) + 86_400_000));
  const now = day(11, 3);

  it("is the start of the oldest loaded week when the streak reaches it and the list is full", () => {
    const loaded = weekly(now, 100);
    expect(weeklyStreak(loaded, now)).toBe(100);
    expect(streakEdge(loaded, now, true)).toBe(weekStart(now, -99));
  });

  it("also when this week has nothing yet", () => {
    const loaded = weekly(weekStart(now, -1), 100);
    expect(streakEdge(loaded, now, true)).toBe(weekStart(now, -100));
  });

  it("is none when every session was loaded", () => {
    expect(streakEdge(weekly(now, 99), now, false)).toBeNull();
  });

  it("is none when the streak breaks after the oldest loaded week", () => {
    const loaded = weekly(now, 100);
    loaded.splice(50, 1);
    expect(streakEdge(loaded, now, true)).toBeNull();
  });

  it("is none without a streak", () => {
    expect(streakEdge(weekly(weekStart(now, -3), 100), now, true)).toBeNull();
    expect(streakEdge([], now, true)).toBeNull();
  });
});

describe("an exercise done more than once in a session (T10, JD-A-005)", () => {
  // Bench press twice: first without a weight (a warm-up), then with one.
  const repeated: HistoryEntry[] = [
    {
      id: "r2",
      routine: "Día B",
      exercises: [
        { name: "Press banca", sets: [{ reps: 15 }] },
        { name: "Remo", sets: [{ reps: 12, weight: 40, weightUnit: "kg" }] },
        {
          name: "press banca",
          sets: [
            { reps: 8, weight: 70, weightUnit: "kg" },
            { reps: 6, weight: 75, weightUnit: "kg" },
          ],
        },
      ],
      finishedAt: day(11, 3),
      activeMs: 1,
    },
    {
      id: "r1",
      routine: "Día B",
      exercises: [
        { name: "Press banca", sets: [{ reps: 8, weight: 80, weightUnit: "kg" }] },
        { name: "Press banca", sets: [{ reps: 12, weight: 60, weightUnit: "kg" }] },
      ],
      finishedAt: day(10, 26),
      activeMs: 1,
    },
  ];

  it("charts the heaviest set across every time it was done in a session", () => {
    expect(weightProgress(repeated, "Press banca")).toEqual({
      unit: "kg",
      points: [
        { finishedAt: day(10, 26), weight: 80 },
        { finishedAt: day(11, 3), weight: 75 },
      ],
    });
  });

  it("gives last time's sets of every time it was done, in the order they were done", () => {
    expect(lastSets(repeated, "Press banca")).toEqual([
      { reps: 15 },
      { reps: 8, weight: 70, weightUnit: "kg" },
      { reps: 6, weight: 75, weightUnit: "kg" },
    ]);
  });

  it("lists only exercises that have a point to chart", () => {
    const names = trainedExercises(repeated);
    expect(names).toEqual(["Remo", "press banca"]);
    for (const name of names)
      expect(weightProgress(repeated, name).points.length).toBeGreaterThan(0);
  });
});
