import { reachesBefore } from "../calendar";
import { isRoutineSession, type HistoryEntry } from "../historyEntry";
import { weekStart } from "../progress";
import type { RoutineSession } from "../routineSession";
import { MUSCLE_GROUPS, type MuscleGroupId } from "./muscleGroups";
import { exercisesOfSessions, type ExerciseSets, type MuscleLoad } from "./muscleLoad";

/** What the routine sessions finished in a week trained (weekly-muscles D1). */
export interface MuscleWeek {
  /** Its local Monday 00:00, from `weekStart`. */
  start: number;
  /** How many routine sessions it has; timers have no exercises. */
  sessions: number;
  /** Their named exercises, ready for `sessionMuscleLoad`, by the newest name of each. */
  exercises: ExerciseSets[];
  /** It may miss older sessions, which were not loaded (D7). */
  partial: boolean;
  /** The exercises of the week before; null when that one may miss some, so there is no comparing. */
  before: ExerciseSets[] | null;
}

/** The routine sessions finished from `start` up to the next Monday 00:00, in the order given. */
function sessionsOfWeek(entries: readonly HistoryEntry[], start: number): RoutineSession[] {
  const end = weekStart(start, 1);
  return entries.filter(
    (entry): entry is RoutineSession =>
      isRoutineSession(entry) && entry.finishedAt >= start && entry.finishedAt < end,
  );
}

/**
 * The week that starts at `start` (D1, D2, D7). `entries` are newest first, and `since` is where
 * the loaded ones start when older ones were left out (`loadedSince`), or null.
 */
export function muscleWeek(
  entries: readonly HistoryEntry[],
  start: number,
  since: number | null,
): MuscleWeek {
  const sessions = sessionsOfWeek(entries, start);
  const before = weekStart(start, -1);
  return {
    start,
    sessions: sessions.length,
    exercises: exercisesOfSessions(sessions),
    partial: reachesBefore(start, since),
    before: reachesBefore(before, since)
      ? null
      : exercisesOfSessions(sessionsOfWeek(entries, before)),
  };
}

/** The start of the oldest week with a loaded session, of any kind, never after this week (D6). */
export function firstWeek(entries: readonly HistoryEntry[], now: number): number {
  return weekStart(Math.min(now, ...entries.map(({ finishedAt }) => finishedAt)));
}

/** A muscle's sets in a week and in the one before, null when there is no comparing them. */
export interface ComparedMuscle {
  group: MuscleGroupId;
  sets: number;
  before: number | null;
}

export interface MuscleComparison {
  /** The muscles worked in either week, the most worked in the one shown first (D4). */
  worked: ComparedMuscle[];
  /** The rest, in the groups' own order. */
  unworked: MuscleGroupId[];
}

/** Each muscle's sets beside those of the week before, not their difference (D4). */
export function compareMuscles(
  shown: Pick<MuscleLoad, "weights">,
  before: Pick<MuscleLoad, "weights"> | null,
): MuscleComparison {
  const isWorked = (group: MuscleGroupId) =>
    shown.weights[group] > 0 || (before !== null && before.weights[group] > 0);
  return {
    // Equal ones stay in the groups' own order, as in a session: the sort is stable.
    worked: MUSCLE_GROUPS.filter(isWorked)
      .map((group) => ({
        group,
        sets: shown.weights[group],
        before: before && before.weights[group],
      }))
      .sort((a, b) => b.sets - a.sets),
    unworked: MUSCLE_GROUPS.filter((group) => !isWorked(group)),
  };
}
