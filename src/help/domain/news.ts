import type { HelpTopic } from "./helpTopic";

/**
 * One What's new entry (feature-help D4): a feature added in an update. Its text is the help
 * topic's title and summary (D1), so it is written once; the id names it in what this device has
 * seen (D6), so it never changes once shipped.
 */
export interface NewsEntry {
  readonly id: string;
  readonly topic: HelpTopic;
}

/** Every What's new entry, newest first. A new feature adds its entry at the top. */
export const NEWS: readonly NewsEntry[] = [
  { id: "2026-12-supersets", topic: "supersets" },
  { id: "2026-12-muscle-map", topic: "muscleMap" },
];
