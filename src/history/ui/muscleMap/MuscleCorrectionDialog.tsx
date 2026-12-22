import { useId, useRef, useState, type FormEvent, type Ref } from "react";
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
import type { ExerciseCorrections } from "./useExerciseCorrections";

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

/**
 * The one dialog to correct muscles (muscle-map D11), with two views: the session's exercises and
 * the sheet of one. A sheet opened from the list goes back to it, on that exercise's ✎; one opened
 * from the map closes. Each view is a Modal of its own, so it is announced by its title and starts
 * at the top; at the end of the page, so the tab bar never covers it (as HelpDialog).
 */
export function MuscleCorrectionDialog({
  view,
  exercises,
  resolve,
  corrections,
  onView,
}: MuscleCorrectionDialogProps) {
  if (view.kind === "list") {
    return createPortal(
      <SessionExercises
        focus={view.focus}
        exercises={exercises}
        resolve={resolve}
        onEdit={(name) => {
          onView({ kind: "sheet", name, from: "list" });
        }}
        onClose={() => {
          onView(null);
        }}
      />,
      document.body,
    );
  }
  const { name, from } = view;
  const leave = () => {
    onView(from === "list" ? { kind: "list", focus: muscleKey(name) } : null);
  };
  return createPortal(
    <MuscleSheet
      name={name}
      muscles={resolve(name)}
      fromList={from === "list"}
      onSave={(muscles) => {
        corrections.save(name, muscles);
        leave();
      }}
      onUseDetected={() => {
        corrections.restoreDetected(name);
        leave();
      }}
      onLeave={leave}
    />,
    document.body,
  );
}

const ROLES = ["primary", "secondary"] as const;

interface SessionExercisesProps {
  focus: string | undefined;
  exercises: readonly ExerciseSets[];
  resolve: (name: string) => ResolvedMuscles | undefined;
  onEdit: (name: string) => void;
  onClose: () => void;
}

/** Every exercise of the session, its muscles and whether they are the user's or guessed (S4). */
function SessionExercises({ focus, exercises, resolve, onEdit, onClose }: SessionExercisesProps) {
  const { t } = useI18n();
  const focusRef = useRef<HTMLButtonElement>(null);
  const editable = exercises.map(({ name }) => muscleKey(name)).filter((key) => key !== "");
  const focused = focus !== undefined && editable.includes(focus) ? focus : editable[0];
  return (
    <Modal
      title={t.musclesReview}
      initialFocus={focusRef}
      onClose={onClose}
      className={styles.scroll}
    >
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
                <span className={styles.source} data-part="source">
                  {muscles === undefined
                    ? t.musclesNotRecognised
                    : muscles.corrected
                      ? t.musclesYours
                      : t.musclesAutomatic}
                </span>
              </div>
              {key !== "" && (
                <EditMusclesButton
                  ref={key === focused ? focusRef : undefined}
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
          ref={focused === undefined ? focusRef : undefined}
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

interface MuscleSheetProps {
  name: string;
  /** What applies now: a correction, the app's guess, or nothing. */
  muscles: ResolvedMuscles | undefined;
  fromList: boolean;
  onSave: (muscles: ExerciseMuscles) => void;
  onUseDetected: () => void;
  onLeave: () => void;
}

/** One exercise's muscles, each marked primary, secondary or no, starting from what applies now. */
function MuscleSheet({
  name,
  muscles,
  fromList,
  onSave,
  onUseDetected,
  onLeave,
}: MuscleSheetProps) {
  const { t } = useI18n();
  const id = useId();
  const firstRef = useRef<HTMLInputElement>(null);
  const [choices, setChoices] = useState(() => choicesOf(muscles));
  const [empty, setEmpty] = useState(false);
  const labels: Record<Choice, string> = { ...t.muscleRoles, none: t.muscleRoleNone };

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

  return (
    <Modal
      title={t.musclesOf(isolate(name))}
      description={t.musclesSheetNote}
      initialFocus={firstRef}
      onClose={onLeave}
      className={styles.scroll}
    >
      <form className={styles.sheet} noValidate onSubmit={save}>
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
                    ref={index === 0 && choices[group] === choice ? firstRef : undefined}
                    type="radio"
                    name={`${id}-${group}`}
                    value={choice}
                    className={styles.mark}
                    checked={choices[group] === choice}
                    onChange={() => {
                      setChoices({ ...choices, [group]: choice });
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
          {empty && (
            <p className={styles.error} role="alert">
              {t.musclesNoneMarked}
            </p>
          )}
          <div className={modalClass.actions}>
            <button type="button" className={modalClass.button} onClick={onLeave}>
              {fromList ? t.back : t.cancel}
            </button>
            <button type="submit" className={`${modalClass.button} ${styles.save}`}>
              {t.musclesSave}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
