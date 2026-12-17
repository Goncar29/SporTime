import { isTimestamp } from "../../shared/domain/timestamp";
import {
  ROUTINE_LIMITS,
  WEIGHT_UNITS,
  normalizeExerciseName,
  parseWeightInput,
  type WeightUnit,
} from "../../routines/domain/routine";
import { MAX_ACTIVE_MS } from "./historyEntry";
import {
  SESSION_LIMITS,
  parseLoggedReps,
  type LoggedExercise,
  type LoggedSet,
  type RoutineSession,
} from "./routineSession";

/** One set as the user types it (history-session-edit S3). */
export interface SetEdit {
  reps: string;
  weight: string;
  /** Kept even without a weight, so it is not lost while the weight is retyped. */
  unit: WeightUnit;
}

export interface ExerciseEdit {
  /** Blank for an exercise without a name. */
  name: string;
  sets: SetEdit[];
}

/**
 * A past routine session being edited (S3, D2), as text: the date (`YYYY-MM-DD`) and time
 * (`HH:MM`) it finished, local, as date and time inputs hold them; its duration in whole minutes
 * and seconds; and its exercises. The routine's name is not editable.
 */
export interface SessionEdit {
  date: string;
  time: string;
  minutes: string;
  seconds: string;
  exercises: ExerciseEdit[];
}

export interface SetErrors {
  reps?: "invalid";
  weight?: "invalid";
}

export interface ExerciseErrors {
  name?: "tooLong";
  sets?: "none" | "tooMany";
  /** One per set, in order; empty objects for sets without errors. */
  set: SetErrors[];
}

export interface SessionEditErrors {
  date?: "invalid";
  time?: "invalid";
  /** The date and time read, but in the future. */
  when?: "future";
  duration?: "invalid" | "tooLong";
  exercises?: "none" | "tooMany";
  /** One per exercise, in order. */
  exercise: ExerciseErrors[];
}

export type SessionEditResult =
  | { ok: true; session: RoutineSession }
  | { ok: false; errors: SessionEditErrors };

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

