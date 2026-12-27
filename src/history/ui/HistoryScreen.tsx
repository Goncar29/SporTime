import { memo, useEffect, useRef, useState } from "react";
import { HelpButton, helpButtonClass } from "../../help/ui/HelpButton";
import { isolate } from "../../i18n/messages/isolate";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { StoreFailureKind } from "../../shared/domain/storeFailure";
import {
  reportStoreFailure,
  storeFailureMessage,
  storeFailureReason,
  whyUnmade,
} from "../../shared/ui/storeFailure";
import { UnmadeEditNotices } from "../../shared/ui/UnmadeEditNotices";
import { useLiveList } from "../../shared/ui/useLiveList";
import { ViewSwitch } from "../../shared/ui/ViewSwitch";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { HISTORY_WINDOW, type HistoryLog } from "../application/ports";
import { loadedSince } from "../domain/calendar";
import type { HistoryEntry } from "../domain/historyEntry";
import type { RoutineSession } from "../domain/routineSession";
import { streakEdge, trainedExercises, weekStart, weeklyStreak } from "../domain/progress";
import { allRecords } from "../domain/records";
import styles from "./HistoryScreen.module.css";
import type { ExerciseCorrections } from "./muscleMap/useExerciseCorrections";
import { WeeklyMuscles } from "./muscleMap/WeeklyMuscles";
import { PersonalRecords } from "./PersonalRecords";
import { ProgressChart } from "./ProgressChart";
import { SessionDetail } from "./SessionDetail";
import { SessionRow } from "./SessionRow";
import { TrainingCalendar } from "./TrainingCalendar";

interface HistoryScreenProps {
  log: HistoryLog;
  /** The muscles the user set for their exercises (muscle-map D9); without it, none can be set. */
  corrections?: ExerciseCorrections | undefined;
  /** The current time, for the weekly streak and the week the muscles open on. */
  now: () => number;
  /**
   * Why the last finished session could not be saved, shown here too, since finishing a routine
   * opens History (JD-A-002); none when it was saved.
   */
  saveFailure?: StoreFailureKind | null;
}

/** A session's edit the server refused once its detail was left: which session, and why. */
interface EditFailure {
  id: string;
  /** The routine's name and when it finished, as the session was before the edit. */
  name: string;
  finishedAt: number;
  kind: StoreFailureKind;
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

/**
 * The chart and the records go through the whole history, so they are drawn again only when it
 * changes: not for each change to the muscles above them (weekly-muscles T1).
 */
const Chart = memo(ProgressChart);
const Records = memo(PersonalRecords);

/** Says how to fill Progress when there is nothing to chart or list (S5). */
const NothingYet = memo(function NothingYet({ entries }: { entries: readonly HistoryEntry[] }) {
  const { t } = useI18n();
  if (trainedExercises(entries).length > 0 || allRecords(entries).length > 0) return null;
  return <p className={styles.empty}>{t.progressEmpty}</p>;
});

export function HistoryScreen({ log, corrections, now, saveFailure = null }: HistoryScreenProps) {
  const { t, language } = useI18n();
  const { items, failed, failure, more } = useLiveList(log.subscribe, "Loading the history");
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

  /**
   * The session whose detail is shown (history-session-edit T3, S4), by id so it follows the live
   * list. The list stays rendered, hidden, under it: going back finds the view, the calendar's
   * month and day, and the row that opened it as they were.
   */
  const [opened, setOpened] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const openSession = (entry: HistoryEntry) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpened(entry.id);
  };
  const closeSession = () => {
    setOpened(null);
  };
  useEffect(() => {
    if (opened !== null) return;
    const back = opener.current;
    opener.current = null;
    if (back?.isConnected) back.focus();
  }, [opened]);

