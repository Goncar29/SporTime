import {
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { isolate } from "../../../i18n/messages/isolate";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import { MUSCLE_GROUPS } from "../../domain/muscles/muscleGroups";
import { muscleKey } from "../../domain/muscles/normalize";
import type { ResolvedMuscles } from "../../domain/muscles/resolveMuscles";
import styles from "./ExerciseMuscles.module.css";
import type { CorrectionsState } from "./useExerciseCorrections";

/** An exercise's name, muscles and ✎, the same wherever they are shown (muscle-map D11, D13). */

export const ROLES = ["primary", "secondary"] as const;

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

/** The look of a ✎, for another button beside it. */
export const pencilClass = styles.pencil;

export interface TrackedButton {
  /** What this button is kept by in `buttons`, while it is shown. */
  id: string;
  buttons: Map<string, HTMLButtonElement>;
  /** Called when this button goes while it has the focus, just before it does. */
  onLost: () => void;
}

/**
 * For a button that correcting its exercise may take away, now or once the store repaints: the
 * focus then goes where `onLost` puts it, never to the top of the page.
 */
export function useTrackedButton({
  id,
  buttons,
  onLost,
}: TrackedButton): RefObject<HTMLButtonElement | null> {
  const ref = useRef<HTMLButtonElement>(null);
  const onLostRef = useRef(onLost);
  useLayoutEffect(() => {
    onLostRef.current = onLost;
  });
  useLayoutEffect(() => {
    const button = ref.current;
    if (button === null) return undefined;
    buttons.set(id, button);
    return () => {
      if (buttons.get(id) === button) buttons.delete(id);
      if (document.activeElement === button) onLostRef.current();
    };
  }, [buttons, id]);
  return ref;
}

interface TrackedPencilProps extends TrackedButton {
  name: string;
  onEdit: () => void;
}

/** A ✎ that correcting its exercise may take away. */
export function TrackedPencil({ name, onEdit, ...tracked }: TrackedPencilProps) {
  const ref = useTrackedButton(tracked);
  return <EditMusclesButton ref={ref} name={name} onEdit={onEdit} />;
}

interface MusclesTextProps {
  /** What applies now: a correction, the app's guess, or nothing. */
  muscles: ResolvedMuscles | undefined;
  /** The corrections are not read, so where the muscles come from is not known (D12 a). */
  unread: boolean;
}

/** An exercise's muscles by role, and whether they are the user's, guessed or not known. */
export function MusclesText({ muscles, unread }: MusclesTextProps) {
  const { t } = useI18n();
  return (
    <>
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
    </>
  );
}

interface MusclesLineProps {
  /** Tells this line from the others, for `onEdit` and `buttonRef`. */
  id: string;
  /** The exercise's name as it is being typed. */
  name: string;
  /** Tells the muscles that apply now to a name; the same function until the corrections change. */
  resolve: (name: string) => ResolvedMuscles | undefined;
  /** How far the corrections, and so `resolve`, are known (D12 a). */
  state: CorrectionsState;
  onEdit: (name: string, id: string) => void;
  /** Given its ✎ while it is shown. */
  buttonRef: (id: string, button: HTMLButtonElement | null) => void;
}

/**
 * The muscles of the exercise being named, and its ✎ (muscle-map D13): it follows the name as it is
 * typed, and is absent while there is none. Until the corrections are read, a name the app does not
 * know says so instead of being told as not recognised.
 *
 * Drawn again only when its own exercise changes, as each key typed draws the whole editor, which
 * may have 150: so what it is given must stay the same function between renders.
 */
export const MusclesLine = memo(function MusclesLine({
  id,
  name: typed,
  resolve,
  state,
  onEdit,
  buttonRef,
}: MusclesLineProps) {
  const { t } = useI18n();
  const ref = useCallback(
    (button: HTMLButtonElement | null) => {
      buttonRef(id, button);
    },
    [buttonRef, id],
  );
  const name = typed.trim();
  if (name === "") return null;
  const muscles = resolve(name);
  const unread = state === "loading" || state === "failed";
  return (
    <div className={styles.line}>
      <div className={styles.lineText}>
        {unread && muscles === undefined ? (
          <span className={styles.source} data-part="source">
            {state === "loading" ? t.musclesLoading : t.musclesLoadFailed}
          </span>
        ) : (
          <MusclesText muscles={muscles} unread={unread} />
        )}
      </div>
      {muscleKey(name) !== "" && (
        <EditMusclesButton
          ref={ref}
          name={name}
          onEdit={() => {
            onEdit(name, id);
          }}
        />
      )}
    </div>
  );
});

/** A list of `ExerciseItem`, one under the other. */
export const exerciseListClass = styles.exercises;

interface ExerciseItemProps extends MusclesTextProps {
  name: string;
  /** Said after its muscles. */
  note?: string | undefined;
  /** Its ✎, if it can be corrected. */
  children?: ReactNode;
}

/** An exercise in a list of them: its name, its muscles and its ✎. */
export function ExerciseItem({ name, muscles, unread, note, children }: ExerciseItemProps) {
  return (
    <li className={styles.exercise}>
      <div className={styles.exerciseText}>
        <bdi className={styles.name} data-part="name">
          {name}
        </bdi>
        <MusclesText muscles={muscles} unread={unread} />
        {note !== undefined && <span data-part="note">{note}</span>}
      </div>
      {children}
    </li>
  );
}
