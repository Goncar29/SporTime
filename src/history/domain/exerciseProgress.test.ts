// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { defaultConfig } from "../../workouts/domain/workout";
import {
  PROGRESS_MEASURES,
  exerciseProgress,
  type ExerciseProgress,
  type ProgressMeasure,
} from "./exerciseProgress";
import type { HistoryEntry } from "./historyEntry";
import { trainedExercises, weightProgress } from "./progress";
import { allRecords } from "./records";
import type { LoggedExercise, LoggedSet } from "./routineSession";

/** A set as it is stored: "10x60kg", "12" (no weight), "x20lb" (no reps) or "-" (nothing). */
const set = (text: string): LoggedSet => {
  const [reps = "", weight = ""] = text.replace("-", "").split("x");
  return {
    ...(reps === "" ? {} : { reps: Number(reps) }),
    ...(weight === ""
      ? {}
      : { weight: Number(weight.slice(0, -2)), weightUnit: weight.slice(-2) as "kg" | "lb" }),
  };
};
const done = (name: string | undefined, ...sets: string[]): LoggedExercise => ({
  ...(name === undefined ? {} : { name }),
  sets: sets.map(set),
});
const session = (finishedAt: number, ...exercises: LoggedExercise[]): HistoryEntry => ({
  id: `r${finishedAt}`,
  routine: "Día A",
  exercises,
  finishedAt,
  activeMs: 1,
});
const timer = (finishedAt: number): HistoryEntry => ({
  id: `t${finishedAt}`,
  config: defaultConfig("tabata"),
  finishedAt,
  activeMs: 1,
  marks: 0,
});

/** The points as [when, value], after the unit. */
const chart = ({ unit, points }: ExerciseProgress) => [
  unit,
  ...points.map(({ finishedAt, value }) => [finishedAt, value]),
];

interface Case {
  what: string;
  /** Newest first, as the history is listed, unless the case is about their order. */
  entries: HistoryEntry[];
  weight: unknown[];
  oneRepMax: unknown[];
  volume: unknown[];
}