  /** Each session's latest save, by id, so only that one's refusal is said (T6). */
  const latestSaves = useRef(new Map<string, number>());
  const [editFailure, setEditFailure] = useState<EditFailure | null>(null);
  /** Whether History is still shown, so a late refusal is said here or kept for its next opening. */
  const shownNow = useRef(false);
  useEffect(() => {
    shownNow.current = true;
    return () => {
      shownNow.current = false;
    };
  }, []);
  /**
   * Saves a session's edit (history-session-edit T4, T6, S6, S9), not awaited: the server never
   * answers offline, and the log shows the change at once. A refusal of a save that a newer one of
   * the same session superseded is not said. Otherwise `onRefused` says it on the detail, where
   * the typed values come back, and returns false once that detail was left: then it is said
   * here, naming the session, or kept on the device until History is opened again (durable-edits
   * S4), so it is never lost.
   */
  const saveSession = (
    session: RoutineSession,
    before: RoutineSession,
    onRefused: (kind: StoreFailureKind) => boolean,
  ) => {
    const number = (latestSaves.current.get(session.id) ?? 0) + 1;
    latestSaves.current.set(session.id, number);
    setEditFailure((previous) => (previous?.id === session.id ? null : previous));
    log.update(session).catch((error: unknown) => {
      const kind = reportStoreFailure("Editing a finished session", error);
      if (latestSaves.current.get(session.id) !== number) return;
      const { id } = session;
      // One before it, made before History was last opened, may have been kept: this one ends both.
      log.unmadeEdits?.dismiss(id);
      if (onRefused(kind)) return;
      const { routine: name, finishedAt } = before;
      if (shownNow.current) setEditFailure({ id, name, finishedAt, kind });
      else log.unmadeEdits?.keep({ id, name, finishedAt, why: whyUnmade(kind) });
    });
  };

  const remove = (entry: HistoryEntry) => {
    setPending(null);
    setRemoveFailure(null);
    log.remove(entry.id).catch((error: unknown) => {
      setRemoveFailure(reportStoreFailure("Deleting a finished session", error));
    });
  };

  const time = now();
  const loadedStreak = items ? weeklyStreak(items, time) : 0;
  // Older ones may be left also while some being removed here take their place in the window.
  const full = items !== null && (items.length >= HISTORY_WINDOW || more === true);
  const counted = useCountedStreak(log, items ? streakEdge(items, time, full) : null);
  const streak = loadedStreak + (counted?.extra ?? 0);

  return (
    <>
      <main className={styles.page} hidden={opened !== null}>
        <header className={styles.header}>
          <div className={helpButtonClass.titleGroup}>
            <h1 className={styles.title}>{t.history}</h1>
            {/* One "?" for the view shown: the progress and records on Progress, the history else. */}
            <HelpButton
              key={view === "progress" ? "progress" : "history"}
              topic={view === "progress" ? "progress" : "history"}
            />
          </div>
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

        {editFailure && (
          <p className={styles.error} role="alert">
            {[
              t.sessionUpdateFailedOf(
                isolate(editFailure.name),
                dates.format(editFailure.finishedAt),
              ),
              storeFailureReason(t, editFailure.kind),
            ]
              .filter((part) => part !== null)
              .join(" ")}
          </p>
        )}

        <UnmadeEditNotices edits={log.unmadeEdits} />

        {items === null && !failed && <p className={styles.empty}>{t.loading}</p>}

        {items?.length === 0 && !failed && <p className={styles.empty}>{t.historyEmpty}</p>}

        {items && items.length > 0 && (
          <ViewSwitch
            label={t.historyView}
            views={HISTORY_VIEWS}
            names={viewLabels}
            shown={view}
            onShow={setView}
          />
        )}

        {items && items.length > 0 && view === "calendar" && (
          <TrainingCalendar
            entries={items}
            now={time}
            since={loadedSince(items, full)}
            onOpen={openSession}
          />
        )}

        {items && view === "progress" && (
          <WeeklyMuscles
            entries={items}
            now={now}
            since={loadedSince(items, full)}
            corrections={corrections}
          />
        )}

        {items && view === "progress" && (
          <Chart entries={items} fromLast={full ? HISTORY_WINDOW : undefined} />
        )}

        {items && view === "progress" && (
          <Records entries={items} fromLast={full ? HISTORY_WINDOW : undefined} />
        )}

        {items && view === "progress" && <NothingYet entries={items} />}

        {items && items.length > 0 && view === "sessions" && (
          <ul className={styles.list}>
            {items.map((entry) => (
              <SessionRow
                key={entry.id}
                entry={entry}
                when={dates.format(entry.finishedAt)}
                onOpen={() => {
                  openSession(entry);
                }}
                onRemove={() => {
                  setPending(entry);
                }}
              />
            ))}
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
      {opened !== null && (
        <SessionDetail
          key={opened}
          entry={items?.find(({ id }) => id === opened) ?? null}
          corrections={corrections}
          now={now}
          onSave={saveSession}
          onBack={closeSession}
        />
      )}
    </>
  );
}
