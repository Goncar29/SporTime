// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import type { HistoryEntry } from "./historyEntry";
import { nextWeight, reachesWeight, type NextWeight } from "./nextWeight";
import { lastSets } from "./progress";
import type { LoggedSet } from "./routineSession";
import type { WeightStep } from "./weightStep";

const kg = (weight: number, reps?: number): LoggedSet => ({
  weight,
  weightUnit: "kg",
  ...(reps !== undefined && { reps }),
});
const lb = (weight: number, reps?: number): LoggedSet => ({
  ...kg(weight, reps),
  weightUnit: "lb",
});

const RANGE = { name: "Press banca", repsMin: 8, repsMax: 10 };
const SINGLE = { name: "Press banca", repsMin: 8 };

interface Case {
  exercise?: { name?: string; repsMin?: number; repsMax?: number };
  last: LoggedSet[] | undefined;
  rounds?: number;
  steps?: WeightStep[];
}
const suggest = ({ exercise = RANGE, last, rounds, steps = [] }: Case) =>
  nextWeight(exercise, last, { steps, rounds });
/** The set suggested, as `reps × weight unit`, or null. */
const suggested = (given: Case) => {
  const next = suggest(given);
  return next && `${next.set.reps} × ${next.set.weight} ${next.set.weightUnit}`;
};

describe("when the next weight is suggested (next-weight D1, S1, S2)", () => {
  it.each<[string, Case, string | null]>([
    ["every set at the top", { last: [kg(60, 10), kg(60, 10)] }, "8 × 62.5 kg"],
    ["more reps than the top", { last: [kg(60, 12), kg(60, 10)] }, "8 × 62.5 kg"],
    ["one set under the top", { last: [kg(60, 10), kg(60, 9)] }, null],
    ["only the bottom of the range", { last: [kg(60, 8), kg(60, 8)] }, null],
    ["a single value reached", { exercise: SINGLE, last: [kg(60, 8)] }, "8 × 62.5 kg"],
    ["a single value not reached", { exercise: SINGLE, last: [kg(60, 7)] }, null],
    ["one set is enough outside a group", { last: [kg(60, 10)] }, "8 × 62.5 kg"],
    ["no reps in the routine", { exercise: { name: "Press banca" }, last: [kg(60, 10)] }, null],
    ["reps missing in a set at the heaviest weight", { last: [kg(60, 10), kg(60)] }, null],
    ["reps missing in every set", { last: [kg(60), kg(60)] }, null],
    ["a lighter warm-up under the top", { last: [kg(40, 5), kg(60, 10)] }, "8 × 62.5 kg"],
    ["a lighter warm-up without reps", { last: [kg(40), kg(60, 10)] }, "8 × 62.5 kg"],
    ["a lighter set at the end", { last: [kg(60, 10), kg(40, 6)] }, "8 × 62.5 kg"],
    ["only the lighter sets at the top", { last: [kg(40, 12), kg(60, 7)] }, null],
    [
      "a set without weight beside the heaviest",
      { last: [{ reps: 3 }, kg(60, 10)] },
      "8 × 62.5 kg",
    ],
    ["no weight in any set", { last: [{ reps: 10 }, { reps: 10 }] }, null],
    ["weight 0", { last: [kg(0, 10), kg(0, 10)] }, null],
    ["a set with nothing logged", { last: [{}] }, null],
    ["no sets", { last: [] }, null],
    ["never done", { last: undefined }, null],
    ["an exercise without a name", { exercise: { repsMin: 8 }, last: [kg(60, 10)] }, null],
  ])("%s", (_what, given, expected) => {
    expect(suggested(given)).toBe(expected);
  });

  it.each<[string, LoggedSet[], string | null]>([
    ["130 lb is lighter than 60 kg, so it does not count", [lb(130, 4), kg(60, 10)], "8 × 62.5 kg"],
    ["135 lb is heavier than 60 kg, so it is what counts", [kg(60, 4), lb(135, 10)], "8 × 140 lb"],
    ["135 lb under the top, whatever 60 kg did", [kg(60, 10), lb(135, 9)], null],
    ["132.3 lb is 60 kg: both count", [kg(60, 10), lb(132.3, 9)], null],
    ["the same weight in both: the unit used last", [kg(60, 10), lb(132.3, 10)], "8 × 137.3 lb"],
    ["the same weight in both, kg last", [lb(132.3, 10), kg(60, 10)], "8 × 62.5 kg"],
  ])("kg and lb mixed: %s", (_what, last, expected) => {
    expect(suggested({ last })).toBe(expected);
  });

  it.each<[string, number, LoggedSet[], string | null]>([
    ["as many sets as rounds", 3, [kg(60, 10), kg(60, 10), kg(60, 10)], "8 × 62.5 kg"],
    ["more sets than rounds", 2, [kg(60, 10), kg(60, 10), kg(60, 10)], "8 × 62.5 kg"],
    ["fewer sets than rounds", 3, [kg(60, 10), kg(60, 10)], null],
    ["as many as rounds only with a warm-up", 3, [kg(40, 10), kg(60, 10), kg(60, 10)], null],
  ])("in a group: %s", (_what, rounds, last, expected) => {
    expect(suggested({ last, rounds })).toBe(expected);
  });
});

