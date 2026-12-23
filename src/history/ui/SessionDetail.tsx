import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { ROUTINE_LIMITS, WEIGHT_UNITS, type WeightUnit } from "../../routines/domain/routine";
import routineStyles from "../../routines/ui/RoutineView.module.css";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import fieldStyles from "../../shared/ui/Field.module.css";
import type { StoreFailureKind } from "../../shared/domain/storeFailure";
import { storeFailureMessage } from "../../shared/ui/storeFailure";
import { formatClock } from "../../timer/domain/format";
import { MARK_KINDS, modeDefinition, type WorkoutConfig } from "../../workouts/domain/workout";
import { MAX_ACTIVE_MS, isRoutineSession, type HistoryEntry } from "../domain/historyEntry";
import { SESSION_LIMITS, type LoggedExercise, type RoutineSession } from "../domain/routineSession";
import {
  applySessionEdit,
  sessionEditOf,
  type ExerciseEdit,
  type SessionEdit,
  type SessionEditErrors,
  type SetEdit,
} from "../domain/sessionEdit";
import { SessionMuscles } from "./muscleMap/SessionMuscles";
import type { ExerciseCorrections } from "./muscleMap/useExerciseCorrections";
import styles from "./SessionDetail.module.css";

const EMPTY = "—";

/**
 * The edit inputs' lengths, from the limits the domain checks (D2): enough for every valid value
 * and for one just past a limit, which is then said to be wrong rather than silently cut off.
 */
const MAX_LENGTH = {
  /** The most minutes a session lasts, MAX_ACTIVE_MS (a week, 10080). */
  minutes: String(Math.floor(MAX_ACTIVE_MS / 60_000)).length,
  /** 0 to 59. */
  seconds: 2,
  /** One digit past ROUTINE_LIMITS.reps.max (999), as the reps parser reads up to four. */
  reps: String(ROUTINE_LIMITS.reps.max).length + 1,
  /** ROUTINE_LIMITS.weight.max (1000) with a decimal separator and one decimal, like 1000.0. */
  weight: String(ROUTINE_LIMITS.weight.max).length + 2,
} as const;

interface SessionDetailProps {
  /** The session opened, as the live list has it now; null once it is no longer there. */
  entry: HistoryEntry | null;
  /** The muscles the user set for their exercises (muscle-map D9); without it, none can be set. */
  corrections?: ExerciseCorrections | undefined;
  /** The current time: the latest day and time an edit may finish at, and when it was edited. */
  now: () => number;
  /**
   * Saves an edit, not awaited. If the server refuses it, `onRefused` is called with why and
   * returns whether this detail is still open to say it; History says it otherwise.
   */
  onSave: (
    session: RoutineSession,
    before: RoutineSession,
    onRefused: (kind: StoreFailureKind) => boolean,
  ) => void;
  onBack: () => void;
}

interface Editing {
  /** The session as it was when editing started, which the edit is checked against. */
  original: RoutineSession;
  edit: SessionEdit;
}

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

