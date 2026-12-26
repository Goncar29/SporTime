import { isWeight, type Exercise } from "../../routines/domain/routine";
import { isHeavier, type WeightRecord } from "./records";
import type { LoggedSet } from "./routineSession";
import { weightStepFor, type StepInUse, type WeightStep } from "./weightStep";

/** More weight to try on an exercise, and why. */
export interface NextWeight {
  /** What every set at the heaviest weight got to last time: that weight, and the top reps. */
  reached: WeightRecord & { reps: number };
  /** The set to do now: that weight plus the step, for the bottom of the range (S6). */
  set: Required<LoggedSet>;
  /** The step used, and whether the user chose it. */
  step: StepInUse;
}

/**
 * The next weight for an exercise as the routine has it now (next-weight D1-D4), from the sets done
 * last time (`lastSets`); null when there is none to suggest. Only the sets at the heaviest weight
 * count, so lighter warm-ups never matter, and every one of them must have got to the top of the
 * range. In a group they must also be as many as its `rounds`: fewer means it was cut short.
 */
export function nextWeight(
  { name, repsMin, repsMax }: Pick<Exercise, "name" | "repsMin" | "repsMax">,
  last: readonly LoggedSet[] | undefined,
  { steps, rounds = 1 }: { steps: readonly WeightStep[]; rounds?: number },
): NextWeight | null {
  if (name === undefined || repsMin === undefined) return null;
  const top = repsMax ?? repsMin;
  const weighted = (last ?? []).flatMap(({ reps, weight, weightUnit }) =>
    weight === undefined || weight === 0 ? [] : [{ reps, weight, unit: weightUnit ?? "kg" }],
  );
  const heaviest = weighted.filter((set) => !weighted.some((other) => isHeavier(other, set)));
  // The same weight may be there in kg and in lb: the unit used last is the one suggested.
  const reached = heaviest.at(-1);
  if (reached === undefined || heaviest.length < rounds) return null;
  if (!heaviest.every(({ reps }) => reps !== undefined && reps >= top)) return null;
  const { unit } = reached;
  const step = weightStepFor(name, unit, steps);
  // Both have one decimal at most, which adding them can lose, as in 0.1 + 0.2.
  const weight = Math.round((reached.weight + step.step) * 10) / 10;
  if (!isWeight(weight)) return null;
  return {
    reached: { reps: top, weight: reached.weight, unit },
    set: { reps: repsMin, weight, weightUnit: unit },
    step,
  };
}

/** Whether a weight is already the one suggested or more, in either unit (D5). */
export const reachesWeight = (weight: WeightRecord, { set }: NextWeight) =>
  !isHeavier({ weight: set.weight, unit: set.weightUnit }, weight);
