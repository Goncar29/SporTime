// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Routine } from "../../../routines/domain/routine";
import { completeSet, finishTraining, startTraining } from "../../../training/domain/training";
import { defaultConfig } from "../../../workouts/domain/workout";
import { loadedSince } from "../calendar";
import type { HistoryEntry } from "../historyEntry";
import { weekStart } from "../progress";
import type { RoutineSession } from "../routineSession";
import type { MuscleCorrection } from "./corrections";
import { MUSCLE_GROUPS, type MuscleGroupId } from "./muscleGroups";
import { exercisesOfSession, sessionMuscleLoad, toLevels } from "./muscleLoad";
import { compareMuscles, firstWeek, muscleWeek } from "./muscleWeek";
import { muscleResolver } from "./resolveMuscles";

const zero = () =>
  Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, 0])) as Record<MuscleGroupId, number>;

let next = 0;
/** A routine session with that many sets of each exercise; "" is one without a name. */
const routine = (finishedAt: number, ...done: [name: string, sets: number][]): RoutineSession => ({
  id: `r${next++}`,
  routine: "Día A",
  exercises: done.map(([name, sets]) => ({
    ...(name !== "" && { name }),
    sets: Array.from({ length: sets }, () => ({ reps: 8 })),
  })),
  finishedAt,
  activeMs: 1_800_000,
});
const timer = (finishedAt: number): HistoryEntry => ({
  id: `t${next++}`,
  config: defaultConfig("tabata"),
  finishedAt,
  activeMs: 240_000,
  marks: 0,
});

/** A local time of December 2026, whose Mondays are 7, 14, 21 and 28 (0 and below: November). */
const at = (day: number, hours = 18, minutes = 0) =>
  new Date(2026, 11, day, hours, minutes).getTime();
