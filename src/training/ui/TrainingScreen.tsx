import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { HistoryEntry } from "../../history/domain/historyEntry";
import { lastSets } from "../../history/domain/progress";
import type { LoggedSet, RoutineSessionDraft } from "../../history/domain/routineSession";
import { useI18n } from "../../i18n/ui/I18nProvider";
import {
  ROUTINE_LIMITS,
  WEIGHT_UNITS,
  formatReps,
  formatRest,
  parseWeightInput,
  type Routine,
  type WeightUnit,
} from "../../routines/domain/routine";
import type { SubscribeToList } from "../../shared/application/liveList";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { useLiveList } from "../../shared/ui/useLiveList";
import type { TimerController } from "../../timer/application/timerController";
import { formatClock } from "../../timer/domain/format";
import { useTimerView } from "../../timer/ui/useTimerView";
import {
  finishTraining,
  logSet,
  moveTo,
  removeLastSet,
  startTraining,
  type Training,
} from "../domain/training";
import styles from "./TrainingScreen.module.css";

interface TrainingScreenProps {
  routine: Routine;
  /** The clock the training's start and end are read from. */
  now: () => number;
  /** The history already kept, for what was done last time on each exercise (T3, S4). */
  history: SubscribeToList<HistoryEntry>;
  /**
   * Builds the rest after a set (S3) on the timer, with its sounds and vibration, and starts it.
   * Called inside the click on Set done, since browsers only unlock audio during a user gesture.
   */
  startRest: (seconds: number) => TimerController;
  /** The session to keep, or null when no set was done. */
  onFinish: (draft: RoutineSessionDraft | null) => void;
  /** Leaves without keeping anything. */
  onExit: () => void;
}

/** What the inputs hold, as typed. */
interface Inputs {
  reps: string;
  weight: string;
  unit: WeightUnit;
}

/** Reads the reps of a set done: one whole number, or nothing; null when invalid. */
function parseSetReps(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  if (!/^\d{1,4}$/.test(trimmed)) return null;
  const reps = Number(trimmed);
  const { min, max } = ROUTINE_LIMITS.reps;
  return reps >= min && reps <= max ? reps : null;
}

/**
 * A routine trained exercise by exercise (S1): each set is logged when done (S2), its rest starts
 * by itself and can be skipped (S3), and what was done last time is shown (S4).
 */
