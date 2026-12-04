import { isTimestamp } from "../../shared/domain/timestamp";
import { parseConfig, type WorkoutConfig } from "../../workouts/domain/workout";
import { parseRoutineSession, type RoutineSessionDraft } from "./routineSession";

/** One week and 10,000 marks; `firestore/firestore.rules` enforces the same limits. */
export const MAX_ACTIVE_MS = 604_800_000;
export const MAX_MARKS = 10_000;

/** A finished timer session. */
export interface TimerSessionDraft {
  config: WorkoutConfig;
  finishedAt: number;
  activeMs: number;
  marks: number;
}

/** The history holds timer sessions and routine sessions (S6). */
export type HistoryDraft = TimerSessionDraft | RoutineSessionDraft;

export type HistoryEntry = HistoryDraft & { id: string };

export function isRoutineSession<T extends HistoryDraft>(
  entry: T,
): entry is Extract<T, RoutineSessionDraft> {
  return "routine" in entry;
}

interface FinishedSession {
  config: WorkoutConfig;
  activeElapsedMs: number;
  markCount: number;
  now: number;
}

export function createHistoryDraft({
  config,
  activeElapsedMs,
  markCount,
  now,
}: FinishedSession): TimerSessionDraft {
  return {
    config,
    finishedAt: now,
    activeMs: Math.min(MAX_ACTIVE_MS, Math.trunc(activeElapsedMs)),
    marks: Math.min(MAX_MARKS, markCount),
  };
}

export function parseHistoryEntry(id: string, raw: unknown): HistoryEntry | null {
  if (typeof raw !== "object" || raw === null) return null;
  if ("routine" in raw) return parseRoutineSession(id, raw);
  const { config, finishedAt, activeMs, marks } = raw as Record<string, unknown>;
  const parsedConfig = parseConfig(config);
  if (
    !parsedConfig ||
    !isTimestamp(finishedAt) ||
    typeof activeMs !== "number" ||
    typeof marks !== "number"
  ) {
    return null;
  }
  return { id, config: parsedConfig, finishedAt, activeMs, marks };
}