const MONDAY = at(14, 0);
const guesses = muscleResolver([]);
/** The week's sets per muscle, only the muscles worked. */
const weights = (
  entries: readonly HistoryEntry[],
  start = MONDAY,
  corrections: MuscleCorrection[] = [],
) => {
  const load = sessionMuscleLoad(
    muscleWeek(entries, start, null).exercises,
    muscleResolver(corrections),
  );
  return Object.fromEntries(Object.entries(load.weights).filter(([, sets]) => sets > 0));
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("muscleWeek (weekly-muscles D1, D2)", () => {
  it.each([
    ["Monday 00:00", at(14, 0), true],
    ["the minute before", at(13, 23, 59), false],
    ["Sunday 23:59", at(20, 23, 59), true],
    ["the next Monday 00:00", at(21, 0), false],
  ])("a session finished on %s: counted or not", (_, finishedAt, counted) => {
    const week = muscleWeek([routine(finishedAt, ["Press banca", 3])], MONDAY, null);
    expect(week.start).toBe(MONDAY);
    expect(week.sessions).toBe(counted ? 1 : 0);
    expect(week.exercises).toEqual(counted ? [{ name: "Press banca", sets: 3 }] : []);
  });

  it.each([
    // In Madrid the clocks go back on Sunday 25 October 2026 and forward on Sunday 29 March.
    ["goes back", 2026, 9, 19, 169],
    ["goes forward", 2026, 2, 23, 167],
  ])("runs midnight to midnight in a week whose clock %s", (_, year, month, monday, hours) => {
    vi.stubEnv("TZ", "Europe/Madrid");
    const local = (day: number, hour = 0, minute = 0) =>
      new Date(year, month, day, hour, minute).getTime();
    const start = local(monday);
    // Proves the clocks do change here: without that this test could not fail.
    expect((weekStart(start, 1) - start) / 3_600_000).toBe(hours);
    const entries = [
      routine(local(monday + 7), ["Remo", 5]),
      routine(local(monday + 6, 23, 59), ["Remo", 2]),
      routine(start, ["Remo", 1]),
      routine(local(monday - 1, 23, 59), ["Remo", 7]),
    ];
    expect(muscleWeek(entries, start, null).exercises).toEqual([{ name: "Remo", sets: 3 }]);
    expect(muscleWeek(entries, start, null).before).toEqual([{ name: "Remo", sets: 7 }]);
    expect(muscleWeek(entries, weekStart(start, 1), null).exercises).toEqual([
      { name: "Remo", sets: 5 },
    ]);
  });

  it("crosses the year's end: 28 December to 3 January", () => {
    const entries = [
      routine(new Date(2027, 0, 4).getTime(), ["Remo", 5]),
      routine(new Date(2027, 0, 3, 23, 59).getTime(), ["Remo", 2]),
      routine(at(31, 23, 59), ["Remo", 1]),
      routine(at(28, 0), ["Remo", 1]),
      routine(at(27, 23, 59), ["Remo", 7]),
    ];
    const week = muscleWeek(entries, at(28, 0), null);
    expect(week.sessions).toBe(3);
    expect(week.exercises).toEqual([{ name: "Remo", sets: 4 }]);
    expect(week.before).toEqual([{ name: "Remo", sets: 7 }]);
  });

  it("adds up several sessions a day and an exercise written in several ways, under its newest name", () => {
    const entries = [
      routine(at(16, 20), ["PRESS  bánca", 2], ["Remo", 1]),
      routine(at(16, 9), ["Press banca", 3]),
      routine(at(14, 9), ["Remo", 4], ["press-banca", 1]),
    ];
    expect(muscleWeek(entries, MONDAY, null)).toEqual({
      start: MONDAY,
      sessions: 3,
      exercises: [
        { name: "PRESS  bánca", sets: 6 },
        { name: "Remo", sets: 5 },
      ],
      partial: false,
      before: [],
    });
  });

  it("counts 1 per set for a primary muscle and 0.5 for a secondary one, with the corrections", () => {
    const entries = [routine(at(16), ["Press banca", 4], ["Malabares", 3])];
    expect(weights(entries)).toEqual({ chest: 4, triceps: 2, deltoids: 2 });
    expect(
      weights(entries, MONDAY, [
        { key: "malabares", primary: ["forearms"], secondary: ["calves"] },
        { key: "press banca", primary: ["abs"], secondary: [] },
      ]),
    ).toEqual({ forearms: 3, calves: 1.5, abs: 4 });
  });

  it("keeps the unrecognised exercises, and leaves out the unnamed ones and the timers", () => {
    const entries = [
      timer(at(17)),
      routine(at(16), ["Malabares", 3], ["", 2]),
      routine(at(15), ["", 5]),
    ];
    const week = muscleWeek(entries, MONDAY, null);
    // The session with nothing named is still a routine session of that week.
    expect(week.sessions).toBe(2);
    expect(week.exercises).toEqual([{ name: "Malabares", sets: 3 }]);
    expect(sessionMuscleLoad(week.exercises, guesses)).toMatchObject({
      weights: zero(),
      unassigned: [{ name: "Malabares", sets: 3 }],
    });
    expect(muscleWeek([timer(at(17))], MONDAY, null)).toMatchObject({ sessions: 0, exercises: [] });
  });

  it("counts every set of a superset, as training leaves it in the history", () => {
    const trained: Routine = {
      id: "push",
      name: "Push",
      createdAt: 1,
      stages: [{ exercises: [{ name: "Press banca" }, { name: "Remo" }] }],
      groups: [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 60 }],
    };
    let training = startTraining(trained, at(16, 17));
    for (let set = 0; set < 6; set += 1) {
      const outcome = completeSet(training, { reps: 10 });
      training = outcome.training;
    }
    const draft = finishTraining(training, at(16));
    expect(muscleWeek([{ id: "r", ...draft! }], MONDAY, null).exercises).toEqual([
      { name: "Press banca", sets: 3 },
      { name: "Remo", sets: 3 },
    ]);
  });

  it("is empty between two trained weeks, and says what the week before had", () => {
    const entries = [routine(at(22), ["Remo", 2]), routine(at(9), ["Press banca", 3])];
    expect(muscleWeek(entries, MONDAY, null)).toEqual({
      start: MONDAY,
      sessions: 0,
      exercises: [],
      partial: false,
      before: [{ name: "Press banca", sets: 3 }],
    });
    expect(muscleWeek(entries, at(21, 0), null).before).toEqual([]);
  });

  it("with one session shows what that session shows", () => {
    const session = routine(at(16), ["Press banca", 4], ["Remo", 3], ["Malabares", 1]);
    const ofWeek = sessionMuscleLoad(muscleWeek([session], MONDAY, null).exercises, guesses);
    const ofSession = sessionMuscleLoad(exercisesOfSession(session), guesses);
    expect(ofWeek).toEqual(ofSession);
    expect(ofWeek.weights.chest).toBe(4);
    expect(toLevels(ofWeek)).toEqual(toLevels(ofSession));
  });

  it("is the sum of its sessions' loads, over many generated histories", () => {
    // A small seeded generator (mulberry32), so a failure can be repeated.
    let seed = 20_261_227;
    const random = (below: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
      return ((value ^ (value >>> 14)) >>> 0) % below;
    };
    const NAMES = [
      "Press banca",
      "PRESS BANCA",
      "press-banca ",
      "Remo",
      "Sentadilla",
      "Peso muerto rumano",
      "Curl de bíceps",
      "curl de biceps",
      "Malabares",
      "Plancha",
      "!!!",
      "",
    ];
    const resolve = muscleResolver([
      { key: "malabares", primary: ["forearms"], secondary: ["calves", "abs"] },
      { key: "remo", primary: ["biceps"], secondary: ["upperBack"] },
    ]);
    let compared = 0;
    for (let history = 0; history < 300; history += 1) {
      const entries: HistoryEntry[] = Array.from({ length: random(12) }, () => {
        const finishedAt = at(1 + random(28), random(24), random(60));
        if (random(4) === 0) return timer(finishedAt);
        return routine(
          finishedAt,
          ...Array.from({ length: 1 + random(6) }, (): [string, number] => [
            NAMES[random(NAMES.length)]!,
            1 + random(20),
          ]),
        );
      }).sort((a, b) => b.finishedAt - a.finishedAt);
      for (const monday of [at(1), at(7), at(14), at(21)].map((day) => weekStart(day))) {
        const sessions = entries.filter(
          (entry): entry is RoutineSession =>
            "routine" in entry && weekStart(entry.finishedAt) === monday,
        );
        const sum = zero();
        for (const session of sessions) {
          const load = sessionMuscleLoad(exercisesOfSession(session), resolve);
          for (const group of MUSCLE_GROUPS) sum[group] += load.weights[group];
        }
        const week = muscleWeek(entries, monday, null);
        expect(sessionMuscleLoad(week.exercises, resolve).weights).toEqual(sum);
        expect(week.sessions).toBe(sessions.length);
        if (sessions.length > 1) compared += 1;
      }
    }
    // Enough weeks had several sessions to add up.
    expect(compared).toBeGreaterThan(300);
  });
});

