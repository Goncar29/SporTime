import type { BodySlug } from "./bodyPaths";

/** The muscle groups the map colors (D2). */
export type MuscleGroupId =
  | "chest"
  | "deltoids"
  | "biceps"
  | "triceps"
  | "forearms"
  | "abs"
  | "obliques"
  | "trapezius"
  | "upperBack"
  | "lowerBack"
  | "glutes"
  | "quadriceps"
  | "hamstrings"
  | "adductors"
  | "calves"
  | "tibialis";

/**
 * The group each region of the drawing belongs to (D2); null for the regions that are not a
 * muscle group (head, hair, neck, hands, knees, ankles, feet), which stay neutral (D1).
 */
export const SLUG_GROUP: Readonly<Record<BodySlug, MuscleGroupId | null>> = {
  abs: "abs",
  adductors: "adductors",
  ankles: null,
  biceps: "biceps",
  calves: "calves",
  chest: "chest",
  deltoids: "deltoids",
  feet: null,
  forearm: "forearms",
  gluteal: "glutes",
  hair: null,
  hamstring: "hamstrings",
  hands: null,
  head: null,
  knees: null,
  "lower-back": "lowerBack",
  neck: null,
  obliques: "obliques",
  quadriceps: "quadriceps",
  tibialis: "tibialis",
  trapezius: "trapezius",
  triceps: "triceps",
  "upper-back": "upperBack",
};

/** How many reds the scale has above the neutral body color (D3). */
export const INTENSITY_STEPS = 4;

/** The step of a level: 0 for none (0, absent or invalid), else its quartile, 1 to 4 (D3). */
export type IntensityStep = 0 | 1 | 2 | 3 | 4;

export function intensityStep(level: number | undefined): IntensityStep {
  if (level === undefined || !(level > 0)) return 0;
  return Math.min(INTENSITY_STEPS, Math.ceil(level * INTENSITY_STEPS)) as IntensityStep;
}
