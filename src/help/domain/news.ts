import type { HelpTopic } from "./helpTopic";

/**
 * One What's new entry (feature-help D4, D7): a feature added in an update. Its text is the help
 * topic's title and summary (D1), so it is written once; the id names it in what this device has
 * seen (D6), so it never changes once shipped; the date is the day it shipped, "YYYY-MM-DD".
 */
export interface NewsEntry {
  readonly id: string;
  readonly topic: HelpTopic;
  readonly date: string;
}

/** Every What's new entry, newest first. A new feature adds its entry at the top. */
export const NEWS: readonly NewsEntry[] = [
  { id: "2026-12-feedback", topic: "feedback", date: "2026-12-29" },
  { id: "2026-12-gym-mode", topic: "gymMode", date: "2026-12-28" },
  { id: "2026-12-weekly-muscles", topic: "progress", date: "2026-12-27" },
  { id: "2026-12-progress-measures", topic: "progress", date: "2026-12-26" },
  { id: "2026-12-next-weight", topic: "nextWeight", date: "2026-12-26" },
  { id: "2026-12-my-exercises", topic: "myExercises", date: "2026-12-25" },
  { id: "2026-12-supersets", topic: "supersets", date: "2026-12-22" },
  { id: "2026-12-muscle-map", topic: "muscleMap", date: "2026-12-22" },
];

/** When an entry's day starts, at local midnight, in milliseconds. */
export function startOfNewsDay(date: string): number {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(year, month - 1, day).getTime();
}

/**
 * The entries an account is shown (D7), in their order: those this device has not `seen`, for an
 * account created before the day each one shipped. An account created on that day or later found
 * the feature already there, so it never gets that entry. With the creation time unknown, none.
 */
export function newsForAccount(
  entries: readonly NewsEntry[],
  seen: readonly string[],
  accountCreatedAt: number | null,
): NewsEntry[] {
  if (accountCreatedAt === null || !Number.isFinite(accountCreatedAt)) return [];
  return entries.filter(
    ({ id, date }) => !seen.includes(id) && accountCreatedAt < startOfNewsDay(date),
  );
}

/**
 * The entries to list, of `entries`, in their order: one of each topic, its newest (weekly-muscles
 * D9). Several would show the same text, their topic's, which tells what the newest one added.
 */
export function listedNews(entries: readonly NewsEntry[]): NewsEntry[] {
  return entries.filter(
    ({ topic }, index) => entries.findIndex((entry) => entry.topic === topic) === index,
  );
}
