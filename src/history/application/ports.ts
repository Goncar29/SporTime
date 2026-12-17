import type { SubscribeToList } from "../../shared/application/liveList";
import type { HistoryDraft, HistoryEntry } from "../domain/historyEntry";

/** How many of the newest sessions the history loads; older ones are only counted (S15). */
export const HISTORY_WINDOW = 100;

/** One user's finished sessions, newest first. Writes apply locally right away and sync when online. */
export interface HistoryLog {
  /** The newest `HISTORY_WINDOW` sessions. */
  subscribe: SubscribeToList<HistoryEntry>;
  /** Settles when the server answers, which never happens offline, so callers must not wait for it. */
  add(draft: HistoryDraft): Promise<void>;
  /** Settles when the server answers; the entry disappears from the list right away. */
  remove(id: string): Promise<void>;
  /**
   * Replaces a routine session with its edited version (history-session-edit S1, S2), shown
   * right away; settles when the server answers, which never happens offline. Rejects a timer
   * session, and a session that is not a routine session where it is stored.
   */
  update(entry: HistoryEntry): Promise<void>;
  /**
   * How many sessions finished from `from` up to, not including, `to` (T13, S15), asked of the
   * server: fails offline. Read only, about one read per call.
   */
  countFinishedBetween(from: number, to: number): Promise<number>;
  /**
   * Every session, newest first (T2, S4, D5): read from the server in pages, one read per
   * session, plus those still held on this device. Fails offline, unlike `subscribe`.
   */
  listAll(): Promise<HistoryEntry[]>;
}
