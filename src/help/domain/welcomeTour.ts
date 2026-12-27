import type { HelpTopic } from "./helpTopic";
import { startOfNewsDay } from "./news";

/** The day the tour shipped, "YYYY-MM-DD" (welcome-tour D3): only accounts from then on see it. */
export const TOUR_SHIPPED = "2026-12-27";

/** How many days ago, at most, an account was created for it to be new (D3). */
export const NEW_ACCOUNT_DAYS = 30;

/** Names the tour among the dismissed ids this device keeps (D4); never changes once shipped. */
export const TOUR_ID = "welcome-tour";

/**
 * One step (D1). Its texts are its help topics': the title of the first one and the summary of each
 * (D2). The welcome has none, and words of its own.
 */
export interface TourStep {
  readonly id: "welcome" | "timers" | "routines" | "history";
  readonly topics: readonly HelpTopic[];
}

export const TOUR_STEPS: readonly TourStep[] = [
  { id: "welcome", topics: [] },
  { id: "timers", topics: ["timers"] },
  { id: "routines", topics: ["routines"] },
  { id: "history", topics: ["history", "progress"] },
];

/**
 * Whether an account is new (D3): created on or after the day the tour shipped, and at most 30
 * days ago, both counted in local days. False while the creation time is unknown. That time is the
 * server's, so a clock behind it still has a new account.
 */
export function isNewAccount(accountCreatedAt: number | null, now: number): boolean {
  if (accountCreatedAt === null || !Number.isFinite(accountCreatedAt)) return false;
  if (accountCreatedAt < startOfNewsDay(TOUR_SHIPPED)) return false;
  const created = new Date(accountCreatedAt);
  const noLongerNew = new Date(
    created.getFullYear(),
    created.getMonth(),
    created.getDate() + NEW_ACCOUNT_DAYS + 1,
  );
  return now < noLongerNew.getTime();
}
