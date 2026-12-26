import { useId, useLayoutEffect, useRef, type Ref } from "react";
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
  /** Opens the sheet of the exercise's step (D11), if it can be edited, and what that is called. */
  edit?: { label: string; onEdit: () => void; ref: Ref<HTMLButtonElement> } | undefined;
  /** Called when the notice goes while it has the focus, just before it does. */
  onLost: () => void;
}

/**
 * Suggests going up in weight (next-weight S4): why, the step used, and a button that fills the set
 * in. Nothing changes until it is pressed. The step is itself the button that edits it, as there is
 * no room for another.
 */
export function NextWeightNotice({
  next,
  stepsUnread,
  formatSet,
  onUse,
  edit,
  onLost,
}: NextWeightNoticeProps) {
  const { t } = useI18n();
  const reasonId = useId();
  const { reached, set, step } = next;
  const formatWeight = (weight: number) => formatSet({ weight, weightUnit: set.weightUnit });
  const rootRef = useRef<HTMLDivElement>(null);
  const onLostRef = useRef(onLost);
  useLayoutEffect(() => {
    onLostRef.current = onLost;
  });
  useLayoutEffect(() => {
    const root = rootRef.current;
    return () => {
      if (root?.contains(document.activeElement)) onLostRef.current();
    };
  }, []);
  const source = step.own ? "own" : stepsUnread ? "unread" : "default";
  const stepClass = source === "unread" ? `${styles.step} ${styles.unread}` : styles.step;
  const stepText = t.weightStepInUse(formatWeight(step.step), source);
  return (
    <div ref={rootRef} className={styles.notice}>
      <p id={reasonId} className={styles.reason}>
        {t.nextWeight(reached.reps, formatWeight(reached.weight), formatWeight(set.weight))}
      </p>
      <div className={styles.row}>
        <button type="button" className={styles.use} aria-describedby={reasonId} onClick={onUse}>
          {t.useNextWeight(formatSet(set))}
        </button>
        {edit === undefined ? (
          <p className={stepClass}>{stepText}</p>
        ) : (
          <button
            ref={edit.ref}
            type="button"
            className={`${stepClass} ${styles.edit}`}
            aria-haspopup="dialog"
            onClick={edit.onEdit}
          >
            <span className={styles.pencil} aria-hidden="true">
              ✎
            </span>
            <span>{stepText}</span> <span className={styles.editLabel}>{edit.label}</span>
          </button>
        )}
      </div>
    </div>
  );
}
