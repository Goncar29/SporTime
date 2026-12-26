import { isolate } from "../../../i18n/messages/isolate";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import routineStyles from "../../../routines/ui/RoutineView.module.css";
import { storeFailureReason } from "../../../shared/ui/storeFailure";
import styles from "../muscleMap/UnsavedMuscles.module.css";
import type { UnsavedSetting } from "../useExerciseSettings";

export interface UnsavedSettingsProps {
  unsaved: readonly UnsavedSetting[];
  /** The exercise's name where this is shown; undefined for one that is not shown there. */
  nameOf: (key: string) => string | undefined;
  /** One notice for all those with no name; without it, they are not told here. */
  others?: ((count: number) => string) | undefined;
  onDismiss: (key: string) => void;
  /** Called after a notice went, with its button, so the focus goes to what stays. */
  onDismissed: () => void;
}

interface NoticeTexts {
  /** What was not saved, by the exercise's name, and what its button is called. */
  unsaved: (name: string) => string;
  dismiss: (name: string) => string;
  /** What the button of the notice for all the rest is called. */
  dismissOthers: string;
}

/** The changes to exercises' settings that were not saved, until each is dismissed (D12 e). */
export function UnsavedSettings({
  unsaved,
  nameOf,
  others: othersText,
  onDismiss,
  onDismissed,
  texts,
}: UnsavedSettingsProps & { texts: NoticeTexts }) {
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
    const said = texts.unsaved(isolate(name));
    notices.push({
      keys: [key],
      text: reason === null ? said : `${said} ${reason}`,
      dismiss: texts.dismiss(isolate(name)),
    });
  }
  if (others.length > 0 && othersText !== undefined) {
    notices.push({
      keys: others,
      text: othersText(others.length),
      dismiss: texts.dismissOthers,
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
