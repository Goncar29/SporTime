import type { WeightUnit } from "../../routines/domain/routine";
import { isRoutineSession, type HistoryEntry } from "./historyEntry";
import type { LoggedExercise, LoggedSet, RoutineSession } from "./routineSession";

const KG_PER_LB = 0.45359237;

/** How exercises are told apart: letter case and extra spaces do not count. */
export function exerciseKey(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function routineSessions(entries: readonly HistoryEntry[]): RoutineSession[] {
  return entries.filter((entry) => isRoutineSession(entry)) as RoutineSession[];
}

function findExercise(session: RoutineSession, key: string): LoggedExercise | undefined {
  return session.exercises.find(({ name }) => name !== undefined && exerciseKey(name) === key);
}

/** The sets done on an exercise the last time (S4); `entries` are newest first. */
export function lastSets(
  entries: readonly HistoryEntry[],
  name: string | undefined,
): readonly LoggedSet[] | undefined {
  if (name === undefined) return undefined;
  const key = exerciseKey(name);
  for (const session of routineSessions(entries)) {
    const exercise = findExercise(session, key);
    if (exercise) return exercise.sets;
  }
  return undefined;
}

function convert(weight: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return weight;
  const converted = to === "kg" ? weight * KG_PER_LB : weight / KG_PER_LB;
  return Math.round(converted * 10) / 10;
}

export interface WeightProgress {
  unit: WeightUnit;
  /** The heaviest set of each session, oldest first. */
  points: { finishedAt: number; weight: number }[];
}

/** How an exercise's weight evolved (S4), only from routine sessions (S6). */
export function weightProgress(entries: readonly HistoryEntry[], name: string): WeightProgress {
  const key = exerciseKey(name);
  const weighted = routineSessions(entries).flatMap((session) => {
    const sets = (findExercise(session, key)?.sets ?? []).filter(
      (set): set is Required<LoggedSet> => set.weight !== undefined,
    );
    return sets.length > 0 ? [{ finishedAt: session.finishedAt, sets }] : [];
  });
  const unit = weighted[0]?.sets.at(-1)?.weightUnit ?? "kg";
  const points = weighted
    .map(({ finishedAt, sets }) => ({
      finishedAt,
      weight: Math.max(...sets.map((set) => convert(set.weight, set.weightUnit, unit))),
    }))
    .sort((a, b) => a.finishedAt - b.finishedAt);
  return { unit, points };
}

/** Every exercise done with a weight, once, by its newest name, newest first. */
export function trainedExercises(entries: readonly HistoryEntry[]): string[] {
  const names = new Map<string, string>();
  for (const session of routineSessions(entries)) {
    for (const { name, sets } of session.exercises) {
      if (name === undefined || !sets.some((set) => set.weight !== undefined)) continue;
      const key = exerciseKey(name);
      if (!names.has(key)) names.set(key, name);
    }
  }
  return [...names.values()];
}

const DAY_MS = 86_400_000;

/** The local Monday that starts the week of `time`, as a day number that ignores clock changes. */
function weekOf(time: number): number {
  const date = new Date(time);
  const daysSinceMonday = (date.getDay() + 6) % 7;
  const monday = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday);
  return Math.round(monday / DAY_MS);
}

/**
 * Weeks in a row, Monday to Sunday, with at least one routine or timer session (S5, S6). This
 * week counts once trained, but a week not over yet never breaks the streak.
 */
export function weeklyStreak(entries: readonly HistoryEntry[], now: number): number {
  const weeks = new Set(entries.map(({ finishedAt }) => weekOf(finishedAt)));
  let week = weekOf(now);
  if (!weeks.has(week)) week -= 7;
  let streak = 0;
  while (weeks.has(week)) {
    streak++;
    week -= 7;
  }
  return streak;
}
