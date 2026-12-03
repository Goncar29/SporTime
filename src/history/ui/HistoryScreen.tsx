import { useState } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { StoreFailureKind } from "../../shared/domain/storeFailure";
import { reportStoreFailure, storeFailureMessage } from "../../shared/ui/storeFailure";
import { useLiveList } from "../../shared/ui/useLiveList";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { formatClock } from "../../timer/domain/format";
import { MARK_KINDS } from "../../workouts/domain/workout";
import type { HistoryLog } from "../application/ports";
import { isRoutineSession, type HistoryEntry } from "../domain/historyEntry";
import { weeklyStreak } from "../domain/progress";
import styles from "./HistoryScreen.module.css";
import { ProgressChart } from "./ProgressChart";

interface HistoryScreenProps {
  log: HistoryLog;
  /** The current time, for the weekly streak. */
  now: () => number;
  /**
   * Why the last finished session could not be saved, shown here too, since finishing a routine
   * opens History (JD-A-002); none when it was saved.
   */
  saveFailure?: StoreFailureKind | null;
}

export function HistoryScreen({ log, now, saveFailure = null }: HistoryScreenProps) {
  const { t, language } = useI18n();
  const { items, failed, failure } = useLiveList(log.subscribe, "Loading the history");
  const dates = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });
  const [pending, setPending] = useState<HistoryEntry | null>(null);
  const [removeFailure, setRemoveFailure] = useState<StoreFailureKind | null>(null);

  const remove = (entry: HistoryEntry) => {
    setPending(null);
    setRemoveFailure(null);
    log.remove(entry.id).catch((error: unknown) => {
      setRemoveFailure(reportStoreFailure("Deleting a finished session", error));
    });
  };

  const streak = items ? weeklyStreak(items, now()) : 0;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.history}</h1>
      </header>

      {streak > 0 && <p className={styles.streak}>{t.weeklyStreak(streak)}</p>}

      {saveFailure && (
        <p className={styles.error} role="alert">
          {storeFailureMessage(t, saveFailure, t.sessionSaveFailed)}
        </p>
      )}

      {failed && (
        <p className={styles.error} role="alert">
          {storeFailureMessage(t, failure ?? "unknown", t.loadHistoryFailed)}
        </p>
      )}

      {removeFailure && (
        <p className={styles.error} role="alert">
          {storeFailureMessage(t, removeFailure, t.deleteSessionFailed)}
        </p>
      )}

      {items === null && !failed && <p className={styles.empty}>{t.loading}</p>}

      {items?.length === 0 && !failed && <p className={styles.empty}>{t.historyEmpty}</p>}

      {items && <ProgressChart entries={items} />}

      {items && items.length > 0 && (
        <ul className={styles.list}>
          {items.map((entry) => {
            const routine = isRoutineSession(entry);
            const markKind = routine ? undefined : MARK_KINDS[entry.config.mode];
            return (
              <li key={entry.id} className={styles.item}>
                <span className={styles.mode}>
                  {routine ? <bdi>{entry.routine}</bdi> : t.modes[entry.config.mode].label}
                </span>
                <span className={styles.time}>{formatClock(entry.activeMs)}</span>
                <span className={styles.detail}>{dates.format(entry.finishedAt)}</span>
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
                <button
                  className={styles.remove}
                  aria-label={t.deleteSession(dates.format(entry.finishedAt))}
                  onClick={() => {
                    setPending(entry);
                  }}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {pending && (
        <ConfirmDialog
          title={t.confirmDeleteSession}
          onConfirm={() => {
            remove(pending);
          }}
          onCancel={() => {
            setPending(null);
          }}
        />
      )}
    </main>
  );
}