describe("what a week may lack (D7)", () => {
  /** From Wednesday 9 on, and older sessions were left out. */
  const entries = [routine(at(22), ["Remo", 1]), routine(at(16), ["Remo", 2]), timer(at(9))];
  const since = loadedSince(entries, true);

  it.each([
    ["the week the loaded sessions start in: partial, not compared", at(7, 0), true, null],
    ["the week after it: whole, not compared", MONDAY, false, null],
    ["the one after that: whole and compared", at(21, 0), false, [{ name: "Remo", sets: 2 }]],
  ])("%s", (_, start, partial, before) => {
    expect(muscleWeek(entries, start, since)).toMatchObject({ partial, before });
  });

  it("may lack some of a Monday the loaded sessions start on", () => {
    const monday = loadedSince([routine(at(14, 9), ["Remo", 1])], true);
    expect(muscleWeek([], MONDAY, monday)).toMatchObject({ partial: true, before: null });
    expect(muscleWeek([], at(21, 0), monday)).toMatchObject({ partial: false, before: null });
  });

  it("lacks nothing when every session is loaded, not even before the first one", () => {
    expect(muscleWeek(entries, at(7, 0), loadedSince(entries, false))).toMatchObject({
      partial: false,
      before: [],
    });
  });
});

describe("firstWeek, how far back the weeks go (D6)", () => {
  it.each([
    [
      "the week of the oldest session, whatever its kind or order",
      [at(9), at(1), at(16)],
      at(1, 0),
    ],
    ["this week with only sessions of this week", [at(15)], MONDAY],
    ["this week with only one dated after it, by a clock ahead", [at(29)], MONDAY],
    ["this week without sessions", [], MONDAY],
  ])("%s", (_, days, first) => {
    expect(firstWeek(days.map(timer), at(17))).toBe(weekStart(first));
  });
});

describe("compareMuscles (D3, D4)", () => {
  const load = (some: Partial<Record<MuscleGroupId, number>>) => ({
    weights: { ...zero(), ...some },
  });

  it("lists the muscles worked, most first, with the week before; one worked only then, with 0", () => {
    const { worked, unworked } = compareMuscles(
      load({ biceps: 1.5, chest: 3, glutes: 12 }),
      load({ chest: 10, calves: 4, abs: 0.5 }),
    );
    expect(worked).toEqual([
      { group: "glutes", sets: 12, before: 0 },
      { group: "chest", sets: 3, before: 10 },
      { group: "biceps", sets: 1.5, before: 0 },
      { group: "abs", sets: 0, before: 0.5 },
      { group: "calves", sets: 0, before: 4 },
    ]);
    expect(unworked).toEqual([
      "deltoids",
      "triceps",
      "forearms",
      "obliques",
      "trapezius",
      "upperBack",
      "lowerBack",
      "quadriceps",
      "hamstrings",
      "adductors",
      "tibialis",
    ]);
  });

  it("without a week to compare with, lists only the ones worked", () => {
    const { worked, unworked } = compareMuscles(load({ chest: 3 }), null);
    expect(worked).toEqual([{ group: "chest", sets: 3, before: null }]);
    expect(unworked).toEqual(MUSCLE_GROUPS.filter((group) => group !== "chest"));
  });
});
