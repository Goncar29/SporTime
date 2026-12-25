import { isolate } from "../../../i18n/messages/isolate";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import routineStyles from "../../../routines/ui/RoutineView.module.css";
import { storeFailureReason } from "../../../shared/ui/storeFailure";
import styles from "./UnsavedMuscles.module.css";
import type { UnsavedCorrection } from "./useExerciseCorrections";

interface UnsavedMusclesProps {
  unsaved: readonly UnsavedCorrection[];
  /** The exercise's name where this is shown; undefined for one that is not shown there. */
  nameOf: (key: string) => string | undefined;
  /** One notice for all those with no name; without it, they are not told here. */
  others?: ((count: number) => string) | undefined;
  onDismiss: (key: string) => void;
  /** Called after a notice went, with its button, so the focus goes to what stays. */
  onDismissed: () => void;
}

/** The changes to exercises' muscles that were not saved, until each is dismissed (D11, D12 e). */
export function UnsavedMuscles({
  unsaved,
  nameOf,
  others: othersText,
  onDismiss,
  onDismissed,
}: UnsavedMusclesProps) {
  const { t } = useI18n();
  /** One notice for each exercise shown here, one for all the rest. */
  const notices: { keys: string[]; text: string; dismiss: string }[] = [];
  const others: string[] = [];
  for (const { key, kind } of unsaved) {
    const name = nameOf(key);
    if (name === undefined) {
      others.push(key);
      continue;
    }
    // The shared reason for "not found" speaks of a workout, which this is not.
    const reason = kind === undefined || kind === "notFound" ? null : storeFailureReason(t, kind);
    const said = t.musclesUnsaved(isolate(name));
    notices.push({
      keys: [key],
      text: reason === null ? said : `${said} ${reason}`,
      dismiss: t.dismissMusclesUnsaved(isolate(name)),
    });
  }
  if (others.length > 0 && othersText !== undefined) {
    notices.push({
      keys: others,
      text: othersText(others.length),
      dismiss: t.dismissMusclesUnsavedOthers,
    });
  }
  return notices.map(({ keys, text, dismiss }) => (
    <div key={keys[0]} className={styles.notice}>
      <p className={routineStyles.error} role="alert">
        {text}
      </p>
      <button
        type="button"
        className={styles.dismiss}
        aria-label={dismiss}
        onClick={() => {
          keys.forEach((key) => {
            onDismiss(key);
          });
          onDismissed();
        }}
      >
        {t.musclesUnsavedDismiss}
      </button>
    </div>
  ));
}
