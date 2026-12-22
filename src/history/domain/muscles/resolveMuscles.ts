import type { MuscleCorrection } from "./corrections";
import { guessMuscles } from "./dictionary";
import type { ExerciseMuscles } from "./muscleGroups";
import { muscleKey } from "./normalize";

/** The muscles an exercise works, and whether the user set them or the app guessed them. */
export interface ResolvedMuscles extends ExerciseMuscles {
  corrected: boolean;
}

/**
 * Tells an exercise's muscles from its name (muscle-map D9): the user's correction for that name,
 * whole, if there is one; else the dictionary's guess; undefined when neither knows it.
 */
export function muscleResolver(
  corrections: readonly MuscleCorrection[],
): (name: string) => ResolvedMuscles | undefined {
  const byKey = new Map(corrections.map((correction) => [correction.key, correction]));
  return (name) => {
    const correction = byKey.get(muscleKey(name));
    if (correction !== undefined) {
      const { primary, secondary } = correction;
      return { primary, secondary, corrected: true };
    }
    const guess = guessMuscles(name);
    return guess && { ...guess, corrected: false };
  };
}
