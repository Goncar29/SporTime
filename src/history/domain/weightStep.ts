import { WEIGHT_UNITS, parseWeightInput, type WeightUnit } from "../../routines/domain/routine";
import { isExerciseKey, muscleKey } from "./muscles/normalize";

/** How much weight to go up by at once. Never converted to the other unit. */
export interface StepAmount {
  step: number;
  unit: WeightUnit;
}

/**
 * The step the user chose for an exercise (next-weight D4, D7), instead of the default one, in
 * every routine: `key` is the exercise's name as `muscleKey` writes it.
 */
export type WeightStep = { key: string } & StepAmount;

/** The step of an exercise without its own, for a weight in each unit (D4). */
export const DEFAULT_WEIGHT_STEPS: Readonly<Record<WeightUnit, number>> = { kg: 2.5, lb: 5 };

/** Above 0, and at most this; `firestore/firestore.rules` enforces the same. */
export const MAX_WEIGHT_STEP = 100;

/** Whether a step may be this much, in either unit: above 0, at most 100, at most one decimal. */
export const isStepAmount = (value: unknown): value is number =>
  typeof value === "number" &&
  value > 0 &&
  value <= MAX_WEIGHT_STEP &&
  Math.round(value * 10) / 10 === value;

/** Reads a step as typed, like 2.5 or 2,5; null when it may not be this much, or is empty. */
export function parseStepInput(text: string): number | null {
  const step = parseWeightInput(text);
  return isStepAmount(step) ? step : null;
}

const isWeightUnit = (value: unknown): value is WeightUnit =>
  (WEIGHT_UNITS as readonly unknown[]).includes(value);

/** A stored document as the step of its key; one out of bounds, or in no known unit, is none. */
export function parseStoredWeightStep(key: string, data: unknown): WeightStep | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { step, unit } = data as Record<string, unknown>;
  return isStepAmount(step) && isWeightUnit(unit) ? { key, step, unit } : undefined;
}

export const INVALID_WEIGHT_STEP =
  "A weight step needs the exercise's key, an amount above 0 and up to 100 with at most one decimal, and kg or lb";

/** The key of an exercise whose step can be edited; throws for any other, such as an empty one. */
export function editableKey(key: string): string {
  if (!isExerciseKey(key)) throw new Error(INVALID_WEIGHT_STEP);
  return key;
}

/** The step as stored, with its own fields only; throws when it cannot be. Nothing is rounded. */
export function storableWeightStep(step: WeightStep): WeightStep {
  const stored = parseStoredWeightStep(editableKey(step.key), step);
  if (stored === undefined) throw new Error(INVALID_WEIGHT_STEP);
  return stored;
}

/** The step to go up by, and whether the user chose it. */
export interface StepInUse extends StepAmount {
  own: boolean;
}

/** The user's own step for an exercise, by its name, in whatever unit; none for an empty key (D7). */
export function ownWeightStep(name: string, steps: readonly WeightStep[]): WeightStep | undefined {
  const key = muscleKey(name);
  return key === "" ? undefined : steps.find((each) => each.key === key);
}

/**
 * The step of an exercise, by its name, for a weight in `unit`: the user's own when it is in that
 * unit, otherwise the default one (D4), as for a name with an empty key (D7).
 */
export function weightStepFor(
  name: string,
  unit: WeightUnit,
  steps: readonly WeightStep[],
): StepInUse {
  const own = ownWeightStep(name, steps);
  return own?.unit === unit
    ? { step: own.step, unit, own: true }
    : { step: DEFAULT_WEIGHT_STEPS[unit], unit, own: false };
}
