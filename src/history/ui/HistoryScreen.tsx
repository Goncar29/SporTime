import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { StoreFailureKind } from "../../shared/domain/storeFailure";
import { reportStoreFailure, storeFailureMessage } from "../../shared/ui/storeFailure";
import { useLiveList } from "../../shared/ui/useLiveList";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { formatClock } from "../../timer/domain/format";
import { MARK_KINDS } from "../../workouts/domain/workout";
import { HISTORY_WINDOW, type HistoryLog } from "../application/ports";
import { loadedSince } from "../domain/calendar";
import { isRoutineSession, type HistoryEntry } from "../domain/historyEntry";
import { streakEdge, trainedExercises, weekStart, weeklyStreak } from "../domain/progress";
import { allRecords } from "../domain/records";
import styles from "./HistoryScreen.module.css";
import { PersonalRecords } from "./PersonalRecords";
import { ProgressChart } from "./ProgressChart";
import { TrainingCalendar } from "./TrainingCalendar";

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

const HISTORY_VIEWS = ["sessions", "calendar", "progress"] as const;
type HistoryView = (typeof HISTORY_VIEWS)[number];

/** About five years: past it the streak shows as "N+" rather than counting on. */
const MAX_COUNTED_WEEKS = 260;

interface CountedStreak {
  /** The start of the first loaded week of the streak, which the count went back from. */
  edge: number;
  /** Weeks with a session before `edge`, in a row. */
  extra: number;
  /** Whether there may be more: the count failed, was not possible offline, or hit the cap. */
  atLeast: boolean;
}

/**
 * Weeks in a row before `edge`, counted one by one on the server until one has no session (T13,
 * S15): about one read per week, and only when the streak reaches the oldest loaded session.
 */
function useCountedStreak(log: HistoryLog, edge: number | null): CountedStreak | null {
  const [counted, setCounted] = useState<CountedStreak | null>(null);
  useEffect(() => {
    if (edge === null) return;
    let stopped = false;
    const settle = (extra: number, atLeast: boolean) => {
      if (!stopped) setCounted({ edge, extra, atLeast });
    };
    void (async () => {
      let extra = 0;
      // Offline the count could only fail, perhaps after a long wait.
      if (!navigator.onLine) return settle(0, true);
      try {
        while (extra < MAX_COUNTED_WEEKS) {
          const sessions = await log.countFinishedBetween(
            weekStart(edge, -(extra + 1)),
            weekStart(edge, -extra),
          );
          if (stopped) return;
          if (sessions === 0) return settle(extra, false);
          extra++;
        }
        settle(extra, true);
      } catch (error) {
        console.warn("The weekly streak could not be counted past the loaded sessions:", error);
        settle(extra, true);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [log, edge]);
  return counted !== null && counted.edge === edge ? counted : null;
}

export function HistoryScreen({ log, now, saveFailure = null }: HistoryScreenProps) {
  const { t, language } = useI18n();
  const { items, failed, failure } = useLiveList(log.subscribe, "Loading the history");
  const dates = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });
  const [pending, setPending] = useState<HistoryEntry | null>(null);
  const [removeFailure, setRemoveFailure] = useState<StoreFailureKind | null>(null);
  // The sessions first; the calendar, the chart and the records one tap away (S5, calendar S1).
  const [view, setView] = useState<HistoryView>("sessions");
  const viewLabels: Record<HistoryView, string> = {
    sessions: t.sessions,
    calendar: t.calendar,
    progress: t.progress,
  };
  // Without sessions there is no switch, so come back to them for when they return (R3-003).
  if (items?.length === 0 && view !== "sessions") setView("sessions");

  const remove = (entry: HistoryEntry) => {
    setPending(null);
    setRemoveFailure(null);
    log.remove(entry.id).catch((error: unknown) => {
      setRemoveFailure(reportStoreFailure("Deleting a finished session", error));
    });
  };

  const time = now();
  const loadedStreak = items ? weeklyStreak(items, time) : 0;
  const full = items !== null && items.length >= HISTORY_WINDOW;
  const counted = useCountedStreak(log, items ? streakEdge(items, time, full) : null);
  const streak = loadedStreak + (counted?.extra ?? 0);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.history}</h1>
      </header>

      {streak > 0 && (
        <p className={styles.streak}>
          {counted?.atLeast ? t.weeklyStreakAtLeast(streak) : t.weeklyStreak(streak)}
        </p>
      )}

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

      {items && items.length > 0 && (
        <div className={styles.views} role="group" aria-label={t.historyView}>
          {HISTORY_VIEWS.map((option) => (
            <button
              key={option}
              className={styles.view}
              aria-pressed={option === view}
              onClick={() => {
                setView(option);
              }}
            >
              {viewLabels[option]}
            </button>
          ))}
        </div>
      )}

      {items && items.length > 0 && view === "calendar" && (
        <TrainingCalendar entries={items} now={time} since={loadedSince(items, full)} />
      )}

      {items && view === "progress" && (
        <ProgressChart entries={items} fromLast={full ? HISTORY_WINDOW : undefined} />
      )}

      {items && view === "progress" && (
        <PersonalRecords entries={items} fromLast={full ? HISTORY_WINDOW : undefined} />
      )}

      {items &&
        view === "progress" &&
        trainedExercises(items).length === 0 &&
        allRecords(items).length === 0 && <p className={styles.empty}>{t.progressEmpty}</p>}

      {items && items.length > 0 && view === "sessions" && (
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
