import type { WeightUnit } from "../../routines/domain/routine";
import { isRoutineSession, type HistoryEntry } from "./historyEntry";
import type { LoggedSet, RoutineSession } from "./routineSession";

const KG_PER_LB = 0.45359237;

/** How exercises are told apart: letter case and extra spaces do not count. */
export function exerciseKey(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function routineSessions(entries: readonly HistoryEntry[]): RoutineSession[] {
  return entries.filter((entry) => isRoutineSession(entry)) as RoutineSession[];
}

/**
 * Every set done on an exercise in a session, in the order done: a routine may list an exercise
 * more than once (a warm-up, then the working sets), and each time counts (JD-A-005). Undefined
 * when the session does not have it.
 */
function setsOf(session: RoutineSession, key: string): LoggedSet[] | undefined {
  const matching = session.exercises.filter(
    ({ name }) => name !== undefined && exerciseKey(name) === key,
  );
  return matching.length === 0 ? undefined : matching.flatMap(({ sets }) => sets);
}

/**
 * The sets done on an exercise the last time (S4), from every time it was done in that session;
 * `entries` are newest first.
 */
export function lastSets(
  entries: readonly HistoryEntry[],
  name: string | undefined,
): readonly LoggedSet[] | undefined {
  if (name === undefined) return undefined;
  const key = exerciseKey(name);
  for (const session of routineSessions(entries)) {
    const sets = setsOf(session, key);
    if (sets) return sets;
  }
  return undefined;
}

/** A weight in another unit, not rounded, to add it up. */
export function inUnit(weight: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return weight;
  return to === "kg" ? weight * KG_PER_LB : weight / KG_PER_LB;
}

/** Rounded to the one decimal weights are written with. */
export const toTenth = (value: number) => Math.round(value * 10) / 10;

/** A weight as written in another unit; in its own, as it was logged. */
export function convert(weight: number, from: WeightUnit, to: WeightUnit): number {
  return from === to ? weight : toTenth(inUnit(weight, from, to));
}

export interface WeightProgress {
  unit: WeightUnit;
  /** The heaviest set of each session, across every time it was done there, oldest first. */
  points: { finishedAt: number; weight: number }[];
}

/** How an exercise's weight evolved (S4), only from routine sessions (S6). */
export function weightProgress(entries: readonly HistoryEntry[], name: string): WeightProgress {
  const key = exerciseKey(name);
  const weighted = routineSessions(entries).flatMap((session) => {
    const sets = (setsOf(session, key) ?? []).filter(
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

/**
 * Every exercise done with a weight, once, by its newest name, newest first: each one has at
 * least one point in `weightProgress`, since both read every time it was done in a session.
 */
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

/**
 * The local midnight that starts the Monday-to-Sunday week of `time`, the same weeks as
 * `weeklyStreak`, moved by `weeks` (negative: earlier). Built from local date parts, so a week
 * with a clock change still runs midnight to midnight, 167 or 169 hours long.
 */
export function weekStart(time: number, weeks = 0): number {
  const date = new Date(time);
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - daysSinceMonday + 7 * weeks,
  ).getTime();
}

/**
 * Where the loaded entries may cut the streak short (S15): the start of its first week when that
 * is the week of the oldest entry and older ones were left out (`full`), so the weeks before it
 * are unknown. Otherwise null.
 */
export function streakEdge(
  entries: readonly HistoryEntry[],
  now: number,
  full: boolean,
): number | null {
  const streak = weeklyStreak(entries, now);
  if (!full || streak === 0) return null;
  const oldest = Math.min(...entries.map(({ finishedAt }) => finishedAt));
  const thisWeek = weekStart(now);
  const trainedThisWeek = entries.some(({ finishedAt }) => weekStart(finishedAt) === thisWeek);
  const first = weekStart(now, (trainedThisWeek ? 1 : 0) - streak);
  return first === weekStart(oldest) ? first : null;
}
