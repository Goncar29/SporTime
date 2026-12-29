/**
 * The features the help explains (feature-help D1, S4); another feature joins by adding its id.
 * Each has a "?" on its main screen, except the language, feedback, the next weight and the gym mode, which
 * only the guide and What's new list: training has its own, and its notice has no room for another;
 * and none is offered while a timer runs, which is where the gym mode is.
 */
export const HELP_TOPICS = [
  "timers",
  "sound",
  "gymMode",
  "savedWorkouts",
  "routines",
  "supersets",
  "training",
  "nextWeight",
  "history",
  "progress",
  "muscleMap",
  "myExercises",
  "plates",
  "body",
  "contacts",
  "data",
  "feedback",
  "language",
] as const;

export type HelpTopic = (typeof HELP_TOPICS)[number];

/** The topics with a one-time tip in context (D3). */
export type TipTopic = Extract<HelpTopic, "supersets" | "muscleMap">;
