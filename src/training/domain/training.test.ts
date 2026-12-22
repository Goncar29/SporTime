// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import type { Routine } from "../../routines/domain/routine";
import {
  completeSet,
  finishTraining,
  groupPlace,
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

/** Supersets and circuits (routine-groups S4, S5, D4): A = Press+Remo ×2, B = 3 ×2, then A = 2 ×3. */
const grouped: Routine = {
  id: "g1",
  name: "Día G",
  createdAt: 1,
  stages: [
    {
      exercises: [
        { name: "Press", restSeconds: 90 },
        { name: "Remo", restSeconds: 60 },
        { name: "Curl", restSeconds: 45 },
        { name: "Fondos", restSeconds: 45 },
        { name: "Dominadas", restSeconds: 45 },
        { name: "Suelto", restSeconds: 30 },
      ],
    },
    { exercises: [{ name: "Plancha" }, { name: "Sentadilla", restSeconds: 20 }] },
  ],
  groups: [
    { stage: 0, first: 0, last: 1, rounds: 2, restSeconds: 120 },
    { stage: 0, first: 2, last: 4, rounds: 2, restSeconds: 0 },
    { stage: 1, first: 0, last: 1, rounds: 3, restSeconds: 75 },
  ],
};

describe("training a group (routine-groups S4, S5, D4)", () => {
  /** Logs one empty set, returning what the domain says happens next. */
  const step = (training: ReturnType<typeof startTraining>) => completeSet(training, {});

  it("maps the routine's groups onto the training's exercises, lettered per stage", () => {
    expect(startTraining(grouped, 0).groups).toEqual([
      { first: 0, last: 1, rounds: 2, restSeconds: 120, letter: "A" },
      { first: 2, last: 4, rounds: 2, restSeconds: 0, letter: "B" },
      { first: 6, last: 7, rounds: 3, restSeconds: 75, letter: "A" },
    ]);
  });

  it("orders and letters the groups by their place, however the routine lists them (T7)", () => {
    const unsorted: Routine = {
      ...grouped,
      groups: [
        { stage: 1, first: 0, last: 1, rounds: 3, restSeconds: 75 },
        { stage: 0, first: 2, last: 4, rounds: 2, restSeconds: 0 },
        { stage: 0, first: 0, last: 1, rounds: 2, restSeconds: 120 },
      ],
    };
    const training = startTraining(unsorted, 0);
    expect(training.groups).toEqual(startTraining(grouped, 0).groups);
    expect(groupPlace(training, 0)).toMatchObject({ tag: "A1" });
    expect(groupPlace(training, 3)).toMatchObject({ tag: "B2" });
    expect(groupPlace(training, 7)).toMatchObject({ tag: "A2" });
    // Kept on the device, it reads back with its groups.
    expect(parseTraining(JSON.parse(JSON.stringify(training)))).toEqual(training);
  });

  it("leaves a routine without groups exactly as before", () => {
    expect("groups" in startTraining(routine, 0)).toBe(false);
  });

  it("goes to the next exercise of the group without rest, then back to the first after the group rest", () => {
    let outcome = step(startTraining(grouped, 0));
    expect(outcome.training.current).toBe(1);
    expect(outcome.restSeconds).toBe(0);
    expect(outcome.training.sets[0]).toEqual([{}]);

    outcome = step(outcome.training);
    expect(outcome.training.current).toBe(0);
    // The group's rest, not Remo's own 60 s.
    expect(outcome.restSeconds).toBe(120);
  });

  it("moves on to the first exercise after the group once every round is done", () => {
    let training = startTraining(grouped, 0);
    const rests: number[] = [];
    const currents: number[] = [];
    for (let index = 0; index < 4; index++) {
      const outcome = step(training);
      training = outcome.training;
      rests.push(outcome.restSeconds);
      currents.push(training.current);
    }
    expect(currents).toEqual([1, 0, 1, 2]);
    expect(rests).toEqual([0, 120, 0, 120]);
    expect(training.sets.slice(0, 2)).toEqual([
      [{}, {}],
      [{}, {}],
    ]);
  });

  it("keeps a circuit going through all of its exercises, with a rest of 0 when it has none", () => {
    let training = moveTo(startTraining(grouped, 0), 2);
    const currents: number[] = [];
    for (let index = 0; index < 6; index++) {
      training = step(training).training;
      currents.push(training.current);
    }
    expect(currents).toEqual([3, 4, 2, 3, 4, 5]);
  });

  it("stays on the last exercise when the group ends the training", () => {
    let training = moveTo(startTraining(grouped, 0), 6);
    for (let index = 0; index < 6; index++) training = step(training).training;
    expect(training.current).toBe(7);
    expect(training.sets.slice(6)).toEqual([
      [{}, {}, {}],
      [{}, {}, {}],
    ]);
  });

  it("rests after every set outside a group, with the exercise's own rest, without moving", () => {
    const training = moveTo(startTraining(grouped, 0), 5);
    const outcome = step(training);
    expect(outcome.training.current).toBe(5);
    expect(outcome.restSeconds).toBe(30);
    expect(step(startTraining(routine, 0))).toMatchObject({ restSeconds: 90 });
    expect(step(moveTo(startTraining(routine, 0), 2))).toMatchObject({ restSeconds: 0 });
    expect(step(startTraining(routine, 0)).training.current).toBe(0);
  });

  it("logSet advances the same way", () => {
    expect(logSet(startTraining(grouped, 0), { reps: 8 }).current).toBe(1);
    expect(logSet(startTraining(routine, 0), { reps: 8 }).current).toBe(0);
  });

  it("allows more sets than rounds, up to the set limit, and stops moving at the limit", () => {
    let training = startTraining(grouped, 0);
    for (let index = 0; index < 50; index++) training = moveTo(step(training).training, 0);
    expect(training.sets[0]).toHaveLength(20);
    // At the limit, nothing is logged, so nothing moves and no rest starts.
    const outcome = step(training);
    expect(outcome.training).toEqual(training);
    expect(outcome.restSeconds).toBe(0);
  });

  it("lets prev and next move freely inside and out of a group", () => {
    const training = moveTo(moveTo(startTraining(grouped, 0), 4), 1);
    expect(training.current).toBe(1);
  });

  it("says which group, place and round the current exercise is in", () => {
    let training = startTraining(grouped, 0);
    expect(groupPlace(training)).toEqual({
      letter: "A",
      size: 2,
      tag: "A1",
      round: 1,
      rounds: 2,
      restSeconds: 120,
    });
    training = step(step(step(training).training).training).training;
    expect(groupPlace(training)).toMatchObject({ tag: "A2", round: 2, rounds: 2 });
    expect(groupPlace(training, 3)).toMatchObject({ letter: "B", size: 3, tag: "B2", round: 1 });
    expect(groupPlace(training, 7)).toMatchObject({ letter: "A", tag: "A2", rounds: 3 });
    expect(groupPlace(training, 5)).toBeNull();
    expect(groupPlace(startTraining(routine, 0))).toBeNull();
    // Past the last round it says the last one.
    for (let index = 0; index < 4; index++) training = moveTo(step(training).training, 0);
    expect(groupPlace(training)).toMatchObject({ round: 2, rounds: 2 });
  });

  it("keeps only the groups whose exercises all fit in the training", () => {
    const long: Routine = {
      ...grouped,
      stages: [
        { exercises: Array.from({ length: 15 }, (_, index) => ({ name: `E${index}` })) },
        ...Array.from({ length: 9 }, () => ({
          exercises: Array.from({ length: 15 }, () => ({ name: "X" })),
        })),
      ],
      groups: [
        { stage: 0, first: 0, last: 1, rounds: 2, restSeconds: 60 },
        { stage: 9, first: 13, last: 14, rounds: 2, restSeconds: 60 },
      ],
    };
    // 10 stages of 15 is 150, exactly the limit; a 151st would not fit, so test the boundary.
    expect(startTraining(long, 0).groups).toHaveLength(2);
    const longer: Routine = {
      ...long,
      stages: [
        { exercises: Array.from({ length: 16 }, (_, index) => ({ name: `E${index}` })) },
        ...long.stages.slice(1),
      ],
      groups: [{ stage: 9, first: 13, last: 14, rounds: 2, restSeconds: 60 }],
    };
    expect(startTraining(longer, 0).groups).toBeUndefined();
  });
});

describe("finishing a grouped training (routine-groups S7, D5)", () => {
  it("keeps a flat list of exercises with their sets", () => {
    let training = startTraining(grouped, 1_000);
    for (let index = 0; index < 4; index++) training = completeSet(training, { reps: 5 }).training;
    expect(finishTraining(training, 2_000)).toEqual({
      routine: "Día G",
      exercises: [
        { name: "Press", sets: [{ reps: 5 }, { reps: 5 }] },
        { name: "Remo", sets: [{ reps: 5 }, { reps: 5 }] },
      ],
      finishedAt: 2_000,
      activeMs: 1_000,
    });
  });
});

describe("a grouped training kept on the device (routine-groups D4)", () => {
  const kept = () => completeSet(startTraining(grouped, 1_000), { reps: 8 }).training;
  const stored = () => JSON.parse(JSON.stringify(kept())) as Record<string, unknown>;

  it("reads back its groups", () => {
    expect(parseTraining(stored())).toEqual(kept());
    expect(parseTraining(stored())?.current).toBe(1);
  });

  it("reads a training kept by the version before groups as ungrouped", () => {
    // Exactly the shape the previous version saved: no `groups` key.
    const old = {
      routineId: "r1",
      routine: "Día A",
      startedAt: 1_000,
      exercises: [
        {
          exercise: { name: "Press banca", repsMin: 8, restSeconds: 90 },
          stage: "Fuerza",
          position: 1,
        },
        { exercise: { name: "Remo", restSeconds: 60 }, stage: "Fuerza", position: 2 },
      ],
      current: 0,
      sets: [[{ reps: 10, weight: 60, weightUnit: "kg" }], []],
    };
    const training = parseTraining(old);
    expect(training).not.toBeNull();
    expect(training?.groups).toBeUndefined();
    expect(groupPlace(training!)).toBeNull();
    const outcome = completeSet(training!, { reps: 9 });
    expect(outcome.training.current).toBe(0);
    expect(outcome.restSeconds).toBe(90);
  });

  it("drops a training whose groups it cannot fully trust", () => {
    const group = { first: 0, last: 1, rounds: 2, restSeconds: 120, letter: "A" };
    const broken: unknown[] = [
      "x",
      [null],
      [{ ...group, first: 1 }],
      [{ ...group, last: 8 }],
      [{ ...group, first: -1 }],
      [{ ...group, rounds: 0 }],
      [{ ...group, rounds: 21 }],
      [{ ...group, restSeconds: 3_601 }],
      [{ ...group, restSeconds: 1.5 }],
      [{ ...group, letter: "a" }],
      [{ ...group, letter: "AB" }],
      [group, { ...group, first: 1, last: 2 }],
    ];
    for (const groups of broken) expect(parseTraining({ ...stored(), groups })).toBeNull();
  });
});
