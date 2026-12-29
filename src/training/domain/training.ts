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
import { GROUP_LIMITS, groupLetter, stageGroups } from "../../routines/domain/groups";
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
  /**
   * The routine's supersets and circuits (routine-groups S5, D4), by position in `exercises`, in
   * order; left out when there are none, as in a training kept before groups existed.
   */
  groups?: readonly TrainingGroup[];
}

/** A group of exercises done back to back, `first` to `last` of the training, both included. */
export interface TrainingGroup {
  first: number;
  last: number;
  rounds: number;
  /** Taken after each round, instead of each exercise's own rest (S4). */
  restSeconds: number;
  /** Its letter within its stage, as the routine shows it: A, B… */
  letter: string;
}

/**
 * The rest after a set as it is kept on the device while it goes on (gym-mode D5): apart from the
 * training, which it names so it is never resumed in another one.
 */
export interface KeptRest {
  routineId: string;
  trainingStartedAt: number;
  seconds: number;
  startedAt: number;
}

/** Where an exercise stands in its group, for showing it like "Superset A · round 2 of 3", "A1". */
export interface GroupPlace {
  letter: string;
  /** How many exercises the group has: 2 is a superset, more a circuit. */
  size: number;
  /** Letter and place in the group, like A1. */
  tag: string;
  /** The round this exercise is on, from its sets done; the last one once all are done. */
  round: number;
  rounds: number;
  restSeconds: number;
}

/** What logging a set leads to: the training after it and the rest to start (0 for none). */
export interface SetOutcome {
  training: Training;
  restSeconds: number;
}

export function startTraining(routine: Routine, now: number): Training {
  const exercises = routine.stages
    .flatMap((stage) => stage.exercises.map((exercise) => ({ exercise, stage: stage.name })))
    .slice(0, SESSION_LIMITS.exercises)
    .map((item, index) => ({ ...item, position: index + 1 }));
  const groups = trainingGroups(routine, exercises.length);
  return {
    routineId: routine.id,
    routine: routine.name,
    startedAt: now,
    exercises,
    current: 0,
    sets: exercises.map(() => []),
    ...(groups.length > 0 && { groups }),
  };
}

/**
 * The routine's groups moved onto the flattened exercises, in order and lettered as the routine
 * shows them however it lists them (T7), dropping any cut by the limit.
 */
function trainingGroups(routine: Routine, count: number): TrainingGroup[] {
  let offset = 0;
  return routine.stages.flatMap((stage, stageIndex) => {
    const start = offset;
    offset += stage.exercises.length;
    return stageGroups(routine.groups, stageIndex).flatMap((group) =>
      start + group.last >= count
        ? []
        : [
            {
              first: start + group.first,
              last: start + group.last,
              rounds: group.rounds,
              restSeconds: group.restSeconds,
              letter: groupLetter(routine.groups, group),
            },
          ],
    );
  });
}

const groupOf = (training: Training, index: number) =>
  training.groups?.find((group) => group.first <= index && index <= group.last);

/** The group and round of the exercise at `index`, the current one by default; null if ungrouped. */
export function groupPlace(training: Training, index = training.current): GroupPlace | null {
  const group = groupOf(training, index);
  if (!group) return null;
  const done = training.sets[index]?.length ?? 0;
  return {
    letter: group.letter,
    size: group.last - group.first + 1,
    tag: `${group.letter}${index - group.first + 1}`,
    round: Math.min(done + 1, group.rounds),
    rounds: group.rounds,
    restSeconds: group.restSeconds,
  };
}

const withCurrentSets = (
  training: Training,
  change: (sets: readonly LoggedSet[]) => readonly LoggedSet[],
): Training => ({
  ...training,
  sets: training.sets.map((sets, index) => (index === training.current ? change(sets) : sets)),
});

/**
 * "Set done" (S2): adds what was logged to the current exercise, up to the stored limit, and says
 * which rest starts (S3). Outside a group the exercise's own rest starts and nothing moves. In a
 * group (routine-groups S4, S5, D4) the next exercise of the group follows with no rest; after its
 * last exercise the round closes with the group's rest, and the next round starts at its first
 * exercise, or, once every exercise has a set for each round, the exercise after the group does
 * (staying on the last one when the group ends the training). A set past the limit changes nothing.
 */
export function completeSet(training: Training, set: LoggedSet): SetOutcome {
  const index = training.current;
  const done = training.sets[index] ?? [];
  if (done.length >= SESSION_LIMITS.setsPerExercise) return { training, restSeconds: 0 };
  const logged = withCurrentSets(training, (sets) => [...sets, { ...set }]);
  const group = groupOf(training, index);
  if (!group) {
    return { training: logged, restSeconds: training.exercises[index]?.exercise.restSeconds ?? 0 };
  }
  if (index < group.last) {
    return { training: { ...logged, current: index + 1 }, restSeconds: 0 };
  }
  const roundsDone = logged.sets
    .slice(group.first, group.last + 1)
    .every((sets) => sets.length >= group.rounds);
  const next = roundsDone ? Math.min(group.last + 1, logged.exercises.length - 1) : group.first;
  return { training: { ...logged, current: next }, restSeconds: group.restSeconds };
}

/** `completeSet` without the rest: the training after logging the set. */
export function logSet(training: Training, set: LoggedSet): Training {
  return completeSet(training, set).training;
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

const intIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/**
 * The groups of a training kept on the device, each inside `count` exercises and after the one
 * before it; undefined when there are none, null when any cannot be trusted.
 */
function parseGroups(raw: unknown, count: number): TrainingGroup[] | undefined | null {
  if (raw === undefined) return undefined;
  let after = -1;
  const groups = parseAll(raw, (item): TrainingGroup | null => {
    if (!isRecord(item)) return null;
    const { first, last, rounds, restSeconds, letter } = item;
    const { exercises, rounds: roundLimits, restSeconds: restLimits } = GROUP_LIMITS;
    if (!intIn(first, after + 1, count - 1) || !intIn(last, first, count - 1)) return null;
    if (!intIn(last - first + 1, exercises.min, exercises.max)) return null;
    if (!intIn(rounds, roundLimits.min, roundLimits.max)) return null;
    if (!intIn(restSeconds, restLimits.min, restLimits.max)) return null;
    if (typeof letter !== "string" || !/^[A-Z]$/.test(letter)) return null;
    after = last;
    return { first, last, rounds, restSeconds, letter };
  });
  return groups === null ? null : groups.length > 0 ? groups : undefined;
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
  // Optional: a training kept before groups existed has none and is trained ungrouped (D4).
  const groups = parseGroups(raw.groups, exercises.length);
  if (groups === null) return null;
  return {
    routineId,
    routine: name,
    startedAt,
    exercises,
    current,
    sets,
    ...(groups && { groups }),
  };
}

/** Reads a rest kept on the device (gym-mode D5), or null when it does not read back whole. */
export function parseRest(raw: unknown): KeptRest | null {
  if (!isRecord(raw)) return null;
  const { routineId, trainingStartedAt, seconds, startedAt } = raw;
  if (typeof routineId !== "string" || !isTimestamp(trainingStartedAt)) return null;
  if (!intIn(seconds, 1, ROUTINE_LIMITS.restSeconds.max) || !isTimestamp(startedAt)) return null;
  return { routineId, trainingStartedAt, seconds, startedAt };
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