export function TrainingScreen({
  routine,
  now,
  history,
  startRest,
  onFinish,
  onExit,
}: TrainingScreenProps) {
  const { t, language } = useI18n();
  const id = useId();
  const [training, setTraining] = useState<Training>(() => startTraining(routine, now()));
  // What the user typed since the inputs were last filled in; null shows the suggested values.
  const [typed, setTyped] = useState<Inputs | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [rest, setRest] = useState<TimerController | null>(null);
  /** Said once in a live region: the rest started, or it ended by itself. */
  const [restNote, setRestNote] = useState<"resting" | "over" | null>(null);
  // Read on unmount, so a rest still running is stopped with the screen.
  const restRef = useRef<TimerController | null>(null);
  useEffect(
    () => () => {
      restRef.current?.dispose();
      restRef.current = null;
    },
    [],
  );
  const { items: entries } = useLiveList(history, "Loading the history");
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1, useGrouping: false });

  const current = training.exercises[training.current];
  const doneHere = training.sets[training.current] ?? [];
  const last = current && lastSets(entries ?? [], current.exercise.name);
  const anyDone = training.sets.some((sets) => sets.length > 0);

  const stopRest = useCallback(() => {
    restRef.current?.dispose();
    restRef.current = null;
    setRest(null);
  }, []);

  const endRest = useCallback(() => {
    stopRest();
    setRestNote("over");
  }, [stopRest]);

  const formatSet = ({ reps, weight, weightUnit }: LoggedSet) => {
    const weightText = weight === undefined ? "" : `${number.format(weight)} ${weightUnit ?? "kg"}`;
    if (reps !== undefined && weightText !== "") return `${reps} × ${weightText}`;
    return reps !== undefined ? String(reps) : weightText || "—";
  };

  /** The last set done now, else last time's last set, else the routine's own target. */
  const suggested = (): Inputs => {
    const exercise = current?.exercise;
    const source = doneHere.at(-1) ?? last?.at(-1);
    if (source) {
      return {
        reps: source.reps === undefined ? "" : String(source.reps),
        weight: source.weight === undefined ? "" : number.format(source.weight),
        unit: source.weightUnit ?? exercise?.weightUnit ?? "kg",
      };
    }
    return {
      reps: exercise?.repsMin === undefined ? "" : String(exercise.repsMin),
      weight: exercise?.weight === undefined ? "" : number.format(exercise.weight),
      unit: exercise?.weightUnit ?? "kg",
    };
  };
  const inputs = typed ?? suggested();
  const change = (next: Partial<Inputs>) => {
    setTyped({ ...inputs, ...next });
  };
  const reps = parseSetReps(inputs.reps);
  const weight = parseWeightInput(inputs.weight);
  const invalid = reps === null || weight === null;

  /** Applies a change to the training; the inputs then show the values it suggests. */
  const update = (next: Training) => {
    setTraining(next);
    setTyped(null);
  };

  const handleSetDone = () => {
    if (!current || reps === null || weight === null) return;
    const set: LoggedSet = {};
    if (reps !== undefined) set.reps = reps;
    if (weight !== undefined) {
      set.weight = weight;
      set.weightUnit = inputs.unit;
    }
    update(logSet(training, set));
    const seconds = current.exercise.restSeconds ?? 0;
    if (seconds > 0) {
      restRef.current?.dispose();
      const controller = startRest(seconds);
      restRef.current = controller;
      setRest(controller);
      setRestNote("resting");
    }
  };

  if (!current) {
    // A routine without exercises has nothing to train.
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.title}>
            <bdi>{training.routine}</bdi>
          </h1>
          <button type="button" className={styles.secondary} onClick={onExit}>
            {t.exit}
          </button>
        </header>
        <p className={styles.muted}>{t.noStagesYet}</p>
      </main>
    );
  }

  const { exercise, stage, position } = current;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <bdi>{training.routine}</bdi>
        </h1>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            if (anyDone) setConfirmingDiscard(true);
            else onExit();
          }}
        >
          {t.exit}
        </button>
      </header>

      <section className={styles.exercise}>
        <p className={styles.muted}>
          {t.trainingExercise(training.current + 1, training.exercises.length)}
        </p>
        {stage !== undefined && (
          <p className={styles.stage}>
            <bdi>{stage}</bdi>
          </p>
        )}
        <h2 className={styles.name}>
          {exercise.name === undefined ? t.exerciseNumber(position) : <bdi>{exercise.name}</bdi>}
        </h2>
        <dl className={styles.target}>
          {exercise.repsMin !== undefined && (
            <div>
              <dt>{t.reps}</dt>
              <dd>{formatReps(exercise)}</dd>
            </div>
          )}
          {exercise.restSeconds !== undefined && (
            <div>
              <dt>{t.restTime}</dt>
              <dd>{formatRest(exercise.restSeconds)}</dd>
            </div>
          )}
          {exercise.weight !== undefined && (
            <div>
              <dt>{t.weight}</dt>
              <dd>{`${number.format(exercise.weight)} ${exercise.weightUnit ?? "kg"}`}</dd>
            </div>
          )}
        </dl>
        {exercise.notes !== undefined && (
          <p className={styles.notes}>
            <bdi>{exercise.notes}</bdi>
          </p>
        )}
        {last && last.length > 0 && (
          <p className={styles.muted}>{t.lastTime(last.map(formatSet).join(", "))}</p>
        )}
      </section>

      <p className={styles.visuallyHidden} role="status">
        {restNote === "resting" ? t.resting : restNote === "over" ? t.restOver : ""}
      </p>
      {rest && (
        <section className={styles.rest}>
          <RestCountdown controller={rest} onEnd={endRest} />
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              stopRest();
              setRestNote(null);
            }}
          >
            {t.skipRest}
          </button>
        </section>
      )}

      {doneHere.length > 0 && (
        <ol className={styles.sets} aria-label={t.setsDone}>
          {doneHere.map((set, index) => (
            <li key={index}>{t.loggedSet(index + 1, formatSet(set))}</li>
          ))}
        </ol>
      )}

      <div className={styles.inputs}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${id}-reps`}>
            {t.reps}
          </label>
          <input
            id={`${id}-reps`}
            className={styles.input}
            inputMode="numeric"
            autoComplete="off"
            value={inputs.reps}
            aria-invalid={reps === null}
            aria-describedby={reps === null ? `${id}-reps-error` : undefined}
            onChange={(event) => {
              change({ reps: event.target.value });
            }}
          />
          {reps === null && (
            <p id={`${id}-reps-error`} className={styles.fieldError}>
              {t.invalidSetReps}
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${id}-weight`}>
            {t.weight}
          </label>
          <input
            id={`${id}-weight`}
            className={styles.input}
            inputMode="decimal"
            autoComplete="off"
            value={inputs.weight}
            aria-invalid={weight === null}
            aria-describedby={weight === null ? `${id}-weight-error` : undefined}
            onChange={(event) => {
              change({ weight: event.target.value });
            }}
          />
          {weight === null && (
            <p id={`${id}-weight-error`} className={styles.fieldError}>
              {t.invalidWeight}
            </p>
          )}
        </div>
        <div className={styles.unitField}>
          <label className={styles.label} htmlFor={`${id}-unit`}>
            {t.weightUnit}
          </label>
          <select
            id={`${id}-unit`}
            className={styles.input}
            value={inputs.unit}
            onChange={(event) => {
              change({ unit: event.target.value === "lb" ? "lb" : "kg" });
            }}
          >
            {WEIGHT_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button type="button" className={styles.primary} disabled={invalid} onClick={handleSetDone}>
        {t.setDone}
      </button>

      <div className={styles.row}>
        <button
          type="button"
          className={styles.secondary}
          disabled={doneHere.length === 0}
          onClick={() => {
            update(removeLastSet(training));
          }}
        >
          {t.undoLastSet}
        </button>
      </div>
      <div className={styles.row}>
        <button
          type="button"
          className={styles.secondary}
          disabled={training.current === 0}
          onClick={() => {
            update(moveTo(training, training.current - 1));
          }}
        >
          {t.previousExercise}
        </button>
        <button
          type="button"
          className={styles.secondary}
          disabled={training.current === training.exercises.length - 1}
          onClick={() => {
            update(moveTo(training, training.current + 1));
          }}
        >
          {t.nextExercise}
        </button>
      </div>
      <button
        type="button"
        className={styles.finish}
        onClick={() => {
          onFinish(finishTraining(training, now()));
        }}
      >
        {t.finishTraining}
      </button>

      {confirmingDiscard && (
        <ConfirmDialog
          title={t.discardTraining}
          message={t.discardTrainingNote}
          confirmLabel={t.discard}
          onConfirm={() => {
            setConfirmingDiscard(false);
            onExit();
          }}
          onCancel={() => {
            setConfirmingDiscard(false);
          }}
        />
      )}
    </main>
  );
}

interface RestCountdownProps {
  controller: TimerController;
  onEnd: () => void;
}

/** The rest's countdown. Its number is not announced each second; the status says when it ends. */
function RestCountdown({ controller, onEnd }: RestCountdownProps) {
  const { t } = useI18n();
  const view = useTimerView(controller);
  const ended = view.status === "finished";
  useEffect(() => {
    if (ended) onEnd();
  }, [ended, onEnd]);
  return (
    <div role="timer" aria-label={t.resting} className={styles.clock}>
      {formatClock(view.phaseRemainingMs ?? 0, "ceil")}
    </div>
  );
}
