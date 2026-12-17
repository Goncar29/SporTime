import { isTimestamp } from "../../shared/domain/timestamp";
import {
  ROUTINE_LIMITS,
  isWeight,
  normalizeExerciseName,
  normalizeRoutineName,
  type WeightUnit,
} from "../../routines/domain/routine";
import { MAX_ACTIVE_MS } from "./historyEntry";

/** `firestore/firestore.rules` (isRoutineSession) enforces the same limits. */
export const SESSION_LIMITS = {
  exercises: 150,
  setsPerExercise: 20,
} as const;

/** One set as done: what was logged of it, possibly nothing. */
export interface LoggedSet {
  reps?: number;
  weight?: number;
  /** Present exactly when `weight` is. */
  weightUnit?: WeightUnit;
}

export interface LoggedExercise {
  name?: string;
  sets: LoggedSet[];
}

/** A routine trained to the end (S1, S4), kept in the history beside timer sessions (S6). */
export interface RoutineSessionDraft {
  routine: string;
  exercises: LoggedExercise[];
  finishedAt: number;
  activeMs: number;
  /**
   * When it was last edited (history-session-edit S7, D3), in this device's milliseconds, never
   * before `finishedAt`; absent for a session never edited.
   */
  editedAt?: number;
}

export interface RoutineSession extends RoutineSessionDraft {
  id: string;
}

/**
 * Stored like a routine's exercises, one string, because rules cannot loop over a list: an
 * exercise per line, its name, a tab, then its sets separated by spaces. A set is its reps,
 * `x` and its weight with unit (`10x60kg`), either part alone (`12`, `x20lb`), or `-` when
 * nothing was logged.
 */
export interface StoredRoutineSession {
  routine: string;
  exercises: string;
  finishedAt: number;
  activeMs: number;
  editedAt?: number;
}

const SET = /^(?:([1-9]\d{0,2})?(?:x(\d{1,4}(?:\.\d)?)(kg|lb))?|-)$/;

function intIn(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** Reads the reps of a set done: one whole number, or nothing; null when invalid. */
export function parseLoggedReps(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  if (!/^\d{1,4}$/.test(trimmed)) return null;
  const reps = Number(trimmed);
  const { min, max } = ROUTINE_LIMITS.reps;
  return reps >= min && reps <= max ? reps : null;
}

/** An edit time the rules accept: a timestamp, not before the session finished. */
export function isEditedAt(value: unknown, finishedAt: number): value is number {
  return isTimestamp(value) && value >= 0 && value >= finishedAt;
}

function sanitizeSet(raw: unknown): LoggedSet | null {
  if (typeof raw !== "object" || raw === null) return null;
  const source = raw as Record<string, unknown>;
  const set: LoggedSet = {};
  const { min, max } = ROUTINE_LIMITS.reps;
  if (intIn(source.reps, min, max)) set.reps = source.reps;
  if (isWeight(source.weight)) {
    set.weight = source.weight;
    set.weightUnit = source.weightUnit === "lb" ? "lb" : "kg";
  }
  return set;
}

function sanitizeExercise(raw: unknown): LoggedExercise | null {
  if (typeof raw !== "object" || raw === null) return null;
  const source = raw as Record<string, unknown>;
  if (!Array.isArray(source.sets)) return null;
  const sets = source.sets
    .flatMap((set) => sanitizeSet(set) ?? [])
    .slice(0, SESSION_LIMITS.setsPerExercise);
  if (sets.length === 0) return null;
  const name = normalizeExerciseName(source.name);
  return name === undefined ? { sets } : { name, sets };
}

function setFromText(text: string): LoggedSet | null {
  const match = SET.exec(text);
  if (!match || text === "") return null;
  const [, reps, weight, unit] = match;
  return (
    sanitizeSet({
      reps: reps === undefined ? undefined : Number(reps),
      weight: weight === undefined ? undefined : Number(weight),
      weightUnit: unit,
    }) ?? null
  );
}

function exerciseFromLine(line: string): LoggedExercise | null {
  const fields = line.split("\t");
  if (fields.length !== 2) return null;
  const [name, setsText] = fields as [string, string];
  const sets: LoggedSet[] = [];
  for (const text of setsText.split(" ")) {
    const set = setFromText(text);
    // A weight past the limit, for one: the whole line is not trusted.
    if (!set || (text.includes("x") && set.weight === undefined)) return null;
    sets.push(set);
  }
  return sanitizeExercise({ name, sets });
}

function setToText({ reps, weight, weightUnit }: LoggedSet): string {
  const repsText = reps === undefined ? "" : String(reps);
  const weightText = weight === undefined ? "" : `x${weight}${weightUnit ?? "kg"}`;
  return repsText + weightText || "-";
}

function sanitizeSession(raw: unknown): RoutineSessionDraft | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { routine, exercises, finishedAt, activeMs, editedAt } = raw as Record<string, unknown>;
  const name = typeof routine === "string" ? normalizeRoutineName(routine) : null;
  if (name === null || !isTimestamp(finishedAt) || !intIn(activeMs, 0, MAX_ACTIVE_MS)) return null;
  const list =
    typeof exercises === "string"
      ? exercises.split("\n").map(exerciseFromLine)
      : Array.isArray(exercises)
        ? exercises.map(sanitizeExercise)
        : [];
  const kept = list.flatMap((exercise) => exercise ?? []).slice(0, SESSION_LIMITS.exercises);
  if (kept.length === 0) return null;
  const session: RoutineSessionDraft = { routine: name, exercises: kept, finishedAt, activeMs };
  // An edit time the rules would refuse is dropped, not the session.
  if (isEditedAt(editedAt, finishedAt)) session.editedAt = editedAt;
  return session;
}

/** Reads a session in the stored form or the app's own; null when nothing in it can be shown. */
export function parseRoutineSession(id: string, raw: unknown): RoutineSession | null {
  const session = sanitizeSession(raw);
  return session && { id, ...session };
}

export function toStoredRoutineSession(draft: RoutineSessionDraft): StoredRoutineSession {
  const exercises = draft.exercises
    .flatMap((exercise) => sanitizeExercise(exercise) ?? [])
    .slice(0, SESSION_LIMITS.exercises)
    .map(({ name, sets }) => `${name ?? ""}\t${sets.map(setToText).join(" ")}`)
    .join("\n");
  const stored: StoredRoutineSession = {
    routine: draft.routine,
    exercises,
    finishedAt: draft.finishedAt,
    activeMs: Math.min(MAX_ACTIVE_MS, Math.max(0, Math.trunc(draft.activeMs))),
  };
  // Only a time the rules accept; a session never edited is stored exactly as before.
  if (isEditedAt(draft.editedAt, draft.finishedAt)) stored.editedAt = draft.editedAt;
  return stored;
}
