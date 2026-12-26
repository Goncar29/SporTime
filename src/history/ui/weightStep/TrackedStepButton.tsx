import { isolate } from "../../../i18n/messages/isolate";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import { pencilClass, useTrackedButton, type TrackedButton } from "../muscleMap/ExerciseMuscles";
import styles from "./TrackedStepButton.module.css";

interface TrackedStepButtonProps extends TrackedButton {
  /** The exercise's name, as written. */
  name: string;
  onEdit: () => void;
}

/**
 * The button beside an exercise's ✎ that opens its weight step (next-weight D11): the same size,
 * with a dumbbell so the two are told apart.
 */
export function TrackedStepButton({ name, onEdit, ...tracked }: TrackedStepButtonProps) {
  const { t } = useI18n();
  const ref = useTrackedButton(tracked);
  return (
    <button
      ref={ref}
      type="button"
      className={pencilClass}
      aria-label={t.editWeightStep(isolate(name))}
      aria-haspopup="dialog"
      onClick={onEdit}
    >
      <svg
        className={styles.icon}
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M8 12h8M8 6v12M16 6v12M4.5 8.5v7M19.5 8.5v7" />
      </svg>
    </button>
  );
}
