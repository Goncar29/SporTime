import {
  SESSION_LIMITS,
  type LoggedSet,
  type RoutineSessionDraft,
} from "../../history/domain/routineSession";
import {
  ROUTINE_LIMITS,
  isWeight,
  normalizeRoutineName,
  sanitizeExercise,
  type Exercise,
  type Routine,
} from "../../routines/domain/routine";
import { isTimestamp } from "../../shared/domain/timestamp";
import type { Timeline } from "../../workouts/domain/timeline";

/** An exercise as trained: where it sits in the routine (S1). */
export interface TrainingExercise {
  exercise: Exercise;
  /** The stage's name, when it has one. */
  stage?: string;
  /** 1-based, across every stage, so an exercise without a name can be shown by it. */
  position: number;
}

/** A routine being trained: its exercises in order and the sets done on each (S2). */
export interface Training {
  /** The routine trained, so a training kept on the device (S13) can say which one it was. */
  routineId: string;
  routine: string;
  startedAt: number;
  exercises: readonly TrainingExercise[];
  current: number;
  sets: readonly (readonly LoggedSet[])[];
}

export function startTraining(routine: Routine, now: number): Training {
  const exercises = routine.stages
    .flatMap((stage) => stage.exercises.map((exercise) => ({ exercise, stage: stage.name })))
    .slice(0, SESSION_LIMITS.exercises)
    .map((item, index) => ({ ...item, position: index + 1 }));
  return {
    routineId: routine.id,
    routine: routine.name,
    startedAt: now,
    exercises,
    current: 0,
    sets: exercises.map(() => []),
  };
}

const withCurrentSets = (
  training: Training,
  change: (sets: readonly LoggedSet[]) => readonly LoggedSet[],
): Training => ({
  ...training,
  sets: training.sets.map((sets, index) => (index === training.current ? change(sets) : sets)),
});

/** "Set done" (S2): adds what was logged to the current exercise, up to the stored limit. */
export function logSet(training: Training, set: LoggedSet): Training {
  return withCurrentSets(training, (sets) =>
    sets.length < SESSION_LIMITS.setsPerExercise ? [...sets, { ...set }] : sets,
  );
}

export function removeLastSet(training: Training): Training {
  return withCurrentSets(training, (sets) => sets.slice(0, -1));
}

export function moveTo(training: Training, index: number): Training {
  const last = Math.max(0, training.exercises.length - 1);
  return { ...training, current: Math.min(last, Math.max(0, Math.trunc(index))) };
}

/** The session to keep in the history (S4), or null when no set was done. */
export function finishTraining(training: Training, now: number): RoutineSessionDraft | null {
  const exercises = training.exercises.flatMap(({ exercise }, index) => {
    const sets = training.sets[index] ?? [];
    if (sets.length === 0) return [];
    return [
      exercise.name === undefined ? { sets: [...sets] } : { name: exercise.name, sets: [...sets] },
    ];
  });
  if (exercises.length === 0) return null;
  return {
    routine: training.routine,
    exercises,
    finishedAt: now,
    activeMs: Math.max(0, now - training.startedAt),
  };
}

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw);

function parseSet(raw: unknown): LoggedSet | null {
  if (!isRecord(raw)) return null;
  const { reps, weight, weightUnit } = raw;
  const set: LoggedSet = {};
  if (reps !== undefined) {
    const { min, max } = ROUTINE_LIMITS.reps;
    if (typeof reps !== "number" || !Number.isInteger(reps) || reps < min || reps > max) {
      return null;
    }
    set.reps = reps;
  }
  if (weight !== undefined || weightUnit !== undefined) {
    if (!isWeight(weight) || (weightUnit !== "kg" && weightUnit !== "lb")) return null;
    set.weight = weight;
    set.weightUnit = weightUnit;
  }
  return set;
}

function parseExercise(raw: unknown): TrainingExercise | null {
  if (!isRecord(raw)) return null;
  const exercise = sanitizeExercise(raw.exercise);
  const { stage, position } = raw;
  if (exercise === null) return null;
  if (stage !== undefined && typeof stage !== "string") return null;
  if (typeof position !== "number" || !Number.isInteger(position) || position < 1) return null;
  return stage === undefined ? { exercise, position } : { exercise, stage, position };
}

/** Every item of `raw` read by `parse`, or null when it is not a list or any item fails. */
function parseAll<T>(raw: unknown, parse: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(raw)) return null;
  const items: T[] = [];
  for (const item of raw) {
    const parsed = parse(item);
    if (parsed === null) return null;
    items.push(parsed);
  }
  return items;
}

/**
 * Reads a training kept on the device (T11, S13). Anything that does not read back whole is
 * dropped (null) rather than resumed half right.
 */
export function parseTraining(raw: unknown): Training | null {
  if (!isRecord(raw)) return null;
  const { routineId, routine, startedAt, current } = raw;
  if (typeof routineId !== "string" || typeof routine !== "string") return null;
  const name = normalizeRoutineName(routine);
  if (name === null || !isTimestamp(startedAt)) return null;
  const exercises = parseAll(raw.exercises, parseExercise);
  if (exercises === null || exercises.length === 0 || exercises.length > SESSION_LIMITS.exercises) {
    return null;
  }
  const sets = parseAll(raw.sets, (list) => {
    const parsed = parseAll(list, parseSet);
    return parsed !== null && parsed.length <= SESSION_LIMITS.setsPerExercise ? parsed : null;
  });
  if (sets === null || sets.length !== exercises.length) return null;
  if (typeof current !== "number" || !Number.isInteger(current)) return null;
  if (current < 0 || current >= exercises.length) return null;
  return { routineId, routine: name, startedAt, exercises, current, sets };
}

/** The rest after a set (S3): one countdown, run by the same timer, sounds and vibration. */
export function restTimeline(seconds: number): Timeline {
  const durationMs = Math.max(0, Math.trunc(seconds)) * 1_000;
  return {
    phases: [
      {
        kind: "rest",
        startMs: 0,
        durationMs,
        display: "countdown",
        round: 1,
        totalRounds: 1,
        set: 1,
        totalSets: 1,
      },
    ],
    totalMs: durationMs,
  };
}