/** The local day of `time` as a date input holds it. */
function dayText(time: number): string {
  const date = new Date(time);
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * A finished session on its own screen (history-session-edit T3, T4; S2-S7, D1, D2), opened from
 * History's Sessions or Calendar: its name, when, how long, whether it was edited, and a routine's
 * exercises one row each like a routine's table, or a timer's settings, read-only. A routine
 * session can be edited; the save is confirmed first and not awaited (the log shows it at once
 * and the server never answers offline): if it then fails while the screen is still open, why
 * is said and the form comes back with what was typed; once it was left, History says it.
 */
export function SessionDetail({ entry, corrections, now, onSave, onBack }: SessionDetailProps) {
  const { t, language } = useI18n();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<SessionEditErrors | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  /** Whether the screen is still shown, so a late refusal is said here or left to History. */
  const shownNow = useRef(false);
  useEffect(() => {
    shownNow.current = true;
    return () => {
      shownNow.current = false;
    };
  }, []);
  /** The session last seen, to name the screen once it is gone. */
  const [last, setLast] = useState<HistoryEntry | null>(entry);
  if (entry !== null && entry !== last) setLast(entry);
  const shown = entry ?? last;

  // The screen's heading when it opens and when an edit ends; the first field when one starts.
  const isEditing = editing !== null;
  useEffect(() => {
    const target = isEditing ? dateRef.current : headingRef.current;
    target?.focus();
  }, [isEditing]);

  const dates = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

  const startEditing = (session: RoutineSession) => {
    setEditing({ original: session, edit: sessionEditOf(session) });
    setErrors(null);
    setStatus(null);
    setFailure(null);
  };

  const cancel = () => {
    setEditing(null);
    setErrors(null);
    setConfirming(false);
  };

  /** Checks the edit; only a valid one asks to be saved (S6). */
  const check = () => {
    if (!editing) return;
    const result = applySessionEdit(editing.original, editing.edit, now());
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors(null);
    setConfirming(true);
  };

  const save = () => {
    setConfirming(false);
    if (!editing) return;
    const result = applySessionEdit(editing.original, editing.edit, now());
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    const typed = editing;
    const said = t.sessionUpdated;
    setEditing(null);
    setFailure(null);
    setStatus(said);
    // Only the latest save of the session is reported (a newer one supersedes it).
    onSave(result.session, typed.original, (kind) => {
      if (!shownNow.current) return false;
      // Not saved after all: withdraw what this save said and give back what was typed, unless
      // another edit was started since.
      setFailure(storeFailureMessage(t, kind, t.sessionUpdateFailed));
      setStatus((previous) => (previous === said ? null : previous));
      setEditing((previous) => previous ?? typed);
      return true;
    });
  };

  const title =
    shown === null
      ? null
      : isRoutineSession(shown)
        ? shown.routine
        : t.modes[shown.config.mode].label;

  return (
    <main className={routineStyles.page}>
      <header className={routineStyles.header}>
        <h1 ref={headingRef} tabIndex={-1} className={routineStyles.title}>
          {shown !== null && isRoutineSession(shown) ? <bdi>{title}</bdi> : title}
        </h1>
        {!editing && (
          <button type="button" className={routineStyles.back} onClick={onBack}>
            {t.back}
          </button>
        )}
      </header>

      {failure !== null && (
        <p className={routineStyles.error} role="alert">
          {failure}
        </p>
      )}
      {status !== null && (
        <p className={styles.status} role="status">
          {status}
        </p>
      )}

      {entry === null && !editing && <p className={routineStyles.empty}>{t.sessionGone}</p>}

      {entry !== null && !editing && (
        <>
          <dl className={styles.meta}>
            <div className={styles.metaItem}>
              <dt className={styles.metaLabel}>{t.sessionWhen}</dt>
              <dd className={styles.metaValue}>{dates.format(entry.finishedAt)}</dd>
            </div>
            <div className={styles.metaItem}>
              <dt className={styles.metaLabel}>{t.sessionDuration}</dt>
              <dd className={`${styles.metaValue} ${styles.clock}`}>
                {formatClock(entry.activeMs)}
              </dd>
            </div>
          </dl>
          {isRoutineSession(entry) && entry.editedAt !== undefined && (
            <p className={styles.edited}>{t.sessionEdited}</p>
          )}
          {isRoutineSession(entry) ? (
            <>
              <div className={routineStyles.actions}>
                <button
                  type="button"
                  className={routineStyles.action}
                  onClick={() => {
                    startEditing(entry);
                  }}
                >
                  {t.edit}
                </button>
              </div>
              <ExercisesTable exercises={entry.exercises} />
              {/* Its own selection for each session (muscle-map T3). */}
              <SessionMuscles key={entry.id} session={entry} corrections={corrections} />
            </>
          ) : (
            <TimerSettings config={entry.config} marks={entry.marks} />
          )}
        </>
      )}

      {editing && (
        <EditForm
          edit={editing.edit}
          errors={errors}
          today={dayText(now())}
          dateRef={dateRef}
          onChange={(edit, structural) => {
            setEditing({ ...editing, edit });
            // Errors are by position: once sets or exercises move, they no longer point right.
            if (structural) setErrors(null);
          }}
          onSubmit={check}
          onCancel={cancel}
        />
      )}

      {confirming && (
        <ConfirmDialog
          title={t.confirmSaveSession}
          message={t.confirmSaveSessionMessage}
          confirmLabel={t.saveChanges}
          tone="primary"
          onConfirm={save}
          onCancel={() => {
            setConfirming(false);
          }}
        />
      )}
    </main>
  );
}

/** A routine session's exercises, one row each, every set's reps and weight in its column (S5). */
function ExercisesTable({ exercises }: { exercises: readonly LoggedExercise[] }) {
  const { t, language } = useI18n();
  const headingId = useId();
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1, useGrouping: false });
  const columns = [
    {
      id: "reps",
      label: t.reps,
      short: t.repsShort,
      has: exercises.some(({ sets }) => sets.some(({ reps }) => reps !== undefined)),
      value: ({ reps }: LoggedExercise["sets"][number]) =>
        reps === undefined ? EMPTY : String(reps),
    },
    {
      id: "weight",
      label: t.weight,
      short: t.weight,
      has: exercises.some(({ sets }) => sets.some(({ weight }) => weight !== undefined)),
      value: ({ weight, weightUnit }: LoggedExercise["sets"][number]) =>
        weight === undefined ? EMPTY : `${number.format(weight)} ${weightUnit ?? "kg"}`,
    },
  ].filter(({ has }) => has);

  return (
    <section className={routineStyles.stage}>
      <h2 id={headingId} className={routineStyles.stageTitle}>
        {t.sessionExercises}
      </h2>
      {/* On the narrowest phones the table scrolls on its own, never the page. */}
      <div className={routineStyles.tableScroll}>
        <table className={routineStyles.table} aria-labelledby={headingId}>
          <thead>
            <tr>
              <th scope="col">{t.exerciseColumn}</th>
              {columns.map((column) => (
                <th key={column.id} scope="col" className={routineStyles.narrow}>
                  {column.short === column.label ? (
                    column.label
                  ) : (
                    <>
                      <span className={routineStyles.fullLabel}>{column.label}</span>
                      <span className={routineStyles.shortLabel} aria-hidden="true">
                        {column.short}
                      </span>
                    </>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {exercises.map((exercise, index) => (
              <tr key={index}>
                <td className={routineStyles.name}>
                  {exercise.name === undefined ? EMPTY : <bdi>{exercise.name}</bdi>}
                </td>
                {columns.map((column) => (
                  <td key={column.id} className={routineStyles.narrow}>
                    <ol className={styles.sets}>
                      {exercise.sets.map((set, position) => (
                        <li key={position}>{column.value(set)}</li>
                      ))}
                    </ol>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** A timer session's settings as it was run, read-only (D1). */
function TimerSettings({ config, marks }: { config: WorkoutConfig; marks: number }) {
  const { t } = useI18n();
  const headingId = useId();
  const markKind = MARK_KINDS[config.mode];
  const names = (config.roundNames ?? []).flatMap((name, index) =>
    name === "" ? [] : [{ name, round: index + 1 }],
  );
  return (
    <section className={routineStyles.stage} aria-labelledby={headingId}>
      <h2 id={headingId} className={routineStyles.stageTitle}>
        {t.timerSettings}
      </h2>
      <dl className={styles.settings}>
        {modeDefinition(config.mode).fields.map((field) => {
          const value = config[field.key];
          return (
            <div key={field.id} className={styles.setting}>
              <dt className={styles.metaLabel}>{t.fields[field.id]}</dt>
              <dd className={styles.metaValue}>
                {field.kind === "duration" ? formatClock(value * 1000) : String(value)}
              </dd>
            </div>
          );
        })}
      </dl>
      {names.length > 0 && (
        <>
          <h3 className={styles.subheading}>{t.roundNames}</h3>
          <ol className={styles.roundNames}>
            {names.map(({ name, round }) => (
              <li key={round} value={round}>
                <bdi>{name}</bdi>
              </li>
            ))}
          </ol>
        </>
      )}
      {markKind && <p className={styles.marks}>{t[markKind].count(marks)}</p>}
    </section>
  );
}

interface EditFormProps {
  edit: SessionEdit;
  errors: SessionEditErrors | null;
  /** The latest day the date input offers. */
  today: string;
  dateRef: RefObject<HTMLInputElement | null>;
  /** `structural` when sets or exercises were added or removed. */
  onChange: (edit: SessionEdit, structural: boolean) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

const blankSet = (unit: WeightUnit = "kg"): SetEdit => ({ reps: "", weight: "", unit });

/** The edit of a routine session (T4, S3, D2): when, how long, and every exercise and set. */
function EditForm({ edit, errors, today, dateRef, onChange, onSubmit, onCancel }: EditFormProps) {
  const { t } = useI18n();
  const id = useId();
  const error = (key: string, shown: boolean) => (shown ? `${id}-${key}` : undefined);

  const change = (next: Partial<SessionEdit>) => {
    onChange({ ...edit, ...next }, false);
  };
  const changeExercise = (index: number, next: ExerciseEdit, structural = false) => {
    onChange(
      {
        ...edit,
        exercises: edit.exercises.map((exercise, at) => (at === index ? next : exercise)),
      },
      structural,
    );
  };

  const whenError =
    errors?.when === "future"
      ? t.sessionInFuture
      : errors?.date === "invalid"
        ? t.sessionDateInvalid
        : undefined;
  const timeError = errors?.time === "invalid" ? t.sessionTimeInvalid : undefined;
  const durationError =
    errors?.duration === "invalid"
      ? t.sessionDurationInvalid
      : errors?.duration === "tooLong"
        ? t.sessionDurationTooLong
        : undefined;
  const fullOfExercises = edit.exercises.length >= SESSION_LIMITS.exercises;
  const exercisesError =
    errors?.exercises === "none"
      ? t.sessionNeedsExercise
      : errors?.exercises === "tooMany" || fullOfExercises
        ? t.sessionExerciseLimit(SESSION_LIMITS.exercises)
        : undefined;

  return (
    <form
      className={styles.form}
      aria-labelledby={`${id}-title`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <h2 id={`${id}-title`} className={routineStyles.stageTitle}>
        {t.editSession}
      </h2>

      <div className={styles.pair}>
        <label className={fieldStyles.field}>
          <span className={fieldStyles.label}>{t.sessionDate}</span>
          <input
            ref={dateRef}
            type="date"
            className={fieldStyles.input}
            value={edit.date}
            max={today}
            aria-invalid={whenError !== undefined}
            aria-describedby={error("date", whenError !== undefined)}
            onChange={(event) => {
              change({ date: event.target.value });
            }}
          />
        </label>
        <label className={fieldStyles.field}>
          <span className={fieldStyles.label}>{t.sessionTime}</span>
          <input
            type="time"
            className={fieldStyles.input}
            value={edit.time}
            aria-invalid={timeError !== undefined}
            aria-describedby={error("time", timeError !== undefined)}
            onChange={(event) => {
              change({ time: event.target.value });
            }}
          />
        </label>
      </div>
      {whenError !== undefined && (
        <p id={`${id}-date`} className={fieldStyles.fieldError}>
          {whenError}
        </p>
      )}
      {timeError !== undefined && (
        <p id={`${id}-time`} className={fieldStyles.fieldError}>
          {timeError}
        </p>
      )}

      <fieldset className={styles.group}>
        <legend className={styles.legend}>{t.sessionDuration}</legend>
        <div className={styles.pair}>
          <label className={fieldStyles.field}>
            <span className={fieldStyles.label}>{t.durationMinutes}</span>
            <input
              className={fieldStyles.input}
              inputMode="numeric"
              autoComplete="off"
              maxLength={MAX_LENGTH.minutes}
              value={edit.minutes}
              aria-invalid={durationError !== undefined}
              aria-describedby={error("duration", durationError !== undefined)}
              onChange={(event) => {
                change({ minutes: event.target.value });
              }}
            />
          </label>
          <label className={fieldStyles.field}>
            <span className={fieldStyles.label}>{t.durationSeconds}</span>
            <input
              className={fieldStyles.input}
              inputMode="numeric"
              autoComplete="off"
              maxLength={MAX_LENGTH.seconds}
              value={edit.seconds}
              aria-invalid={durationError !== undefined}
              aria-describedby={error("duration", durationError !== undefined)}
              onChange={(event) => {
                change({ seconds: event.target.value });
              }}
            />
          </label>
        </div>
        {durationError !== undefined && (
          <p id={`${id}-duration`} className={fieldStyles.fieldError}>
            {durationError}
          </p>
        )}
      </fieldset>

      {edit.exercises.map((exercise, index) => (
        <ExerciseFields
          key={index}
          exercise={exercise}
          position={index + 1}
          errors={errors?.exercise[index]}
          removable={edit.exercises.length > 1}
          onChange={(next, structural) => {
            changeExercise(index, next, structural);
          }}
          onRemove={() => {
            onChange({ ...edit, exercises: edit.exercises.filter((_, at) => at !== index) }, true);
          }}
        />
      ))}

      {exercisesError !== undefined && <p className={fieldStyles.fieldError}>{exercisesError}</p>}
      <button
        type="button"
        className={styles.add}
        disabled={fullOfExercises}
        onClick={() => {
          onChange(
            { ...edit, exercises: [...edit.exercises, { name: "", sets: [blankSet()] }] },
            true,
          );
        }}
      >
        {t.addExercise}
      </button>

      <div className={styles.actions}>
        <button type="button" className={styles.cancel} onClick={onCancel}>
          {t.cancel}
        </button>
        <button type="submit" className={styles.save}>
          {t.saveChanges}
        </button>
      </div>
    </form>
  );
}

interface ExerciseFieldsProps {
  exercise: ExerciseEdit;
  position: number;
  errors: SessionEditErrors["exercise"][number] | undefined;
  removable: boolean;
  onChange: (exercise: ExerciseEdit, structural: boolean) => void;
  onRemove: () => void;
}

function ExerciseFields({
  exercise,
  position,
  errors,
  removable,
  onChange,
  onRemove,
}: ExerciseFieldsProps) {
  const { t } = useI18n();
  const id = useId();
  const full = exercise.sets.length >= SESSION_LIMITS.setsPerExercise;
  const setsError =
    errors?.sets === "none"
      ? t.sessionNeedsSet
      : errors?.sets === "tooMany" || full
        ? t.setLimitReached(SESSION_LIMITS.setsPerExercise)
        : undefined;
  const nameError =
    errors?.name === "tooLong"
      ? t.exerciseNameTooLong(ROUTINE_LIMITS.exerciseNameLength)
      : undefined;
  const changeSet = (index: number, next: Partial<SetEdit>) => {
    onChange(
      {
        ...exercise,
        sets: exercise.sets.map((set, at) => (at === index ? { ...set, ...next } : set)),
      },
      false,
    );
  };

  return (
    <fieldset className={styles.exercise}>
      <legend className={styles.legend}>{t.exerciseNumber(position)}</legend>
      <div className={styles.nameRow}>
        <label className={fieldStyles.field}>
          <span className={fieldStyles.label}>{t.exerciseName}</span>
          <input
            className={fieldStyles.input}
            autoComplete="off"
            maxLength={ROUTINE_LIMITS.exerciseNameLength}
            value={exercise.name}
            aria-invalid={nameError !== undefined}
            aria-describedby={nameError === undefined ? undefined : `${id}-name`}
            onChange={(event) => {
              onChange({ ...exercise, name: event.target.value }, false);
            }}
          />
        </label>
        <button
          type="button"
          className={styles.remove}
          aria-label={t.removeExercise(position)}
          disabled={!removable}
          onClick={onRemove}
        >
          ×
        </button>
      </div>
      {nameError !== undefined && (
        <p id={`${id}-name`} className={fieldStyles.fieldError}>
          {nameError}
        </p>
      )}

      {exercise.sets.map((set, index) => {
        const setErrors = errors?.set[index];
        const repsError = setErrors?.reps === "invalid";
        const weightError = setErrors?.weight === "invalid";
        return (
          <fieldset key={index} className={styles.set}>
            <legend className={styles.setLegend}>{t.setNumber(index + 1)}</legend>
            <div className={styles.setFields}>
              <label className={fieldStyles.field}>
                <span className={fieldStyles.label}>{t.repsShort}</span>
                <input
                  className={fieldStyles.input}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={MAX_LENGTH.reps}
                  value={set.reps}
                  aria-invalid={repsError}
                  aria-describedby={repsError ? `${id}-${index}-reps` : undefined}
                  onChange={(event) => {
                    changeSet(index, { reps: event.target.value });
                  }}
                />
              </label>
              <label className={fieldStyles.field}>
                <span className={fieldStyles.label}>{t.weight}</span>
                <input
                  className={fieldStyles.input}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={MAX_LENGTH.weight}
                  value={set.weight}
                  aria-invalid={weightError}
                  aria-describedby={weightError ? `${id}-${index}-weight` : undefined}
                  onChange={(event) => {
                    changeSet(index, { weight: event.target.value });
                  }}
                />
              </label>
              <select
                className={`${fieldStyles.input} ${styles.unit}`}
                aria-label={t.weightUnit}
                value={set.unit}
                onChange={(event) => {
                  changeSet(index, { unit: event.target.value as WeightUnit });
                }}
              >
                {WEIGHT_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={styles.remove}
                aria-label={t.removeSet(index + 1, position)}
                disabled={exercise.sets.length <= 1}
                onClick={() => {
                  onChange(
                    { ...exercise, sets: exercise.sets.filter((_, at) => at !== index) },
                    true,
                  );
                }}
              >
                ×
              </button>
            </div>
            {repsError && (
              <p id={`${id}-${index}-reps`} className={fieldStyles.fieldError}>
                {t.invalidSetReps}
              </p>
            )}
            {weightError && (
              <p id={`${id}-${index}-weight`} className={fieldStyles.fieldError}>
                {t.invalidWeight}
              </p>
            )}
          </fieldset>
        );
      })}

      {setsError !== undefined && <p className={fieldStyles.fieldError}>{setsError}</p>}
      <button
        type="button"
        className={styles.add}
        disabled={full}
        onClick={() => {
          onChange(
            { ...exercise, sets: [...exercise.sets, blankSet(exercise.sets.at(-1)?.unit)] },
            true,
          );
        }}
      >
        {t.addSet}
      </button>
    </fieldset>
  );
}
