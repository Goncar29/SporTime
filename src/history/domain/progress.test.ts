// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryEntry } from "./historyEntry";
import { lastSets, trainedExercises, weeklyStreak, weightProgress } from "./progress";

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