const CASES: Case[] = [
  {
    what: "no sessions",
    entries: [],
    weight: ["kg"],
    oneRepMax: ["kg"],
    volume: ["kg"],
  },
  {
    // The example of S3: 3 sets of 10 at 60 kg are 1800 kg.
    what: "one session of 3 sets of 10 at 60 kg",
    entries: [session(1, done("Press", "10x60kg", "10x60kg", "10x60kg"))],
    weight: ["kg", [1, 60]],
    oneRepMax: ["kg", [1, 80]],
    volume: ["kg", [1, 1800]],
  },
  {
    // The best estimate is not the heaviest set's: 60 × 10 gives 80, 70 × 2 gives 74.7.
    what: "a lighter set with a better estimate, and warm-ups that add to the volume",
    entries: [session(1, done("Press", "10x20kg", "10x60kg", "2x70kg"))],
    weight: ["kg", [1, 70]],
    oneRepMax: ["kg", [1, 80]],
    volume: ["kg", [1, 940]],
  },
  {
    what: "several rows of the same exercise in a session, told by name without case or spaces",
    entries: [
      session(
        1,
        done("Press", "10x20kg"),
        done("Remo", "10x90kg"),
        done(" press ", "5x60kg"),
        done(undefined, "10x200kg"),
      ),
    ],
    weight: ["kg", [1, 60]],
    oneRepMax: ["kg", [1, 70]],
    volume: ["kg", [1, 500]],
  },
  {
    // A superset A1/A2 with its rounds as sets, and the exercise again in a circuit after it.
    what: "an exercise in a superset and again in a circuit",
    entries: [
      session(
        1,
        done("Press", "10x40kg", "10x40kg", "10x40kg"),
        done("Remo", "10x50kg", "10x50kg", "10x50kg"),
        done("Fondos", "10", "10"),
        done("Press", "15x30kg", "15x30kg"),
        done("Remo", "15x30kg", "15x30kg"),
      ),
    ],
    weight: ["kg", [1, 40]],
    oneRepMax: ["kg", [1, 53.3]],
    volume: ["kg", [1, 2100]],
  },
  {
    what: "sets without reps, without a weight or with neither",
    entries: [session(1, done("Press", "x100kg", "20", "-", "10x60kg"))],
    weight: ["kg", [1, 100]],
    oneRepMax: ["kg", [1, 80]],
    volume: ["kg", [1, 600]],
  },
  {
    what: "a session without what the 1RM and the volume need between two that have it",
    entries: [
      session(3, done("Press", "10x60kg")),
      session(2, done("Press", "x65kg", "12")),
      session(1, done("Press", "10x50kg")),
    ],
    weight: ["kg", [1, 50], [2, 65], [3, 60]],
    oneRepMax: ["kg", [1, 66.7], [3, 80]],
    volume: ["kg", [1, 500], [3, 600]],
  },
  {
    what: "weights never logged with reps",
    entries: [session(1, done("Press", "x65kg", "12"))],
    weight: ["kg", [1, 65]],
    oneRepMax: ["kg"],
    volume: ["kg"],
  },
  {
    // A weight of 0 has a weight and reps, so it adds 0; the 1RM needs one above 0.
    what: "a weight of 0",
    entries: [
      session(2, done("Press", "10x0kg", "10x60kg")),
      session(1, done("Press", "10x0kg", "12x0kg")),
    ],
    weight: ["kg", [1, 0], [2, 60]],
    oneRepMax: ["kg", [2, 80]],
    volume: ["kg", [1, 0], [2, 600]],
  },
  {
    what: "a single rep, which is its own 1RM",
    entries: [session(1, done("Press", "1x100kg"))],
    weight: ["kg", [1, 100]],
    oneRepMax: ["kg", [1, 100]],
    volume: ["kg", [1, 100]],
  },
  {
    // 33 lb are 14.96855 kg: three of them are 44.9 kg, but 45 rounding each set, 46.8 with the kg
    // set; its unit is the newest session's, whatever the older ones used.
    what: "kg and lb mixed, rounding only the total",
    entries: [
      session(2, done("Press", "1x33lb", "1x33lb", "1x33lb", "1x1.8kg")),
      session(1, done("Press", "10x110lb")),
    ],
    weight: ["kg", [1, 49.9], [2, 15]],
    // 110 lb × 10 are 146.7 lb, as its record says, which is 66.5 kg.
    oneRepMax: ["kg", [1, 66.5], [2, 15]],
    volume: ["kg", [1, 499], [2, 46.7]],
  },
  {
    what: "lb when the newest session's last weight is in lb",
    entries: [
      session(2, done("Press", "10x20kg", "10x100lb")),
      session(1, done("Press", "10x60kg")),
    ],
    weight: ["lb", [1, 132.3], [2, 100]],
    oneRepMax: ["lb", [1, 176.4], [2, 133.3]],
    volume: ["lb", [1, 1322.8], [2, 1440.9]],
  },
  {
    // The newest session has no reps, so no point here, but its unit is still the weight view's.
    what: "the unit of a session that has no point in the view",
    entries: [session(2, done("Press", "x100lb")), session(1, done("Press", "10x60kg"))],
    weight: ["lb", [1, 132.3], [2, 100]],
    oneRepMax: ["lb", [1, 176.4]],
    volume: ["lb", [1, 1322.8]],
  },
  {
    what: "timer sessions and sessions of other exercises, left out",
    entries: [
      timer(4),
      session(3, done("Remo", "10x90kg")),
      session(2, done("Press", "10x60kg")),
      timer(1),
    ],
    weight: ["kg", [2, 60]],
    oneRepMax: ["kg", [2, 80]],
    volume: ["kg", [2, 600]],
  },
  {
    what: "entries out of order, charted oldest first",
    entries: [
      session(2, done("Press", "10x55kg")),
      session(3, done("Press", "10x60kg")),
      session(1, done("Press", "10x50kg")),
    ],
    weight: ["kg", [1, 50], [2, 55], [3, 60]],
    oneRepMax: ["kg", [1, 66.7], [2, 73.3], [3, 80]],
    volume: ["kg", [1, 500], [2, 550], [3, 600]],
  },
  {
    // 0.1 + 0.2 in floating point is 0.30000000000000004.
    what: "decimals, added without a trace of floating point",
    entries: [session(1, done("Press", "1x0.1kg", "1x0.2kg", "3x22.7kg"))],
    weight: ["kg", [1, 22.7]],
    oneRepMax: ["kg", [1, 25]],
    volume: ["kg", [1, 68.4]],
  },
];

