import { useId } from "react";
import type { NextWeight } from "../../history/domain/nextWeight";
import type { LoggedSet } from "../../history/domain/routineSession";
import { useI18n } from "../../i18n/ui/I18nProvider";
import styles from "./NextWeightNotice.module.css";

interface NextWeightNoticeProps {
  next: NextWeight;
  /** The user's steps are not read, so theirs may be another one (next-weight D8). */
  stepsUnread: boolean;
  /** Writes a set, or only its weight, as the rest of the screen does. */
  formatSet: (set: LoggedSet) => string;
  onUse: () => void;
}

/**
 * Suggests going up in weight (next-weight S4): why, the step used, and a button that fills the set
 * in. Nothing changes until it is pressed.
 */
export function NextWeightNotice({ next, stepsUnread, formatSet, onUse }: NextWeightNoticeProps) {
  const { t } = useI18n();
  const reasonId = useId();
  const { reached, set, step } = next;
  const formatWeight = (weight: number) => formatSet({ weight, weightUnit: set.weightUnit });
  const source = step.own ? "own" : stepsUnread ? "unread" : "default";
  return (
    <div className={styles.notice}>
      <p id={reasonId} className={styles.reason}>
        {t.nextWeight(reached.reps, formatWeight(reached.weight), formatWeight(set.weight))}
      </p>
      <div className={styles.row}>
        <button type="button" className={styles.use} aria-describedby={reasonId} onClick={onUse}>
          {t.useNextWeight(formatSet(set))}
        </button>
        <p className={source === "unread" ? `${styles.step} ${styles.unread}` : styles.step}>
          {t.weightStepInUse(formatWeight(step.step), source)}
        </p>
      </div>
    </div>
  );
}
