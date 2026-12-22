/** The features the help explains (feature-help D1); another feature joins by adding its id. */
export const HELP_TOPICS = ["supersets", "muscleMap"] as const;

export type HelpTopic = (typeof HELP_TOPICS)[number];
