import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type Ref,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { isolate } from "../../../i18n/messages/isolate";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import { Modal, modalClass } from "../../../shared/ui/Modal";
import {
  MUSCLE_GROUPS,
  type ExerciseMuscles,
  type MuscleGroupId,
} from "../../domain/muscles/muscleGroups";
import type { ExerciseSets, MuscleRole } from "../../domain/muscles/muscleLoad";
import { muscleKey } from "../../domain/muscles/normalize";
import type { ResolvedMuscles } from "../../domain/muscles/resolveMuscles";
import styles from "./MuscleCorrectionDialog.module.css";
import type { CorrectionsState, ExerciseCorrections } from "./useExerciseCorrections";

interface EditMusclesButtonProps {
  /** The exercise's name, as written. */
  name: string;
  onEdit: () => void;
  ref?: Ref<HTMLButtonElement> | undefined;
}

/** The ✎ next to an exercise, which opens its muscles (muscle-map D11). */
export function EditMusclesButton({ name, onEdit, ref }: EditMusclesButtonProps) {
  const { t } = useI18n();
  return (
    <button
      ref={ref}
      type="button"
      className={styles.pencil}
      aria-label={t.editMuscles(isolate(name))}
      aria-haspopup="dialog"
      onClick={onEdit}
    >
      <span aria-hidden="true">✎</span>
    </button>
  );
}

/** What the dialog shows: the session's exercises, or the sheet of one of them. */
export type CorrectionView =
  /** `focus` is the key of the exercise whose ✎ gets the focus, when coming back from its sheet. */
  { kind: "list"; focus?: string } | { kind: "sheet"; name: string; from: "list" | "map" };

interface MuscleCorrectionDialogProps {
  view: CorrectionView;
  /** The session's exercises, in its order. */
  exercises: readonly ExerciseSets[];
  resolve: (name: string) => ResolvedMuscles | undefined;
  corrections: ExerciseCorrections;
  /** Changes what is shown; null closes the dialog. */
  onView: (view: CorrectionView | null) => void;
}

/** The control the focus starts at in the view shown, which each view sets with `set`. */
interface FocusStart {
  ref: RefObject<HTMLElement | null>;
  set: (control: HTMLElement | null) => void;
}

/**
 * The one dialog to correct muscles (muscle-map D11), with two views: the session's exercises and
 * the sheet of one. A sheet opened from the list goes back to it, on that exercise's ✎; one opened
 * from the map closes. Each view is a Modal of its own, so it is announced by its title and starts
 * at the top; at the end of the page, so the tab bar never covers it (as HelpDialog). That is
 * outside what the App blocks while the account's session ends, so it is blocked here (D12 f), and
 * stays as it was in case the session does not end.
 */
export function MuscleCorrectionDialog({
  view,
  exercises,
  resolve,
  corrections,
  onView,
}: MuscleCorrectionDialogProps) {
  const { blocked } = corrections;
  const rootRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLElement>(null);
  const setStart = useCallback((control: HTMLElement | null) => {
    startRef.current = control;
  }, []);
  const start: FocusStart = { ref: startRef, set: setStart };
  const wasBlocked = useRef(false);
  /** What had the focus when the dialog was blocked, which the browser takes it from. */
  const focusedBefore = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (blocked) {
      wasBlocked.current = true;
      focusedBefore.current = document.activeElement;
      return;
    }
    if (!wasBlocked.current) return;
    wasBlocked.current = false;
    const focused = focusedBefore.current;
    focusedBefore.current = null;
    // The corrections may have arrived or failed meanwhile, which replaces the sheet's content.
    if (focused instanceof HTMLElement && rootRef.current?.contains(focused)) focused.focus();
    else startRef.current?.focus();
  }, [blocked]);

  // Escape is heard by the whole page, so the shell still asks to close while it is blocked.
  const show = (next: CorrectionView | null) => {
    if (!blocked) onView(next);
  };

  const content = () => {
    if (view.kind === "list") {
      return (
        <SessionExercises
          focus={view.focus}
          start={start}
          exercises={exercises}
          resolve={resolve}
          state={corrections.state}
          onRetry={corrections.retry}
          onEdit={(name) => {
            show({ kind: "sheet", name, from: "list" });
          }}
          onClose={() => {
            show(null);
          }}
        />
      );
    }
    const { name, from } = view;
    const leave = () => {
      show(from === "list" ? { kind: "list", focus: muscleKey(name) } : null);
    };
    return (
      <MuscleSheet
        name={name}
        start={start}
        muscles={resolve(name)}
        state={corrections.state}
        fromList={from === "list"}
        onRetry={corrections.retry}
        onSave={(muscles) => {
          corrections.save(name, muscles);
          leave();
        }}
        onUseDetected={() => {
          corrections.restoreDetected(name);
          leave();
        }}
        onLeave={leave}
      />
    );
  };

  return createPortal(
    <div ref={rootRef} inert={blocked}>
      {content()}
    </div>,
    document.body,
  );
}