describe.each(CASES)("exerciseProgress of $what (progress-over-time D1-D5)", (row) => {
  it.each(PROGRESS_MEASURES)("%s", (measure) => {
    expect(chart(exerciseProgress(row.entries, "Press", measure))).toEqual(row[measure]);
  });
});

describe("exerciseProgress, beside the weight and the records", () => {
  /** A repeatable random number in [0, 1). */
  const randomFrom = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
  /** A history of up to 8 sessions of two exercises, with kg, lb, warm-ups and empty sets. */
  const historyFrom = (seed: number): HistoryEntry[] => {
    const random = randomFrom(seed);
    const upTo = (max: number) => Math.floor(random() * (max + 1));
    const randomSet = () => {
      const reps = random() < 0.15 ? "" : String(1 + upTo(14));
      if (random() < 0.15) return reps || "-";
      const unit = random() < 0.5 ? "kg" : "lb";
      const weight = random() < 0.05 ? 0 : upTo(unit === "kg" ? 1200 : 2600) / 10;
      return `${reps}x${weight}${unit}`;
    };
    const randomSets = () => Array.from({ length: 1 + upTo(4) }, randomSet);
    return Array.from({ length: 1 + upTo(7) }, (_, index) =>
      random() < 0.1
        ? timer(100 - index)
        : session(
            100 - index,
            ...Array.from({ length: 1 + upTo(2) }, () =>
              done(random() < 0.7 ? "Press" : "Remo", ...randomSets()),
            ),
          ),
    );
  };
  const KG_PER_LB = 0.45359237;
  /** A record as the chart writes it in its unit. */
  const written = ({ weight, unit }: { weight: number; unit: string }, to: string) =>
    unit === to
      ? weight
      : Math.round((to === "kg" ? weight * KG_PER_LB : weight / KG_PER_LB) * 10) / 10;
  const top = (progress: ExerciseProgress) =>
    Math.max(...progress.points.map(({ value }) => value));

  it("tops the estimated 1RM at the record the records show, in every history (D2)", () => {
    let compared = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const entries = historyFrom(seed);
      const records = new Map(allRecords(entries).map(({ name, records }) => [name, records]));
      for (const name of trainedExercises(entries)) {
        const progress = exerciseProgress(entries, name, "oneRepMax");
        const record = records.get(name)?.oneRepMax;
        expect(progress.points.length > 0, `history ${seed}`).toBe(record !== undefined);
        if (record === undefined) continue;
        expect(top(progress), `history ${seed}`).toBe(written(record, progress.unit));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(3000);
  });

  it("also when kg and lb round apart: 55 kg is 121.3 lb, the same weight as the 121.2 lb record (D2)", () => {
    const entries = [session(2, done("Press", "1x121.2lb")), session(1, done("Press", "1x55kg"))];
    expect(allRecords(entries)[0]?.records.oneRepMax).toEqual({ weight: 121.2, unit: "lb" });
    expect(chart(exerciseProgress(entries, "Press", "oneRepMax"))).toEqual([
      "lb",
      [1, 121.2],
      [2, 121.2],
    ]);
  });

  it("keeps the weight, its unit and its sessions as `weightProgress` gives them, in every view (D1, D4)", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const entries = historyFrom(seed);
      const { unit, points } = weightProgress(entries, "Press");
      const of = (measure: ProgressMeasure) => exerciseProgress(entries, "Press", measure);
      expect(of("weight")).toEqual({
        unit,
        points: points.map(({ finishedAt, weight }) => ({ finishedAt, value: weight })),
      });
      const sessions = points.map(({ finishedAt }) => finishedAt);
      for (const measure of ["oneRepMax", "volume"] as const) {
        expect(of(measure).unit).toBe(unit);
        const charted = of(measure).points.map(({ finishedAt }) => finishedAt);
        expect(sessions.filter((time) => charted.includes(time))).toEqual(charted);
      }
    }
  });
});
