// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { parseRoutineSession, type RoutineSessionDraft } from "../routineSession";
import { guessMuscles } from "./dictionary";
import { MUSCLE_GROUPS, type ExerciseMuscles, type MuscleGroupId } from "./muscleGroups";
import { exercisesOfSession, sessionMuscleLoad, toLevels } from "./muscleLoad";

const zero = () =>
  Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, 0])) as Record<MuscleGroupId, number>;

const MUSCLES: Record<string, ExerciseMuscles> = {
  bench: { primary: ["chest"], secondary: ["triceps", "deltoids"] },
  dips: { primary: ["triceps", "chest"], secondary: ["deltoids"] },
  odd: { primary: ["chest"], secondary: ["chest", "triceps"] },
  none: { primary: [], secondary: [] },
};

const resolve = (name: string) => MUSCLES[name.toLowerCase().trim()];

describe("sessionMuscleLoad", () => {
  it("gives a primary group 1 per set and a secondary group 0.5 per set", () => {
    const load = sessionMuscleLoad([{ name: "bench", sets: 4 }], resolve);
    expect(load.weights).toEqual({ ...zero(), chest: 4, triceps: 2, deltoids: 2 });
    expect(load.unassigned).toEqual([]);
  });

  it("adds every exercise's sets to the groups they share", () => {
    const load = sessionMuscleLoad(
      [
        { name: "bench", sets: 3 },
        { name: "dips", sets: 2 },
      ],
      resolve,
    );
    expect(load.weights).toEqual({ ...zero(), chest: 5, triceps: 3.5, deltoids: 2.5 });
  });

  it("counts a group listed as primary and secondary as primary only", () => {
    const load = sessionMuscleLoad([{ name: "odd", sets: 2 }], resolve);
    expect(load.weights).toEqual({ ...zero(), chest: 2, triceps: 1 });
    expect(load.contributions.chest).toEqual([{ name: "odd", sets: 2, role: "primary" }]);
  });

  it("merges exercises whose names normalize alike, keeping the first name", () => {
    const load = sessionMuscleLoad(
      [
        { name: "Bench", sets: 2 },
        { name: "dips", sets: 1 },
        { name: " BENCH ", sets: 3 },
      ],
      resolve,
    );
    expect(load.weights).toEqual({ ...zero(), chest: 6, triceps: 3.5, deltoids: 3 });
    expect(load.contributions.chest).toEqual([
      { name: "Bench", sets: 5, role: "primary" },
      { name: "dips", sets: 1, role: "primary" },
    ]);
  });

  it("lists exercises with no muscles as unassigned, coloring nothing", () => {
    const load = sessionMuscleLoad(
      [
        { name: "Yoga", sets: 2 },
        { name: "none", sets: 1 },
        { name: "yoga", sets: 1 },
      ],
      resolve,
    );
    expect(load.weights).toEqual(zero());
    expect(load.unassigned).toEqual([
      { name: "Yoga", sets: 3 },
      { name: "none", sets: 1 },
    ]);
    expect(Object.values(load.contributions).flat()).toEqual([]);
  });

  it("lists, for each group, the exercises that worked it with their sets and role", () => {
    const load = sessionMuscleLoad(
      [
        { name: "bench", sets: 3 },
        { name: "dips", sets: 2 },
        { name: "Yoga", sets: 1 },
      ],
      resolve,
    );
    expect(load.contributions).toEqual({
      ...Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, []])),
      chest: [
        { name: "bench", sets: 3, role: "primary" },
        { name: "dips", sets: 2, role: "primary" },
      ],
      triceps: [
        { name: "bench", sets: 3, role: "secondary" },
        { name: "dips", sets: 2, role: "primary" },
      ],
      deltoids: [
        { name: "bench", sets: 3, role: "secondary" },
        { name: "dips", sets: 2, role: "secondary" },
      ],
    });
    expect(load.unassigned).toEqual([{ name: "Yoga", sets: 1 }]);
  });

  it("ignores exercises without sets", () => {
    const load = sessionMuscleLoad(
      [
        { name: "bench", sets: 0 },
        { name: "Yoga", sets: 0 },
      ],
      resolve,
    );
    expect(load).toEqual(sessionMuscleLoad([], resolve));
    expect(load.weights).toEqual(zero());
    expect(load.unassigned).toEqual([]);
  });

  it("works with the dictionary", () => {
    const load = sessionMuscleLoad(
      [
        { name: "Peso muerto rumano", sets: 3 },
        { name: "Hip thrust", sets: 2 },
      ],
      guessMuscles,
    );
    expect(load.weights.hamstrings).toBe(3 + 1);
    expect(load.weights.glutes).toBe(3 + 2);
    expect(load.weights.lowerBack).toBe(1.5);
  });
});

describe("toLevels", () => {
  it("scales each group from 0 to 1 against the session's highest", () => {
    const load = sessionMuscleLoad(
      [
        { name: "bench", sets: 4 },
        { name: "dips", sets: 0 },
      ],
      resolve,
    );
    expect(toLevels(load)).toEqual({ ...zero(), chest: 1, triceps: 0.5, deltoids: 0.5 });
  });

  it("is 0 for every group when nothing was worked", () => {
    expect(toLevels(sessionMuscleLoad([{ name: "Yoga", sets: 3 }], resolve))).toEqual(zero());
    expect(toLevels({ weights: zero() })).toEqual(zero());
  });
});

describe("exercisesOfSession", () => {
  const session: RoutineSessionDraft = {
    routine: "Día A",
    exercises: [
      {
        name: "Press banca",
        sets: [
          { reps: 10, weight: 60, weightUnit: "kg" },
          { reps: 8, weight: 62.5, weightUnit: "kg" },
        ],
      },
      { name: "Dominadas", sets: [{}] },
      { sets: [{ reps: 12 }] },
      { name: "Curl", sets: [] },
      { name: "PRESS  BANCA", sets: [{ reps: 6 }] },
    ],
    finishedAt: 1_000,
    activeMs: 1_800_000,
  };

  it("gives each named exercise its sets done, merging names that normalize alike", () => {
    expect(exercisesOfSession(session)).toEqual([
      { name: "Press banca", sets: 3 },
      { name: "Dominadas", sets: 1 },
    ]);
  });

  it("reads a session as stored in the history", () => {
    const parsed = parseRoutineSession("s1", {
      routine: "Día A",
      exercises: "Press banca\t10x60kg 8x62.5kg\nDominadas\t-\n\t12\nPress Banca\t6",
      finishedAt: 1_000,
      activeMs: 1_800_000,
    });
    expect(parsed).not.toBeNull();
    expect(exercisesOfSession(parsed!)).toEqual([
      { name: "Press banca", sets: 3 },
      { name: "Dominadas", sets: 1 },
    ]);
  });

  it("is empty for a session with no named exercise", () => {
    expect(exercisesOfSession({ exercises: [{ sets: [{ reps: 5 }] }] })).toEqual([]);
  });
});
