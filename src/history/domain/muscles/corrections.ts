import { MUSCLE_GROUPS, type ExerciseMuscles, type MuscleGroupId } from "./muscleGroups";
import { muscleKey } from "./normalize";

/**
 * The muscles the user set for an exercise (muscle-map D6, D8), replacing the dictionary's guess
 * in every session: `key` is the exercise's name as `muscleKey` writes it. Never without a muscle,
 * and no group repeats or sits in both lists.
 */
export type MuscleCorrection = { key: string } & ExerciseMuscles;

const isMuscleGroup = (value: unknown): value is MuscleGroupId =>
  (MUSCLE_GROUPS as readonly unknown[]).includes(value);

/** The known groups of a stored list, each once; none when it is not a list. */
const knownGroups = (list: unknown): MuscleGroupId[] =>
  Array.isArray(list) ? [...new Set(list.filter(isMuscleGroup))] : [];

/**
 * A stored document as the correction of its key, leniently: groups this version does not know are
 * dropped, one in both lists counts as primary, and with no muscle left there is no correction.
 */
export function parseStoredMuscleCorrection(
  key: string,
  data: unknown,
): MuscleCorrection | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const stored = data as Record<string, unknown>;
  const primary = knownGroups(stored.primary);
  const secondary = knownGroups(stored.secondary).filter((group) => !primary.includes(group));
  return primary.length + secondary.length === 0 ? undefined : { key, primary, secondary };
}

export const INVALID_MUSCLE_CORRECTION =
  "A muscle correction needs the exercise's key and at least one known muscle, each only once";

/**
 * The correction as stored, with its own fields only. Unlike reading, nothing is mended: throws
 * unless the key is one `muscleKey` gives and every group is known and named once.
 */
export function storableMuscleCorrection(correction: MuscleCorrection): MuscleCorrection {
  const { key } = correction;
  const isKey = typeof key === "string" && key !== "" && muscleKey(key) === key;
  const stored = isKey ? parseStoredMuscleCorrection(key, correction) : undefined;
  if (
    stored === undefined ||
    stored.primary.length !== correction.primary?.length ||
    stored.secondary.length !== correction.secondary?.length
  ) {
    throw new Error(INVALID_MUSCLE_CORRECTION);
  }
  return stored;
}
