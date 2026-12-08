// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryEntry } from "./historyEntry";
import {
  allRecords,
  beatenRecords,
  estimatedOneRepMax,
  exerciseRecords,
  recordsOf,
} from "./records";

const session = (
  id: string,
  finishedAt: number,
  exercises: Extract<HistoryEntry, { routine: string }>["exercises"],
): HistoryEntry => ({ id, routine: "Día A", exercises, finishedAt, activeMs: 1 });

// Newest first, as the history is listed.
const entries: HistoryEntry[] = [
  session("r3", 3, [
    { name: "Dominadas", sets: [{ reps: 8 }, { reps: 10 }] },
    { name: "Press banca", sets: [{ reps: 5, weight: 150, weightUnit: "lb" }] },
  ]),
  { id: "t", config: defaultConfig("tabata"), finishedAt: 2, activeMs: 1, marks: 0 },
  session("r1", 1, [
    {
      name: "press  BANCA ",
      sets: [
        { reps: 10, weight: 60, weightUnit: "kg" },
        { reps: 3, weight: 65, weightUnit: "kg" },
      ],
    },
    { name: "Dominadas", sets: [{ reps: 12, weight: 0, weightUnit: "kg" }] },
    { sets: [{ reps: 20, weight: 100, weightUnit: "kg" }] },
  ]),
];

describe("estimatedOneRepMax", () => {
  it("uses Epley's formula, weight × (1 + reps / 30), to one decimal", () => {
    expect(estimatedOneRepMax(60, 10)).toBe(80);
    expect(estimatedOneRepMax(65, 3)).toBe(71.5);
  });

  it("is the weight itself for a single rep", () => {
    expect(estimatedOneRepMax(100, 1)).toBe(100);
  });
});

describe("recordsOf", () => {
  it("finds the heaviest weight, the best estimated 1RM and, for sets without weight, the most reps", () => {
    expect(
      recordsOf([
        { reps: 10, weight: 60, weightUnit: "kg" },
        { reps: 3, weight: 65, weightUnit: "kg" },
        { reps: 15 },
        { reps: 9, weight: 0, weightUnit: "kg" },
      ]),
    ).toEqual({
      heaviest: { weight: 65, unit: "kg" },
      oneRepMax: { weight: 80, unit: "kg" },
      mostReps: 15,
    });
  });

  it("compares kg and lb after converting, and keeps the unit of the set that holds the record", () => {
    expect(
      recordsOf([
        { reps: 10, weight: 60, weightUnit: "kg" },
        { reps: 5, weight: 150, weightUnit: "lb" },
      ]),
    ).toEqual({
      heaviest: { weight: 150, unit: "lb" },
      oneRepMax: { weight: 80, unit: "kg" },
    });
  });

  it("has no 1RM for a weight without reps, and no records for empty sets", () => {
    expect(recordsOf([{ weight: 40, weightUnit: "kg" }, {}])).toEqual({
      heaviest: { weight: 40, unit: "kg" },
    });
    expect(recordsOf([])).toEqual({});
  });
});

describe("exerciseRecords", () => {
  it("reads every routine session of the exercise, ignoring letter case and extra spaces", () => {
    expect(exerciseRecords(entries, "Press banca")).toEqual({
      heaviest: { weight: 150, unit: "lb" },
      oneRepMax: { weight: 80, unit: "kg" },
    });
    expect(exerciseRecords(entries, " dominadas")).toEqual({ mostReps: 12 });
  });

  it("has none for an unnamed or new exercise", () => {
    expect(exerciseRecords(entries, undefined)).toEqual({});
    expect(exerciseRecords(entries, "Sentadilla")).toEqual({});
  });
});

describe("allRecords", () => {
  it("lists each named exercise with records once, by its newest name, newest first", () => {
    expect(allRecords(entries)).toEqual([
      { name: "Dominadas", records: { mostReps: 12 } },
      {
        name: "Press banca",
        records: { heaviest: { weight: 150, unit: "lb" }, oneRepMax: { weight: 80, unit: "kg" } },
      },
    ]);
  });

  it("is empty without routine sessions", () => {
    expect(allRecords([])).toEqual([]);
  });
});

describe("beatenRecords", () => {
  const before = recordsOf([
    { reps: 10, weight: 60, weightUnit: "kg" },
    { reps: 3, weight: 65, weightUnit: "kg" },
    { reps: 12 },
  ]);

  it("names each record the set strictly beats", () => {
    expect(beatenRecords(before, { reps: 2, weight: 70, weightUnit: "kg" })).toEqual(["heaviest"]);
    expect(beatenRecords(before, { reps: 11, weight: 60, weightUnit: "kg" })).toEqual([
      "oneRepMax",
    ]);
    expect(beatenRecords(before, { reps: 10, weight: 66, weightUnit: "kg" })).toEqual([
      "heaviest",
      "oneRepMax",
    ]);
    expect(beatenRecords(before, { reps: 13 })).toEqual(["mostReps"]);
  });

  it("compares a set in lb with records in kg", () => {
    expect(beatenRecords(before, { reps: 1, weight: 150, weightUnit: "lb" })).toEqual(["heaviest"]);
  });

  it("counts the same weight in the other unit as a tie, not a record", () => {
    // 60 kg is 132.28 lb, which a weight with one decimal can only write as 132.3.
    const sixty = recordsOf([{ reps: 1, weight: 60, weightUnit: "kg" }]);
    expect(beatenRecords(sixty, { reps: 1, weight: 132.3, weightUnit: "lb" })).toEqual([]);
    // A single rep is its own 1RM, so both records go up.
    expect(beatenRecords(sixty, { reps: 1, weight: 132.4, weightUnit: "lb" })).toEqual([
      "heaviest",
      "oneRepMax",
    ]);
    const inLb = recordsOf([{ reps: 1, weight: 132.3, weightUnit: "lb" }]);
    expect(beatenRecords(inLb, { reps: 1, weight: 60, weightUnit: "kg" })).toEqual([]);
    expect(beatenRecords(inLb, { reps: 1, weight: 60.1, weightUnit: "kg" })).toEqual([
      "heaviest",
      "oneRepMax",
    ]);
  });

  it("does not count a tie", () => {
    expect(beatenRecords(before, { reps: 10, weight: 60, weightUnit: "kg" })).toEqual([]);
    expect(beatenRecords(before, { reps: 12 })).toEqual([]);
  });

  it("celebrates nothing the first time: there is no record to beat yet", () => {
    expect(beatenRecords({}, { reps: 10, weight: 60, weightUnit: "kg" })).toEqual([]);
    expect(beatenRecords({}, { reps: 20 })).toEqual([]);
    expect(beatenRecords({ mostReps: 12 }, { reps: 5, weight: 20, weightUnit: "kg" })).toEqual([]);
  });
});
