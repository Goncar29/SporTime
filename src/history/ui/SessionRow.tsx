import { isolate } from "../../i18n/messages/isolate";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { formatClock } from "../../timer/domain/format";
import { MARK_KINDS } from "../../workouts/domain/workout";
import { isRoutineSession, type HistoryEntry } from "../domain/historyEntry";
import styles from "./SessionRow.module.css";

interface SessionRowProps {
  entry: HistoryEntry;
  /** When it finished, already written: the date and time in Sessions, the time in the calendar. */
  when: string;
  /**
   * Opens the session's detail (history-session-edit T3, S4); with it the row is a button, named
   * by the session and `when`. Without it the row is only listed.
   */
  onOpen?: (() => void) | undefined;
  /**
   * Asks to delete the session; without it the row has no delete button (calendar T3, S3).
   * Pass it only with a `when` that names the day too: the button is labelled from `when`, so a
   * time alone (as in the calendar) would say which session to delete without its day.
   */
  onRemove?: (() => void) | undefined;
  /** Where the row sits: on the page (the default, Sessions) or on a surface (the calendar), on the ground. */
  variant?: "page" | "surface" | undefined;
}

/**
 * One finished session as History lists it, in Sessions and under the calendar (calendar T3, S3):
 * the routine's name or the timer's mode, how long it was active, when, and what was logged.
 * Tapping it opens its detail; the delete button beside it only deletes.
 */
export function SessionRow({ entry, when, onOpen, onRemove, variant = "page" }: SessionRowProps) {
  const { t } = useI18n();
  const routine = isRoutineSession(entry);
  const markKind = routine ? undefined : MARK_KINDS[entry.config.mode];
  const name = routine ? entry.routine : t.modes[entry.config.mode].label;
  const content = (
    <>
      <span className={styles.mode}>{routine ? <bdi>{entry.routine}</bdi> : name}</span>
      <span className={styles.time}>{formatClock(entry.activeMs)}</span>
      <span className={styles.detail}>{when}</span>
      {routine && (
        <span className={styles.detail}>
          {t.routineSessionSummary(
            entry.exercises.length,
            entry.exercises.reduce((total, { sets }) => total + sets.length, 0),
          )}
        </span>
      )}
      {!routine && markKind && (
        <span className={styles.detail}>{t[markKind].count(entry.marks)}</span>
      )}
    </>
  );
  return (
    <li className={variant === "surface" ? `${styles.item} ${styles.onSurface}` : styles.item}>
      {onOpen ? (
        <button
          type="button"
          className={`${styles.summary} ${styles.open}`}
          aria-label={t.openSession(routine ? isolate(name) : name, when)}
          onClick={onOpen}
        >
          {content}
        </button>
      ) : (
        <div className={styles.summary}>{content}</div>
      )}
      {onRemove && (
        <button className={styles.remove} aria-label={t.deleteSession(when)} onClick={onRemove}>
          ×
        </button>
      )}
    </li>
  );
}
