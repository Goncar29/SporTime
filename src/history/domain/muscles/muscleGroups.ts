/**
 * The muscle groups the body map colors (muscle-map D2), in the order they are listed. The upper
 * back includes the lats, as the drawing has no separate region for them.
 */
export const MUSCLE_GROUPS = [
  "chest",
  "deltoids",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "trapezius",
  "upperBack",
  "lowerBack",
  "glutes",
  "quadriceps",
  "hamstrings",
  "adductors",
  "calves",
  "tibialis",
] as const;

export type MuscleGroupId = (typeof MUSCLE_GROUPS)[number];

/** The groups an exercise works most (primary) and the ones it works less (secondary) (D3). */
export interface ExerciseMuscles {
  primary: MuscleGroupId[];
  secondary: MuscleGroupId[];
}