const ROLES = ["primary", "secondary"] as const;

interface SessionExercisesProps {
  focus: string | undefined;
  start: FocusStart;
  exercises: readonly ExerciseSets[];
  resolve: (name: string) => ResolvedMuscles | undefined;
  /** How far the corrections, and so `resolve`, are known (D12 a). */
  state: CorrectionsState;
  /** Reads the corrections again after a failed read. */
  onRetry: () => void;
  onEdit: (name: string) => void;
  onClose: () => void;
}

/**
 * Every exercise of the session, its muscles and whether they are the user's or guessed (S4). Until
 * the corrections are read it says so instead, as a guess could hide a stored one (D12 a).
 */
function SessionExercises({
  focus,
  start,
  exercises,
  resolve,
  state,
  onRetry,
  onEdit,
  onClose,
}: SessionExercisesProps) {
  const { t } = useI18n();
  const unread = state === "loading" || state === "failed";
  const editable = exercises.map(({ name }) => muscleKey(name)).filter((key) => key !== "");
  const focused = focus !== undefined && editable.includes(focus) ? focus : editable[0];
  return (
    <Modal
      title={t.musclesReview}
      initialFocus={start.ref}
      onClose={onClose}
      className={styles.scroll}
    >
      {state === "loading" && (
        <p className={modalClass.message} role="status">
          {t.musclesLoading}
        </p>
      )}
      {state === "failed" && (
        <div className={styles.unread}>
          <p className={styles.error} role="alert">
            {t.musclesListLoadFailed}
          </p>
          <button
            type="button"
            className={modalClass.button}
            onClick={() => {
              onRetry();
              // This button goes with the failure.
              start.ref.current?.focus();
            }}
          >
            {t.tryAgain}
          </button>
        </div>
      )}
      <ul className={styles.exercises}>
        {exercises.map(({ name }) => {
          const key = muscleKey(name);
          const muscles = resolve(name);
          return (
            <li key={key} className={styles.exercise}>
              <div className={styles.exerciseText}>
                <bdi className={styles.name} data-part="name">
                  {name}
                </bdi>
                {muscles &&
                  ROLES.filter((role) => muscles[role].length > 0).map((role) => (
                    <span key={role} data-part={role}>
                      {t.muscleRoles[role]}:{" "}
                      {MUSCLE_GROUPS.filter((group) => muscles[role].includes(group))
                        .map((group) => t.muscleGroups[group])
                        .join(", ")}
                    </span>
                  ))}
                {!unread && (
                  <span className={styles.source} data-part="source">
                    {muscles === undefined
                      ? t.musclesNotRecognised
                      : muscles.corrected
                        ? t.musclesYours
                        : t.musclesAutomatic}
                  </span>
                )}
              </div>
              {key !== "" && (
                <EditMusclesButton
                  ref={key === focused ? start.set : undefined}
                  name={name}
                  onEdit={() => {
                    onEdit(name);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      <div className={`${modalClass.actions} ${styles.actions}`}>
        <button
          ref={focused === undefined ? start.set : undefined}
          type="button"
          className={modalClass.button}
          onClick={onClose}
        >
          {t.muscleClose}
        </button>
      </div>
    </Modal>
  );
}

type Choice = MuscleRole | "none";
const CHOICES: readonly Choice[] = [...ROLES, "none"];

const choicesOf = (muscles: ExerciseMuscles | undefined) =>
  Object.fromEntries(
    MUSCLE_GROUPS.map((group) => [
      group,
      ROLES.find((role) => muscles?.[role].includes(group)) ?? "none",
    ]),
  ) as Record<MuscleGroupId, Choice>;

interface UnreadSheetProps {
  name: string;
  start: FocusStart;
  failed: boolean;
  fromList: boolean;
  onRetry: () => void;
  onLeave: () => void;
}

/** The sheet while the corrections are not read (D12 a): it says so, and there is nothing to save. */
function UnreadSheet({ name, start, failed, fromList, onRetry, onLeave }: UnreadSheetProps) {
  const { t } = useI18n();
  const messageId = useId();
  return (
    <Modal
      title={t.musclesOf(isolate(name))}
      initialFocus={start.ref}
      onClose={onLeave}
      className={styles.scroll}
    >
      <p
        id={messageId}
        className={failed ? styles.error : modalClass.message}
        role={failed ? "alert" : "status"}
      >
        {failed ? t.musclesLoadFailed : t.musclesLoading}
      </p>
      <div className={modalClass.actions}>
        <button
          ref={failed ? undefined : start.set}
          type="button"
          className={modalClass.button}
          aria-describedby={failed ? undefined : messageId}
          onClick={onLeave}
        >
          {fromList ? t.back : t.cancel}
        </button>
        {failed && (
          <button
            ref={start.set}
            type="button"
            className={`${modalClass.button} ${styles.save}`}
            onClick={onRetry}
          >
            {t.tryAgain}
          </button>
        )}
      </div>
    </Modal>
  );
}

interface MuscleSheetProps {
  name: string;
  start: FocusStart;
  /** What applies now: a correction, the app's guess, or nothing. */
  muscles: ResolvedMuscles | undefined;
  /** How far the corrections, and so `muscles`, are known (D12 a). */
  state: CorrectionsState;
  fromList: boolean;
  /** Reads the corrections again after a failed read. */
  onRetry: () => void;
  onSave: (muscles: ExerciseMuscles) => void;
  onUseDetected: () => void;
  onLeave: () => void;
}

/**
 * One exercise's muscles, each marked primary, secondary or no. A choice the user has not touched
 * is what applies now, and follows it while the sheet is open; one touched stays, and the sheet
 * says when saving would replace a change that arrived meanwhile (D12 a). Until the corrections
 * are read there is nothing to choose, as the guess could hide a stored one.
 */
function MuscleSheet({
  name,
  start,
  muscles,
  state,
  fromList,
  onRetry,
  onSave,
  onUseDetected,
  onLeave,
}: MuscleSheetProps) {
  const { t } = useI18n();
  const id = useId();
  const [touched, setTouched] = useState<Partial<Record<MuscleGroupId, Choice>>>({});
  /** What applied when the first choice was touched. */
  const [touchedOver, setTouchedOver] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const labels: Record<Choice, string> = { ...t.muscleRoles, none: t.muscleRoleNone };

  const applied = choicesOf(muscles);
  const choices = { ...applied, ...touched };
  const changedMeanwhile = touchedOver !== null && touchedOver !== JSON.stringify(applied);
  /** This device knows of no correction, but the server was not asked. */
  const unchecked = state === "cached" && !muscles?.corrected;

  const save = (event: FormEvent) => {
    event.preventDefault();
    const chosen = (role: MuscleRole) => MUSCLE_GROUPS.filter((group) => choices[group] === role);
    const next = { primary: chosen("primary"), secondary: chosen("secondary") };
    // A correction needs a muscle (D8): with none, going back to the guess is the other button.
    if (next.primary.length + next.secondary.length === 0) {
      setEmpty(true);
      return;
    }
    onSave(next);
  };

  if (state === "loading" || state === "failed") {
    // Keyed, so each is announced and gives the focus on its own, as each view of the dialog.
    return (
      <UnreadSheet
        key={state}
        name={name}
        start={start}
        failed={state === "failed"}
        fromList={fromList}
        onRetry={onRetry}
        onLeave={onLeave}
      />
    );
  }

  return (
    <Modal
      title={t.musclesOf(isolate(name))}
      description={t.musclesSheetNote}
      initialFocus={start.ref}
      onClose={onLeave}
      className={styles.scroll}
    >
      <form className={styles.sheet} noValidate onSubmit={save}>
        {unchecked && (
          <p id={`${id}-unchecked`} className={styles.notice}>
            {t.musclesUnchecked}
          </p>
        )}
        {muscles?.corrected && (
          <button
            type="button"
            className={`${modalClass.button} ${styles.detected}`}
            onClick={onUseDetected}
          >
            {t.musclesUseDetected}
          </button>
        )}
        {MUSCLE_GROUPS.map((group, index) => (
          <fieldset key={group} className={styles.group}>
            <legend className={styles.legend}>{t.muscleGroups[group]}</legend>
            <div className={styles.choices}>
              {CHOICES.map((choice) => (
                <label key={choice} className={styles.choice}>
                  <input
                    ref={index === 0 && choices[group] === choice ? start.set : undefined}
                    type="radio"
                    name={`${id}-${group}`}
                    value={choice}
                    className={styles.mark}
                    checked={choices[group] === choice}
                    onChange={() => {
                      setTouched({ ...touched, [group]: choice });
                      setTouchedOver(touchedOver ?? JSON.stringify(applied));
                      setEmpty(false);
                    }}
                  />
                  {labels[choice]}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <div className={styles.actions}>
          {changedMeanwhile && (
            <p className={styles.notice} role="alert">
              {t.musclesChangedMeanwhile}
            </p>
          )}
          {empty && (
            <p className={styles.error} role="alert">
              {t.musclesNoneMarked}
            </p>
          )}
          <div className={modalClass.actions}>
            <button type="button" className={modalClass.button} onClick={onLeave}>
              {fromList ? t.back : t.cancel}
            </button>
            <button
              type="submit"
              className={`${modalClass.button} ${styles.save}`}
              aria-describedby={unchecked ? `${id}-unchecked` : undefined}
            >
              {t.musclesSave}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
