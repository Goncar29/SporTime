import { isRoutineSession, type HistoryEntry } from "./historyEntry";

/** A calendar month; `month` counts from 0 (January), as `Date` does. */
export interface CalendarMonth {
  year: number;
  month: number;
}

/** The sessions of one day, split by kind (S2), each newest first as the history lists them. */
export interface DaySessions {
  routines: HistoryEntry[];
  timers: HistoryEntry[];
}

const pad = (value: number) => String(value).padStart(2, "0");

/** The local day of `time` as "YYYY-MM-DD", from local date parts, so no clock change moves it (D4). */
export function dayKey(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The sessions of each local day (S2, D4), keyed by `dayKey`, in the order of `entries`. */
export function sessionsByDay(entries: readonly HistoryEntry[]): Map<string, DaySessions> {
  const byDay = new Map<string, DaySessions>();
  for (const entry of entries) {
    const key = dayKey(entry.finishedAt);
    let day = byDay.get(key);
    if (!day) {
      day = { routines: [], timers: [] };
      byDay.set(key, day);
    }
    (isRoutineSession(entry) ? day.routines : day.timers).push(entry);
  }
  return byDay;
}

/** A day's sessions from `sessionsByDay`, routines and timers together, newest first (S3); none for no day. */
export function sessionsOfDay(day: DaySessions | undefined): HistoryEntry[] {
  if (!day) return [];
  return [...day.routines, ...day.timers].sort((a, b) => b.finishedAt - a.finishedAt);
}

/**
 * The month's weeks, Monday to Sunday (D1), with null for the blanks before day 1 and after the
 * last day. Day counts and weekdays come from `new Date(y, m, d)`, never from adding 24 h (D4).
 */
export function monthGrid(year: number, month: number): (number | null)[][] {
  const lastDay = new Date(year, month + 1, 0).getDate();
  const blanks = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: lastDay }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

/** The month `months` after the given one (negative: earlier), across years. */
export function addMonths({ year, month }: CalendarMonth, months: number): CalendarMonth {
  const date = new Date(year, month + months, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
}

/**
 * Where the loaded sessions start when older ones were left out (`full`, S4): the local midnight
 * of the oldest session's day, since days before it may be missing. Otherwise null.
 */
export function loadedSince(entries: readonly HistoryEntry[], full: boolean): number | null {
  if (!full || entries.length === 0) return null;
  const oldest = new Date(Math.min(...entries.map(({ finishedAt }) => finishedAt)));
  return new Date(oldest.getFullYear(), oldest.getMonth(), oldest.getDate()).getTime();
}

/**
 * Whether what starts at `start`, a month or a week, may miss sessions: it has days before `since`
 * (from `loadedSince`) or holds that day, which the window may have cut partway, also when it is
 * its first (R3-001).
 */
export function reachesBefore(start: number, since: number | null): boolean {
  return since !== null && start <= since;
}

/** Whether the month may miss sessions, so the D5 note shows. */
export function monthReachesBefore(year: number, month: number, since: number | null): boolean {
  return reachesBefore(new Date(year, month, 1).getTime(), since);
}