function dateText(time: number): string {
  const date = new Date(time);
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function timeText(time: number): string {
  const date = new Date(time);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function setEditOf({ reps, weight, weightUnit }: LoggedSet): SetEdit {
  return {
    reps: reps === undefined ? "" : String(reps),
    weight: weight === undefined ? "" : String(weight),
    unit: weightUnit ?? "kg",
  };
}

/** A stored routine session as editable text. */
export function sessionEditOf(session: RoutineSession): SessionEdit {
  const totalSeconds = Math.floor(session.activeMs / 1000);
  return {
    date: dateText(session.finishedAt),
    time: timeText(session.finishedAt),
    minutes: String(Math.floor(totalSeconds / 60)),
    seconds: String(totalSeconds % 60),
    exercises: session.exercises.map(({ name, sets }) => ({
      name: name ?? "",
      sets: sets.map(setEditOf),
    })),
  };
}

/** A time the rules accept: from 1970 on (`isTimestamp` alone also allows earlier ones). */
const isStorable = (time: number) => isTimestamp(time) && time >= 0;

/** Whether a date and time as typed can be read and, when both can, their local instant. */
function readWhen(date: string, time: string): { date: boolean; time: boolean; at?: number } {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  const hours = clock ? Number(clock[1]) : NaN;
  const minutes = clock ? Number(clock[2]) : NaN;
  const timeOk = clock !== null && hours <= 23 && minutes <= 59;
  let dateOk = false;
  let at: number | undefined;
  if (day) {
    const [year, month, dayOfMonth] = [Number(day[1]), Number(day[2]), Number(day[3])];
    const start = new Date(year, month - 1, dayOfMonth);
    // Refuses days a month lacks (Feb 30), which Date would roll over.
    dateOk =
      start.getFullYear() === year &&
      start.getMonth() === month - 1 &&
      start.getDate() === dayOfMonth &&
      isStorable(start.getTime());
    if (dateOk && timeOk) {
      const instant = new Date(year, month - 1, dayOfMonth, hours, minutes).getTime();
      if (isStorable(instant)) at = instant;
      else dateOk = false;
    }
  }
  return { date: dateOk, time: timeOk, at };
}

function readDuration(minutes: string, seconds: string): number | "invalid" | "tooLong" {
  if (!/^\d{1,5}$/.test(minutes.trim()) || !/^\d{1,2}$/.test(seconds.trim())) return "invalid";
  const wholeSeconds = Number(seconds.trim());
  if (wholeSeconds > 59) return "invalid";
  const ms = (Number(minutes.trim()) * 60 + wholeSeconds) * 1000;
  return ms > MAX_ACTIVE_MS ? "tooLong" : ms;
}

function readSet({ reps: repsText, weight: weightText, unit }: SetEdit): {
  set: LoggedSet;
  errors: SetErrors;
} {
  const errors: SetErrors = {};
  const set: LoggedSet = {};
  const reps = parseLoggedReps(repsText);
  if (reps === null) errors.reps = "invalid";
  else if (reps !== undefined) set.reps = reps;
  const weight = parseWeightInput(weightText);
  if (weight === null || (weight !== undefined && !WEIGHT_UNITS.includes(unit))) {
    errors.weight = "invalid";
  } else if (weight !== undefined) {
    // The unit is kept exactly when a weight is.
    set.weight = weight;
    set.weightUnit = unit;
  }
  return { set, errors };
}

function readExercise({ name: nameText, sets }: ExerciseEdit): {
  exercise: LoggedExercise;
  errors: ExerciseErrors;
  ok: boolean;
} {
  const read = sets.map(readSet);
  const errors: ExerciseErrors = { set: read.map(({ errors: setErrors }) => setErrors) };
  const name = normalizeExerciseName(nameText);
  // Blank is no name; anything visible that normalizing drops is too long.
  if (
    name === undefined &&
    nameText.replace(/\p{Cc}/gu, " ").trim().length > ROUTINE_LIMITS.exerciseNameLength
  ) {
    errors.name = "tooLong";
  }
  if (sets.length === 0) errors.sets = "none";
  else if (sets.length > SESSION_LIMITS.setsPerExercise) errors.sets = "tooMany";
  const exercise: LoggedExercise = { sets: read.map(({ set }) => set) };
  if (name !== undefined) exercise.name = name;
  const ok =
    errors.name === undefined &&
    errors.sets === undefined &&
    errors.set.every((set) => set.reps === undefined && set.weight === undefined);
  return { exercise, errors, ok };
}

/**
 * Checks an edit of `original` and gives back the edited session, marked `editedAt` now (S7, D3),
 * or every field's error (D2). An unchanged date, time or duration keeps the exact stored value.
 */
export function applySessionEdit(
  original: RoutineSession,
  edit: SessionEdit,
  now: number,
): SessionEditResult {
  const before = sessionEditOf(original);
  const errors: SessionEditErrors = { exercise: [] };

  let finishedAt = original.finishedAt;
  if (edit.date !== before.date || edit.time !== before.time) {
    const when = readWhen(edit.date, edit.time);
    if (!when.date) errors.date = "invalid";
    if (!when.time) errors.time = "invalid";
    if (when.at !== undefined) {
      if (when.at > now) errors.when = "future";
      finishedAt = when.at;
    }
  }

  let activeMs = original.activeMs;
  if (edit.minutes !== before.minutes || edit.seconds !== before.seconds) {
    const duration = readDuration(edit.minutes, edit.seconds);
    if (typeof duration === "number") activeMs = duration;
    else errors.duration = duration;
  }

  if (edit.exercises.length === 0) errors.exercises = "none";
  else if (edit.exercises.length > SESSION_LIMITS.exercises) errors.exercises = "tooMany";
  const exercises = edit.exercises.map(readExercise);
  errors.exercise = exercises.map(({ errors: exerciseErrors }) => exerciseErrors);

  const valid =
    errors.date === undefined &&
    errors.time === undefined &&
    errors.when === undefined &&
    errors.duration === undefined &&
    errors.exercises === undefined &&
    exercises.every(({ ok }) => ok);
  if (!valid) return { ok: false, errors };

  return {
    ok: true,
    session: {
      id: original.id,
      routine: original.routine,
      exercises: exercises.map(({ exercise }) => exercise),
      finishedAt,
      activeMs,
      // Never before it finished, even when that was stored by a clock ahead of this one, and
      // always after an earlier edit: the rules refuse an edit that keeps the stored mark.
      editedAt: Math.max(Math.trunc(now), finishedAt, (original.editedAt ?? -1) + 1),
    },
  };
}
