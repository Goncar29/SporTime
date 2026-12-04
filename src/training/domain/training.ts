import {
  SESSION_LIMITS,
  type LoggedSet,
  type RoutineSessionDraft,
} from "../../history/domain/routineSession";
import type { Exercise, Routine } from "../../routines/domain/routine";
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