describe("what last time was, from the history (next-weight D1)", () => {
  const session = (
    id: string,
    exercises: { name?: string; sets: LoggedSet[] }[],
    more: { routine?: string; editedAt?: number } = {},
  ): HistoryEntry => ({
    id,
    routine: "Día A",
    exercises,
    finishedAt: Number(id),
    activeMs: 1,
    ...more,
  });
  const from = (entries: HistoryEntry[]) =>
    suggested({ last: [...(lastSets(entries, RANGE.name) ?? [])] });

  it("counts every row of the same name in that session", () => {
    const rows = (reps: number) => [
      session("2", [
        { name: "press  BANCA", sets: [kg(60, 10)] },
        { name: "Remo", sets: [kg(90, 2)] },
        { name: "Press banca", sets: [kg(60, reps)] },
      ]),
    ];
    expect(from(rows(10))).toBe("8 × 62.5 kg");
    expect(from(rows(9))).toBe(null);
  });

  it("takes only the newest session with it, whatever its routine", () => {
    const good = [{ name: "Press banca", sets: [kg(60, 10)] }];
    const bad = [{ name: "Press banca", sets: [kg(60, 6)] }];
    expect(from([session("2", good, { routine: "Otra" }), session("1", bad)])).toBe("8 × 62.5 kg");
    expect(from([session("2", bad, { routine: "Otra" }), session("1", good)])).toBe(null);
  });

  it("follows a session as it was edited", () => {
    const edited = (reps: number) => [
      session("1", [{ name: "Press banca", sets: [kg(65, reps)] }], { editedAt: 9 }),
    ];
    expect(from(edited(10))).toBe("8 × 67.5 kg");
    expect(from(edited(7))).toBe(null);
  });
});

describe("the weight and reps suggested (next-weight D3, D4, S3, S6)", () => {
  const own = (step: number, unit: "kg" | "lb"): WeightStep[] => [
    { key: "press banca", step, unit },
  ];

  it("says what was reached, the set to do and the step used", () => {
    expect(suggest({ last: [kg(40, 12), kg(60, 12)] })).toEqual<NextWeight>({
      reached: { reps: 10, weight: 60, unit: "kg" },
      set: { reps: 8, weight: 62.5, weightUnit: "kg" },
      step: { step: 2.5, unit: "kg", own: false },
    });
  });

  it.each<[string, Case, string | null]>([
    ["5 lb for a weight in lb", { last: [lb(135, 10)] }, "8 × 140 lb"],
    ["the user's own step", { last: [kg(60, 10)], steps: own(1, "kg") }, "8 × 61 kg"],
    [
      "one in lb for a weight in lb",
      { last: [lb(135, 10)], steps: own(2.5, "lb") },
      "8 × 137.5 lb",
    ],
    [
      "one in the other unit: the default",
      { last: [kg(60, 10)], steps: own(10, "lb") },
      "8 × 62.5 kg",
    ],
    ["one decimal, 0.1 + 0.2", { last: [kg(0.1, 10)], steps: own(0.2, "kg") }, "8 × 0.3 kg"],
    ["one decimal, 64.1 + 1.1", { last: [kg(64.1, 10)], steps: own(1.1, "kg") }, "8 × 65.2 kg"],
    ["exactly 1000", { last: [kg(997.5, 10)] }, "8 × 1000 kg"],
    ["past 1000", { last: [kg(997.6, 10)] }, null],
    ["past 1000 in lb", { last: [lb(1000, 10)] }, null],
  ])("%s", (_what, given, expected) => {
    expect(suggested(given)).toBe(expected);
  });

  it("uses the user's step and says it is theirs", () => {
    expect(suggest({ last: [kg(60, 10)], steps: own(1, "kg") })?.step).toEqual({
      step: 1,
      unit: "kg",
      own: true,
    });
  });
});

describe("whether a weight already reaches the suggestion (next-weight D5)", () => {
  const next = suggest({ last: [kg(60, 10)] })!;

  it.each<[number, "kg" | "lb", boolean]>([
    [62.4, "kg", false],
    [62.5, "kg", true],
    [70, "kg", true],
    [62.5, "lb", false],
    [137.7, "lb", false],
    // 62.5 kg, as written in lb with one decimal.
    [137.8, "lb", true],
    [140, "lb", true],
  ])("%s %s: %s", (weight, unit, reached) => {
    expect(reachesWeight({ weight, unit }, next)).toBe(reached);
  });
});
