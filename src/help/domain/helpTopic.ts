/**
 * The features the help explains (feature-help D1, S4); another feature joins by adding its id.
 * Each has a "?" on its main screen, except the language, which only the guide lists.
 */
export const HELP_TOPICS = [
  "timers",
  "sound",
  "savedWorkouts",
  "routines",
  "supersets",
  "training",
  "history",
  "progress",
  "muscleMap",
  "myExercises",
  "plates",
  "body",
  "contacts",
  "data",
  "language",
] as const;

export type HelpTopic = (typeof HELP_TOPICS)[number];

/** The topics with a one-time tip in context (D3). */
export type TipTopic = Extract<HelpTopic, "supersets" | "muscleMap">;
