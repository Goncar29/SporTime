import type { WeightUnit } from "../../routines/domain/routine";
import { isRoutineSession, type HistoryEntry } from "./historyEntry";
import { exerciseKey } from "./progress";
import type { LoggedSet, RoutineSession } from "./routineSession";

const KG_PER_LB = 0.45359237;

/** A weight in the unit of the set it comes from. */
export interface WeightRecord {
  weight: number;
  unit: WeightUnit;
}

/**
 * An exercise's personal records (S2): the heaviest weight, the best estimated 1RM, and the most
 * reps of a set without weight. Each is missing when no set had what it needs.
 */
export interface ExerciseRecords {
  heaviest?: WeightRecord;
  oneRepMax?: WeightRecord;
  mostReps?: number;
}

export type RecordKind = keyof ExerciseRecords;

const RECORD_KINDS: readonly RecordKind[] = ["heaviest", "oneRepMax", "mostReps"];

/**
 * Weights closer than this are the same weight: a weight in lb, written with one decimal, can be
 * off by up to 0.05 lb (about 0.023 kg) from the same weight in kg, as 132.3 lb for 60 kg. Any real
 * step, 0.1 lb (about 0.045 kg) or more, is still larger.
 */
const SAME_WEIGHT_KG = 0.025;

function inKg({ weight, unit }: WeightRecord): number {
  return unit === "kg" ? weight : weight * KG_PER_LB;
}

/** Whether a weight is heavier than another, across kg and lb. */
export const isHeavier = (weight: WeightRecord, than: WeightRecord) =>
  inKg(weight) - inKg(than) > SAME_WEIGHT_KG;

/** Epley's estimate, weight × (1 + reps / 30), to one decimal; a single rep is the weight itself. */
export function estimatedOneRepMax(weight: number, reps: number): number {
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

/** The records one set holds on its own (D2, D3). */
function setRecords({ reps, weight, weightUnit }: LoggedSet): ExerciseRecords {
  if (weight === undefined || weight === 0) return reps === undefined ? {} : { mostReps: reps };
  const unit = weightUnit ?? "kg";
  return {
    heaviest: { weight, unit },
    ...(reps === undefined
      ? {}
      : { oneRepMax: { weight: estimatedOneRepMax(weight, reps), unit } }),
  };
}

function beats(candidate: ExerciseRecords, best: ExerciseRecords, kind: RecordKind): boolean {
  const next = candidate[kind];
  const current = best[kind];
  if (next === undefined || current === undefined) return false;
  if (typeof next === "number" || typeof current === "number") return next > current;
  return isHeavier(next, current);
}

/** The records of a list of sets; a tie keeps the one found first. */
export function recordsOf(sets: readonly LoggedSet[]): ExerciseRecords {
  const best: ExerciseRecords = {};
  for (const set of sets) {
    const candidate = setRecords(set);
    for (const kind of RECORD_KINDS) {
      if (candidate[kind] === undefined) continue;
      if (best[kind] === undefined || beats(candidate, best, kind)) {
        Object.assign(best, { [kind]: candidate[kind] });
      }
    }
  }
  return best;
}

/**
 * Which records a set beats (S4): only strictly, and only a record that already exists, so the
 * first time an exercise is done celebrates nothing (D4).
 */
export function beatenRecords(before: ExerciseRecords, set: LoggedSet): RecordKind[] {
  const candidate = setRecords(set);
  return RECORD_KINDS.filter((kind) => beats(candidate, before, kind));
}

function routineSessions(entries: readonly HistoryEntry[]): RoutineSession[] {
  return entries.filter((entry) => isRoutineSession(entry)) as RoutineSession[];
}

/** Every set of an exercise in the given sessions (D1). */
export function historySets(
  entries: readonly HistoryEntry[],
  name: string | undefined,
): LoggedSet[] {
  if (name === undefined) return [];
  const key = exerciseKey(name);
  return routineSessions(entries).flatMap((session) =>
    session.exercises.flatMap((exercise) =>
      exercise.name !== undefined && exerciseKey(exercise.name) === key ? exercise.sets : [],
    ),
  );
}

/** An exercise's records from the loaded history (S1); none for an unnamed exercise (D1). */
export function exerciseRecords(
  entries: readonly HistoryEntry[],
  name: string | undefined,
): ExerciseRecords {
  return recordsOf(historySets(entries, name));
}

/** Every named exercise with at least one record, once, by its newest name, newest first. */
export function allRecords(
  entries: readonly HistoryEntry[],
): { name: string; records: ExerciseRecords }[] {
  const names = new Map<string, string>();
  for (const session of routineSessions(entries)) {
    for (const { name } of session.exercises) {
      if (name !== undefined && !names.has(exerciseKey(name))) names.set(exerciseKey(name), name);
    }
  }
  return [...names.values()]
    .map((name) => ({ name, records: exerciseRecords(entries, name) }))
    .filter(({ records }) => Object.keys(records).length > 0);
}
