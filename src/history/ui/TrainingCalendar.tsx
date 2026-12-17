import { useId, useState } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { HISTORY_WINDOW } from "../application/ports";
import {
  addMonths,
  dayKey,
  monthGrid,
  monthReachesBefore,
  sessionsByDay,
  sessionsOfDay,
  type CalendarMonth,
} from "../domain/calendar";
import type { HistoryEntry } from "../domain/historyEntry";
import { SessionRow } from "./SessionRow";
import styles from "./TrainingCalendar.module.css";

interface TrainingCalendarProps {
  /** The loaded history, newest first. */
  entries: readonly HistoryEntry[];
  /** The current time: the month the calendar opens on, today, and the last month it reaches. */
  now: number;
  /** Where the loaded sessions start when older ones were left out (`loadedSince`), or null. */
  since: number | null;
  /** Opens a listed session's detail (history-session-edit T3, S4); without it they are only listed. */
  onOpen?: ((entry: HistoryEntry) => void) | undefined;
}

/** A Monday, for the weekday initials (D1). */
const A_MONDAY = new Date(2024, 0, 1);

const monthOf = (time: number): CalendarMonth => {
  const date = new Date(time);
  return { year: date.getFullYear(), month: date.getMonth() };
};

const order = ({ year, month }: CalendarMonth) => year * 12 + month;

/**
 * The trained days of a month, Monday first (calendar T2, S1, S2, D1-D3, D5): each trained day a
 * button saying its routines and timers, marked by kind; today outlined; no months after now.
 * Tapping a trained day lists its sessions under the month, newest first; tapping it again or
 * changing the month closes the list (calendar T3, S3).
 *
 * Marks: `[data-mark="routine"]` and `[data-mark="timer"]`, drawn only (the name says it).
 */
export function TrainingCalendar({ entries, now, since, onOpen }: TrainingCalendarProps) {
  const { t, language } = useI18n();
  const id = useId();
  const current = monthOf(now);
  const [shown, setShown] = useState<CalendarMonth>(current);
  const [selected, setSelected] = useState<string | null>(null);
  const atCurrent = order(shown) >= order(current);
  const show = (month: CalendarMonth) => {
    setShown(month);
    setSelected(null);
  };

  const monthName = new Intl.DateTimeFormat(language, { month: "long", year: "numeric" });
  const dayName = new Intl.DateTimeFormat(language, { month: "long", day: "numeric" });
  const timeOfDay = new Intl.DateTimeFormat(language, { timeStyle: "short" });
  const weekday = (format: "narrow" | "long") =>
    new Intl.DateTimeFormat(language, { weekday: format });
  const weekdays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(A_MONDAY.getFullYear(), A_MONDAY.getMonth(), A_MONDAY.getDate() + index);
    return { narrow: weekday("narrow").format(date), long: weekday("long").format(date) };
  });

  const byDay = sessionsByDay(entries);
  const today = dayKey(now);
  const first = new Date(shown.year, shown.month, 1);
  const daySessions = selected === null ? [] : sessionsOfDay(byDay.get(selected));

  return (
    <section className={styles.section} aria-label={t.calendar}>
      <div className={styles.header}>
        <button
          type="button"
          className={styles.move}
          aria-label={t.previousMonth}
          onClick={() => {
            show(addMonths(shown, -1));
          }}
        >
          ‹
        </button>
        <h2 id={`${id}-month`} className={styles.month} aria-live="polite">
          {monthName.format(first)}
        </h2>
        <button
          type="button"
          className={styles.move}
          aria-label={t.nextMonth}
          disabled={atCurrent}
          onClick={() => {
            show(addMonths(shown, 1));
          }}
        >
          ›
        </button>
      </div>

      <table className={styles.grid} aria-labelledby={`${id}-month`}>
        <thead>
          <tr>
            {weekdays.map(({ narrow, long }) => (
              <th key={long} scope="col" className={styles.weekday}>
                <abbr title={long}>{narrow}</abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(shown.year, shown.month).map((week, row) => (
            <tr key={row}>
              {week.map((date, column) => {
                if (date === null) return <td key={column} className={styles.cell} />;
                const time = new Date(shown.year, shown.month, date).getTime();
                const key = dayKey(time);
                const sessions = byDay.get(key);
                const isToday = key === today;
                const className = `${styles.day} ${isToday ? styles.today : ""}`;
                return (
                  <td key={column} className={styles.cell}>
                    {sessions ? (
                      <button
                        type="button"
                        className={`${className} ${styles.trained}`}
                        aria-label={t.calendarDay(
                          dayName.format(time),
                          sessions.routines.length,
                          sessions.timers.length,
                        )}
                        aria-current={isToday ? "date" : undefined}
                        aria-pressed={key === selected}
                        onClick={() => {
                          setSelected(key === selected ? null : key);
                        }}
                      >
                        <span className={styles.number}>{date}</span>
                        <span className={styles.marks}>
                          {sessions.routines.length > 0 && (
                            <span
                              className={styles.routine}
                              data-mark="routine"
                              aria-hidden="true"
                            />
                          )}
                          {sessions.timers.length > 0 && (
                            <span className={styles.timer} data-mark="timer" aria-hidden="true" />
                          )}
                        </span>
                      </button>
                    ) : (
                      <span className={className} aria-current={isToday ? "date" : undefined}>
                        {date}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {monthReachesBefore(shown.year, shown.month, since) && (
        <p className={styles.window}>{t.progressWindow(HISTORY_WINDOW)}</p>
      )}

      {selected !== null && daySessions.length > 0 && (
        <section className={styles.daySessions} aria-labelledby={`${id}-day`}>
          <h3 id={`${id}-day`} className={styles.dayTitle}>
            {t.sessionsOn(dayName.format(daySessions[0]!.finishedAt))}
          </h3>
          <ul className={styles.dayList}>
            {daySessions.map((entry) => (
              <SessionRow
                key={entry.id}
                entry={entry}
                when={timeOfDay.format(entry.finishedAt)}
                onOpen={
                  onOpen &&
                  (() => {
                    onOpen(entry);
                  })
                }
                variant="surface"
              />
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
