import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { HistoryEntry } from "../../history/domain/historyEntry";
import { HelpButton, helpButtonClass } from "../../help/ui/HelpButton";
import { nextWeight, reachesWeight } from "../../history/domain/nextWeight";
import { exerciseKey, lastSets } from "../../history/domain/progress";
import {
  beatenRecords,
  historySets,
  recordsOf,
  type ExerciseRecords,
  type RecordKind,
  type WeightRecord,
} from "../../history/domain/records";
import {
  SESSION_LIMITS,
  parseLoggedReps,
  type LoggedSet,
  type RoutineSessionDraft,
} from "../../history/domain/routineSession";
import { muscleKey } from "../../history/domain/muscles/normalize";
import type { ExerciseWeightSteps } from "../../history/ui/useWeightSteps";
import { TapShield } from "../../shared/ui/TapShield";
import { UnsavedWeightSteps } from "../../history/ui/weightStep/UnsavedWeightSteps";
import { WeightStepDialog } from "../../history/ui/weightStep/WeightStepDialog";
import { isolate } from "../../i18n/messages/isolate";
import { focusIsLost } from "../../shared/ui/useHeadingFocus";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { PlateSettingsStore } from "../../plates/application/ports";
import {
  WEIGHT_UNITS,
  formatReps,
  formatRest,
  parseWeightInput,
  type WeightUnit,
} from "../../routines/domain/routine";
import type { SubscribeToList } from "../../shared/application/liveList";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { useLiveList } from "../../shared/ui/useLiveList";
import type { TimerController } from "../../timer/application/timerController";
import { formatClock } from "../../timer/domain/format";
import { GymModeButtons, type GymMode } from "../../timer/ui/GymModeButtons";
import { useTimerView } from "../../timer/ui/useTimerView";
import {
  completeSet,
  finishTraining,
  groupPlace,
  logSet,
  moveTo,
  removeLastSet,
  type Training,
} from "../domain/training";
import { FinishDialog } from "./FinishDialog";
import { NextWeightNotice } from "./NextWeightNotice";
import { PlateDialog } from "./PlateDialog";
import { RestGymLock } from "./RestGymLock";
import styles from "./TrainingScreen.module.css";

interface TrainingScreenProps {
  /** The training as it starts: just begun, or resumed where it was left (T11, S13). */
  training: Training;
  /** Told of every change to the training, to keep it on the device (T11, S13). */
  onChange?: (training: Training) => void;
  /** The clock the training's start and end are read from. */
  now: () => number;
  /** The history already kept, for what was done last time on each exercise (T3, S4). */
  history: SubscribeToList<HistoryEntry>;
  /**
   * Builds the rest after a set (S3) on the timer, with its sounds and vibration, and starts it.
   * Called inside the click on Set done, since browsers only unlock audio during a user gesture.
   */
  startRest: (seconds: number) => TimerController;
  /** The rest already going on when the training is resumed (gym-mode D5). */
  resumedRest?: TimerController | null;
  /** The rest ended by itself or was skipped; one replaced by another set's is not told. */
  onRestGone?: () => void;
  /** Whether its rests open in gym mode (gym-mode S7); without it, none is offered. */
  gymMode?: GymMode;
  /** The session to keep, or null when no set was done. */
  onFinish: (draft: RoutineSessionDraft | null) => void;
  /** Leaves without keeping anything. */
  onExit: () => void;
  /** The saved bar and plates; without it no plate calculator is offered (plate calculator T3). */
  plateStore?: PlateSettingsStore;
  /**
   * The user's weight steps, for the next weight (next-weight D4), edited from its notice (D11);
   * without them, the default, which cannot be changed.
   */
  weightSteps?: ExerciseWeightSteps;
}

/** What the inputs hold, as typed. */
interface Inputs {
  reps: string;
  weight: string;
  unit: WeightUnit;
}

/**
 * A routine trained exercise by exercise (S1): each set is logged when done (S2), its rest starts
 * by itself and can be skipped (S3), and what was done last time is shown (S4). In a superset or
 * circuit the next exercise of the group follows by itself and the group rests after each round
 * (routine-groups S4, S5). Before an exercise's first set, more weight may be suggested, never
 * filled in by itself (next-weight S4).
 */
