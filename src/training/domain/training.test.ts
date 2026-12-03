// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import type { Routine } from "../../routines/domain/routine";
import {
  finishTraining,
  logSet,
  moveTo,
  parseTraining,
  removeLastSet,
  restTimeline,
  startTraining,
} from "./training";

const routine: Routine = {
  id: "r1",
  name: "Día A",
  createdAt: 1,
  stages: [
    {
      name: "Fuerza",
      exercises: [
        {
          name: "Press banca",
          repsMin: 8,
          repsMax: 10,
          restSeconds: 90,
          weight: 60,
          weightUnit: "kg",
        },
        { name: "Remo", restSeconds: 60 },
      ],
    },
    { exercises: [{ notes: "Plancha 1 minuto" }] },
  ],
};

describe("training a routine (S1, S2)", () => {
  it("lays out every exercise of every stage in order, with no sets done yet", () => {
    const training = startTraining(routine, 1_000);
    expect(training.exercises.map(({ exercise }) => exercise.name)).toEqual([
      "Press banca",
      "Remo",
      undefined,
    ]);
    expect(training.exercises[0]).toMatchObject({ stage: "Fuerza", position: 1 });
    expect(training.exercises[2]).toMatchObject({ stage: undefined, position: 3 });
    expect(training.current).toBe(0);
    expect(training.sets).toEqual([[], [], []]);
  });

  it("logs sets on the current exercise and keeps them when moving around", () => {
    let training = startTraining(routine, 1_000);
    training = logSet(training, { reps: 10, weight: 60, weightUnit: "kg" });
    training = logSet(training, { reps: 8, weight: 60, weightUnit: "kg" });
    training = moveTo(training, 1);
    training = logSet(training, {});
    training = moveTo(training, 0);
    expect(training.current).toBe(0);
    expect(training.sets).toEqual([
      [
        { reps: 10, weight: 60, weightUnit: "kg" },
        { reps: 8, weight: 60, weightUnit: "kg" },
      ],
      [{}],
      [],
    ]);
  });

  it("stays inside the routine and stops adding sets at the limit", () => {
    let training = moveTo(startTraining(routine, 1_000), 7);
    expect(training.current).toBe(2);
    training = moveTo(training, -1);
    expect(training.current).toBe(0);
    for (let index = 0; index < 25; index++) training = logSet(training, { reps: 5 });
    expect(training.sets[0]).toHaveLength(20);
  });

  it("undoes the last set of the current exercise", () => {
    let training = logSet(logSet(startTraining(routine, 1_000), { reps: 10 }), { reps: 8 });
    training = removeLastSet(training);
    expect(training.sets[0]).toEqual([{ reps: 10 }]);
    expect(removeLastSet(moveTo(training, 1)).sets).toEqual(training.sets);
  });
});

describe("finishing (S4)", () => {
  it("keeps only exercises with sets, with the routine's name and the time it took", () => {
    let training = startTraining(routine, 1_000);
    training = logSet(training, { reps: 10, weight: 60, weightUnit: "kg" });
    training = logSet(moveTo(training, 2), {});
    expect(finishTraining(training, 61_000)).toEqual({
      routine: "Día A",
      exercises: [
        { name: "Press banca", sets: [{ reps: 10, weight: 60, weightUnit: "kg" }] },
        { sets: [{}] },
      ],
      finishedAt: 61_000,
      activeMs: 60_000,
    });
  });

  it("has nothing to keep when no set was done", () => {
    expect(finishTraining(startTraining(routine, 1_000), 5_000)).toBeNull();
  });
});

describe("restTimeline (S3)", () => {
  it("is one countdown rest phase of the exercise's rest", () => {
    expect(restTimeline(90)).toEqual({
      phases: [
        {
          kind: "rest",
          startMs: 0,
          durationMs: 90_000,
          display: "countdown",
          round: 1,
          totalRounds: 1,
          set: 1,
          totalSets: 1,
        },
      ],
      totalMs: 90_000,
    });
  });
});

describe("a training kept on the device (T11, S13)", () => {
  const kept = () => {
    let training = startTraining(routine, 1_000);
    training = logSet(training, { reps: 10, weight: 60, weightUnit: "kg" });
    training = logSet(training, {});
    return moveTo(logSet(moveTo(training, 1), { weight: 22.5, weightUnit: "lb" }), 2);
  };
  const stored = () => JSON.parse(JSON.stringify(kept())) as Record<string, unknown>;

  it("remembers which routine it is, by id and name", () => {
    expect(startTraining(routine, 1_000)).toMatchObject({ routineId: "r1", routine: "Día A" });
  });

  it("reads back exactly what was kept", () => {
    expect(parseTraining(stored())).toEqual(kept());
  });

  it("reads a training started long ago with its own start", () => {
    expect(parseTraining({ ...stored(), startedAt: 5 })?.startedAt).toBe(5);
  });

  it("drops anything it cannot fully trust", () => {
    const broken: unknown[] = [
      null,
      "text",
      [],
      { ...stored(), routineId: 7 },
      { ...stored(), routine: "" },
      { ...stored(), startedAt: Number.NaN },
      { ...stored(), startedAt: "1000" },
      { ...stored(), current: 3 },
      { ...stored(), current: -1 },
      { ...stored(), current: 0.5 },
      { ...stored(), exercises: [] },
      { ...stored(), exercises: "x" },
      { ...stored(), sets: [[], []] },
      { ...stored(), sets: [[{ reps: 0 }], [], []] },
      { ...stored(), sets: [[{ weight: 60, weightUnit: "st" }], [], []] },
      { ...stored(), sets: [Array.from({ length: 21 }, () => ({ reps: 5 })), [], []] },
      { ...stored(), sets: [[null], [], []] },
      {
        ...stored(),
        exercises: [{ exercise: {}, position: 1 }, ...(stored().exercises as unknown[]).slice(1)],
      },
      {
        ...stored(),
        exercises: [
          { exercise: { name: "Press" }, stage: 3, position: 1 },
          ...(stored().exercises as unknown[]).slice(1),
        ],
      },
      {
        ...stored(),
        exercises: [
          { exercise: { name: "Press" }, position: 0 },
          ...(stored().exercises as unknown[]).slice(1),
        ],
      },
    ];
    for (const raw of broken) expect(parseTraining(raw)).toBeNull();
  });
});
