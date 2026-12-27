import { useId, useState, type FormEvent } from "react";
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
import {
  SettingDialog,
  sheetClass,
  UnreadSheet,
  type FocusStart,
} from "../exerciseSettings/SettingSheet";
import { EditMusclesButton, ExerciseItem, exerciseListClass, ROLES } from "./ExerciseMuscles";
import styles from "./MuscleCorrectionDialog.module.css";
import type { CorrectionsState, ExerciseCorrections } from "./useExerciseCorrections";

/**
 * What the dialog shows: the exercises of a session or a week, or the sheet of one, opened from
 * that list or from a ✎ on the page: the map, My exercises or the routine editor (D13).
 */
export type CorrectionView =
  /** `focus` is the key of the exercise whose ✎ gets the focus, when coming back from its sheet. */
  { kind: "list"; focus?: string } | { kind: "sheet"; name: string; from: "list" | "page" };

interface MuscleCorrectionDialogProps {
  view: CorrectionView;
  /** Titles the list of `exercises`, by where they come from; without them there is no list. */
  listTitle?: string;
  /** The session's or the week's exercises, in its order. */
  exercises?: readonly ExerciseSets[];
  resolve: (name: string) => ResolvedMuscles | undefined;
  corrections: ExerciseCorrections;
  /** Changes what is shown; null closes the dialog. */
  onView: (view: CorrectionView | null) => void;
}

/**
 * The one dialog to correct muscles (muscle-map D11), with two views: the exercises of a session
 * or a week, and the sheet of one. A sheet opened from the list goes back to it, on that
 * exercise's ✎; one opened from the page closes. Each view is a Modal of its own, so it is
 * announced by its title and starts at the top.
 */
export function MuscleCorrectionDialog({
  view,
  listTitle = "",
  exercises = [],
  resolve,
  corrections,
  onView,
}: MuscleCorrectionDialogProps) {
  const { blocked } = corrections;
  // Escape is heard by the whole page, so the shell still asks to close while it is blocked.
  const show = (next: CorrectionView | null) => {
    if (!blocked) onView(next);
  };

  const content = (start: FocusStart) => {
    if (view.kind === "list") {
      return (
        <ExerciseList
          title={listTitle}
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

  return <SettingDialog blocked={blocked}>{content}</SettingDialog>;
}

interface ExerciseListProps {
  title: string;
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
 * Every exercise of the session or the week, its muscles and whether they are the user's or guessed (S4). Until
 * the corrections are read it says so instead, as a guess could hide a stored one (D12 a).
 */
function ExerciseList({
  title,
  focus,
  start,
  exercises,
  resolve,
  state,
  onRetry,
  onEdit,
  onClose,
}: ExerciseListProps) {
  const { t } = useI18n();
  const unread = state === "loading" || state === "failed";
  const editable = exercises.map(({ name }) => muscleKey(name)).filter((key) => key !== "");
  const focused = focus !== undefined && editable.includes(focus) ? focus : editable[0];
  return (
    <Modal title={title} initialFocus={start.ref} onClose={onClose} className={sheetClass.scroll}>
      {state === "loading" && (
        <p className={modalClass.message} role="status">
          {t.musclesLoading}
        </p>
      )}
      {state === "failed" && (
        <div className={styles.unread}>
          <p className={sheetClass.error} role="alert">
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
      <ul className={exerciseListClass}>
        {exercises.map(({ name }) => {
          const key = muscleKey(name);
          return (
            <ExerciseItem key={key} name={name} muscles={resolve(name)} unread={unread}>
              {key !== "" && (
                <EditMusclesButton
                  ref={key === focused ? start.set : undefined}
                  name={name}
                  onEdit={() => {
                    onEdit(name);
                  }}
                />
              )}
            </ExerciseItem>
          );
        })}
      </ul>
      <div className={`${modalClass.actions} ${sheetClass.actions}`}>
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
        title={t.musclesOf(isolate(name))}
        start={start}
        failed={state === "failed"}
        texts={{ loading: t.musclesLoading, failed: t.musclesLoadFailed }}
        leaveLabel={fromList ? t.back : t.cancel}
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
      className={sheetClass.scroll}
    >
      <form className={sheetClass.sheet} noValidate onSubmit={save}>
        {unchecked && (
          <p id={`${id}-unchecked`} className={sheetClass.notice}>
            {t.musclesUnchecked}
          </p>
        )}
        {muscles?.corrected && (
          <button
            type="button"
            className={`${modalClass.button} ${sheetClass.restore}`}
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
        <div className={sheetClass.actions}>
          {changedMeanwhile && (
            <p className={sheetClass.notice} role="alert">
              {t.musclesChangedMeanwhile}
            </p>
          )}
          {empty && (
            <p className={sheetClass.error} role="alert">
              {t.musclesNoneMarked}
            </p>
          )}
          <div className={modalClass.actions}>
            <button type="button" className={modalClass.button} onClick={onLeave}>
              {fromList ? t.back : t.cancel}
            </button>
            <button
              type="submit"
              className={`${modalClass.button} ${sheetClass.save}`}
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