export function TrainingScreen({
  training: initial,
  onChange,
  now,
  history,
  startRest,
  resumedRest = null,
  onRestGone,
  gymMode,
  onFinish,
  onExit,
  plateStore,
  weightSteps,
}: TrainingScreenProps) {
  const { t, language } = useI18n();
  const id = useId();
  const [training, setTraining] = useState<Training>(initial);
  // What the user typed since the inputs were last filled in; null shows the suggested values.
  const [typed, setTyped] = useState<Inputs | null>(null);
  // The next weight's set, once applied and until something is typed: suggested, never typed (D6).
  const [applied, setApplied] = useState<LoggedSet | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  const [platesOpen, setPlatesOpen] = useState(false);
  /** The exercise whose weight step is open, and the unit of the weight suggested (next-weight D11). */
  const [editingStep, setEditingStep] = useState<{ name: string; unit: WeightUnit } | null>(null);
  /** How many times that sheet closed: each one shields what was under it from a double tap. */
  const [stepSheetsClosed, setStepSheetsClosed] = useState(0);
  /** Said once in a polite live region when the exercise shown changes (JD-A-008). */
  const [shownNote, setShownNote] = useState("");
  /** The records the last set done beat, and what that set holds, until the next set or move. */
  const [celebrated, setCelebrated] = useState<{
    kinds: RecordKind[];
    records: ExerciseRecords;
  } | null>(null);
  // A button that turns off as it is used would leave focus nowhere: it goes to the exercise.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  useEffect(() => {
    if (!focusHeading.current) return;
    focusHeading.current = false;
    headingRef.current?.focus();
  });
  // The sheet gives the focus back to the step it was opened from, which some browsers do not focus
  // when clicked, or to the exercise if the notice went. After the dialog's own cleanup.
  const editStepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (stepSheetsClosed === 0) return;
    (editStepRef.current ?? headingRef.current)?.focus({ preventScroll: true });
  }, [stepSheetsClosed]);
  const [rest, setRest] = useState<TimerController | null>(resumedRest);
  /** Said once in a live region: the rest started, or it ended by itself. */
  const [restNote, setRestNote] = useState<"resting" | "over" | null>(
    resumedRest ? "resting" : null,
  );
  // Read on unmount, so a rest still running is stopped with the screen.
  const restRef = useRef<TimerController | null>(null);
  useEffect(() => {
    // One resumed, too.
    restRef.current = rest;
  }, [rest]);
  /** Held to unlock the rest going on: until it is locked, or another starts (gym-mode S8). */
  const [restUnlocked, setRestUnlocked] = useState(false);
  const lockRest = () => {
    setRestUnlocked(false);
  };
  const restLocked = gymMode?.on === true && rest !== null && !restUnlocked;
  // Unlocked, the focus went with it, unless it was given back to where it was. The page stays put.
  const wasRestLocked = useRef(restLocked);
  useEffect(() => {
    if (wasRestLocked.current && !restLocked && focusIsLost()) {
      headingRef.current?.focus({ preventScroll: true });
    }
    wasRestLocked.current = restLocked;
  }, [restLocked]);
  // A rest that ends, by itself or skipped, takes Skip rest with it: focus left there goes to
  // the exercise.
  const restGone = useRef(false);
  useEffect(() => {
    if (!restGone.current || rest !== null) return;
    restGone.current = false;
    if (focusIsLost()) headingRef.current?.focus();
  });
  useEffect(
    () => () => {
      restRef.current?.dispose();
      restRef.current = null;
    },
    [],
  );
  // Until the history has answered, and after its read failed, `entries` may be only what this
  // device holds: enough for last time's sets, never to say what the record is (T2b).
  const { items: entries, answered: historyKnown } = useLiveList(history, "Loading the history");
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1, useGrouping: false });

  const current = training.exercises[training.current];
  const doneHere = training.sets[training.current] ?? [];
  const last = current && lastSets(entries ?? [], current.exercise.name);
  const anyDone = training.sets.some((sets) => sets.length > 0);
  // The most sets an exercise keeps (JD-A-007): Set done turns off, and says why.
  const atLimit = doneHere.length >= SESSION_LIMITS.setsPerExercise;

  const stopRest = useCallback(() => {
    restRef.current?.dispose();
    restRef.current = null;
    setRest(null);
    onRestGone?.();
  }, [onRestGone]);

  const endRest = useCallback(() => {
    stopRest();
    setRestNote("over");
    restGone.current = true;
  }, [stopRest]);

  /** The sets done in this training on exercises with the same name (D1); none if unnamed. */
  const trainedSets = (name: string | undefined): LoggedSet[] => {
    if (name === undefined) return [];
    const key = exerciseKey(name);
    return training.exercises.flatMap(({ exercise }, index) =>
      exercise.name !== undefined && exerciseKey(exercise.name) === key
        ? (training.sets[index] ?? [])
        : [],
    );
  };
  /** An exercise's records from the history and from this training (S2, D1). */
  const recordsFor = (name: string | undefined) =>
    recordsOf([...historySets(entries ?? [], name), ...trainedSets(name)]);
  // Until the history arrives, this training's own sets would pass for the records.
  const records = current && historyKnown ? recordsFor(current.exercise.name) : {};

  const formatWeight = ({ weight, unit }: WeightRecord) => `${number.format(weight)} ${unit}`;
  /** The record to beat (S3), only the parts that exist. */
  const recordParts = [
    records.heaviest && formatWeight(records.heaviest),
    records.oneRepMax && t.recordOneRepMax(formatWeight(records.oneRepMax)),
    records.mostReps !== undefined && t.recordReps(records.mostReps),
  ].filter((part) => typeof part === "string");
  const formatRecord = (kind: RecordKind, held: ExerciseRecords) => {
    const value = held[kind];
    if (value === undefined) return "";
    return typeof value === "number" ? number.format(value) : formatWeight(value);
  };

  const formatSet = ({ reps, weight, weightUnit }: LoggedSet) => {
    const weightText = weight === undefined ? "" : `${number.format(weight)} ${weightUnit ?? "kg"}`;
    if (reps !== undefined && weightText !== "") return `${reps} × ${weightText}`;
    return reps !== undefined ? String(reps) : weightText || "—";
  };

  /**
   * The next weight if applied, else the last set done now, else last time's last set, else the
   * routine's own target.
   */
  const suggested = (): Inputs => {
    const exercise = current?.exercise;
    const source = applied ?? doneHere.at(-1) ?? last?.at(-1);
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
    setApplied(null);
  };
  const reps = parseLoggedReps(inputs.reps);
  const weight = parseWeightInput(inputs.weight);
  const invalid = reps === null || weight === null;

  const place = groupPlace(training);
  /**
   * More weight to suggest (next-weight D1-D5): only before the first set here, once the history is
   * known, and while the weight in the field is under it.
   */
  const next =
    current && historyKnown && doneHere.length === 0
      ? nextWeight(current.exercise, last, {
          steps: weightSteps?.list ?? [],
          rounds: place?.rounds,
        })
      : null;
  const suggestion =
    next && (typeof weight !== "number" || !reachesWeight({ weight, unit: inputs.unit }, next))
      ? next
      : null;

  /** The set the inputs hold, or null when it cannot be logged. */
  const typedSet = (): LoggedSet | null => {
    if (!current || reps === null || weight === null || atLimit) return null;
    const set: LoggedSet = {};
    if (reps !== undefined) set.reps = reps;
    if (weight !== undefined) {
      set.weight = weight;
      set.weightUnit = inputs.unit;
    }
    return set;
  };
  /** A set typed but not logged, offered on finishing (JD-B-006); suggested values do not count. */
  const unlogged = (() => {
    if (typed === null) return null;
    const set = typedSet();
    return set && (set.reps !== undefined || set.weight !== undefined) ? set : null;
  })();

  /** Applies a change to the training; the inputs then show the values it suggests. */
  const update = (next: Training) => {
    setTraining(next);
    setTyped(null);
    setApplied(null);
    onChange?.(next);
  };

  /** Shows another exercise, saying which, and keeps focus off a button that turned off. */
  const moveBy = (step: -1 | 1) => {
    const next = moveTo(training, training.current + step);
    update(next);
    setCelebrated(null);
    const shown = next.exercises[next.current];
    if (shown) {
      const name = shown.exercise.name;
      setShownNote(
        t.exerciseShown(
          next.current + 1,
          next.exercises.length,
          name === undefined ? t.exerciseNumber(shown.position) : isolate(name),
        ),
      );
    }
    const edge = step < 0 ? 0 : next.exercises.length - 1;
    if (next.current === edge) focusHeading.current = true;
  };

  const finish = (last: Training) => {
    setConfirmingFinish(false);
    onFinish(finishTraining(last, now()));
  };

  /** What is done next: the exercise shown, with its round in a group. */
  const nextUpText = (going: Training) => {
    const shown = going.exercises[going.current];
    if (!shown) return "";
    const name =
      shown.exercise.name === undefined
        ? t.exerciseNumber(shown.position)
        : isolate(shown.exercise.name);
    const place = groupPlace(going);
    return place
      ? t.nextUpInGroup(`${place.tag} ${name}`, place.round, place.rounds)
      : t.nextUp(name);
  };

  const handleSetDone = () => {
    const set = typedSet();
    if (!current || set === null) return;
    // Compared with the records before this set is logged (S4); the first time beats none (D4).
    const kinds = historyKnown ? beatenRecords(recordsFor(current.exercise.name), set) : [];
    setCelebrated(kinds.length > 0 ? { kinds, records: recordsOf([set]) } : null);
    // In a group (routine-groups S4, S5) the next exercise follows by itself, and only a round
    // that closes rests, the group's rest; outside one, the exercise's own rest, as before.
    const { training: next, restSeconds: seconds } = completeSet(training, set);
    update(next);
    const shown = next.exercises[next.current];
    // Said politely; focus stays on Set done, still there for the next set.
    if (shown && next.current !== training.current) setShownNote(nextUpText(next));
    if (seconds > 0) {
      restRef.current?.dispose();
      const controller = startRest(seconds);
      restRef.current = controller;
      setRest(controller);
      setRestNote("resting");
      lockRest();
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
  /** Names the set being typed, so the plate calculator says which one it fills. */
  const platesLabel = t.platesForSet(
    doneHere.length + 1,
    exercise.name === undefined ? t.exerciseNumber(position) : isolate(exercise.name),
  );

  return (
    <main className={styles.page}>
      <div className={styles.reachable} inert={restLocked}>
        <header className={styles.header}>
          <div className={helpButtonClass.titleGroup}>
            <h1 className={styles.title}>
              <bdi>{training.routine}</bdi>
            </h1>
            {/* In the header, away from Set done and the rest's countdown (feature-help T4). */}
            <HelpButton topic="training" />
          </div>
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
          {place && (
            <p className={styles.group}>
              {t.groupRound(t.groupTitle(place.size, place.letter), place.round, place.rounds)}
            </p>
          )}
          <h2 ref={headingRef} tabIndex={-1} className={styles.name}>
            {place && (
              <>
                <span className={styles.groupTag}>{place.tag}</span>{" "}
              </>
            )}
            {exercise.name === undefined ? t.exerciseNumber(position) : <bdi>{exercise.name}</bdi>}
          </h2>
          <dl className={styles.target}>
            {exercise.repsMin !== undefined && (
              <div>
                <dt>{t.reps}</dt>
                <dd>{formatReps(exercise)}</dd>
              </div>
            )}
            {place ? (
              // Inside a group the exercise's own rest is not used (routine-groups S4, D2).
              <div>
                <dt>{t.groupRest}</dt>
                <dd>{formatRest(place.restSeconds)}</dd>
              </div>
            ) : (
              exercise.restSeconds !== undefined && (
                <div>
                  <dt>{t.restTime}</dt>
                  <dd>{formatRest(exercise.restSeconds)}</dd>
                </div>
              )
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
          {recordParts.length > 0 && (
            <p className={styles.muted}>{t.recordToBeat(recordParts.join(" · "))}</p>
          )}
        </section>
      </div>

      {/* What is said is never locked away: a rest in gym mode is told as any other (D8). */}
      <p className={styles.visuallyHidden} aria-live="polite">
        {shownNote}
      </p>
      <p className={styles.visuallyHidden} aria-live="polite">
        {applied && t.nextWeightFilledIn(formatSet(applied))}
      </p>
      <p className={styles.visuallyHidden} role="status">
        {restNote === "resting" ? t.resting : restNote === "over" ? t.restOver : ""}
      </p>
      {rest && (
        <section className={styles.rest} inert={restLocked}>
          <RestCountdown controller={rest} onEnd={endRest} />
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              stopRest();
              setRestNote(null);
              restGone.current = true;
            }}
          >
            {t.skipRest}
          </button>
          {gymMode && (
            <div className={styles.gym}>
              <GymModeButtons mode={gymMode} onLock={lockRest} className={styles.secondary} />
            </div>
          )}
        </section>
      )}
      <p role="status" className={celebrated ? styles.newRecord : styles.visuallyHidden}>
        {celebrated &&
          t.newRecord(
            celebrated.kinds
              .map((kind) =>
                t.beatenRecord(t.recordKinds[kind], formatRecord(kind, celebrated.records)),
              )
              .join(" · "),
          )}
      </p>

      <div className={styles.reachable} inert={restLocked}>
        {doneHere.length > 0 && (
          <ol className={styles.sets} aria-label={t.setsDone}>
            {doneHere.map((set, index) => (
              <li key={index}>{t.loggedSet(index + 1, formatSet(set))}</li>
            ))}
          </ol>
        )}

        {suggestion && (
          <NextWeightNotice
            next={suggestion}
            stepsUnread={weightSteps?.state === "loading" || weightSteps?.state === "failed"}
            formatSet={formatSet}
            onUse={() => {
              setTyped(null);
              setApplied(suggestion.set);
              // The button goes away with the notice. The page stays put, to see the fields change.
              headingRef.current?.focus({ preventScroll: true });
            }}
            onLost={() => {
              headingRef.current?.focus({ preventScroll: true });
            }}
            edit={
              weightSteps !== undefined &&
              exercise.name !== undefined &&
              muscleKey(exercise.name) !== ""
                ? {
                    label: t.editWeightStep(isolate(exercise.name)),
                    ref: editStepRef,
                    onEdit: () => {
                      if (exercise.name === undefined) return;
                      setEditingStep({ name: exercise.name, unit: suggestion.set.weightUnit });
                    },
                  }
                : undefined
            }
          />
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
          {plateStore && (
            <button
              type="button"
              className={`${styles.secondary} ${styles.platesButton}`}
              aria-label={platesLabel}
              onClick={() => {
                setPlatesOpen(true);
              }}
            >
              {t.plates}
            </button>
          )}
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

        <button
          type="button"
          className={styles.primary}
          disabled={invalid || atLimit}
          aria-describedby={atLimit ? `${id}-limit` : undefined}
          onClick={handleSetDone}
        >
          {t.setDone}
        </button>
        {atLimit && (
          <p id={`${id}-limit`} className={styles.muted}>
            {t.setLimitReached(SESSION_LIMITS.setsPerExercise)}
          </p>
        )}

        {/* Below Set done: one that arrives late must not move it from under the finger. */}
        {weightSteps !== undefined && (
          <UnsavedWeightSteps
            unsaved={weightSteps.unsaved}
            nameOf={(refused) =>
              training.exercises.find(
                ({ exercise: { name } }) => name !== undefined && muscleKey(name) === refused,
              )?.exercise.name
            }
            onDismiss={weightSteps.dismiss}
            onDismissed={() => {
              headingRef.current?.focus({ preventScroll: true });
            }}
          />
        )}

        <div className={styles.row}>
          <button
            type="button"
            className={styles.secondary}
            disabled={doneHere.length === 0}
            onClick={() => {
              const next = removeLastSet(training);
              update(next);
              // The set that beat the record is gone, so is its celebration.
              setCelebrated(null);
              if ((next.sets[next.current] ?? []).length === 0) focusHeading.current = true;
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
              moveBy(-1);
            }}
          >
            {t.previousExercise}
          </button>
          <button
            type="button"
            className={styles.secondary}
            disabled={training.current === training.exercises.length - 1}
            onClick={() => {
              moveBy(1);
            }}
          >
            {t.nextExercise}
          </button>
        </div>
        <button
          type="button"
          className={styles.finish}
          onClick={() => {
            setConfirmingFinish(true);
          }}
        >
          {t.finishTraining}
        </button>
      </div>

      {confirmingFinish &&
        (unlogged ? (
          <FinishDialog
            set={formatSet(unlogged)}
            onLogAndFinish={() => {
              finish(logSet(training, unlogged));
            }}
            onFinishWithout={() => {
              finish(training);
            }}
            onCancel={() => {
              setConfirmingFinish(false);
            }}
          />
        ) : (
          <ConfirmDialog
            title={t.finishTrainingQuestion}
            message={anyDone ? t.finishTrainingNote : t.finishNothingSaved}
            confirmLabel={t.finishTraining}
            onConfirm={() => {
              finish(training);
            }}
            onCancel={() => {
              setConfirmingFinish(false);
            }}
          />
        ))}

      {platesOpen && plateStore && (
        <PlateDialog
          title={platesLabel}
          weight={inputs.weight}
          unit={inputs.unit}
          store={plateStore}
          onUse={(total) => {
            change({ weight: number.format(total) });
            setPlatesOpen(false);
          }}
          onCancel={() => {
            setPlatesOpen(false);
          }}
        />
      )}

      {editingStep !== null && weightSteps !== undefined && (
        <WeightStepDialog
          name={editingStep.name}
          unit={editingStep.unit}
          steps={weightSteps}
          onClose={() => {
            setEditingStep(null);
            setStepSheetsClosed((times) => times + 1);
          }}
        />
      )}
      {stepSheetsClosed > 0 && <TapShield key={stepSheetsClosed} />}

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

      <RestGymLock
        rest={restLocked ? rest : null}
        next={nextUpText(training)}
        onUnlock={() => {
          setRestUnlocked(true);
        }}
      />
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
