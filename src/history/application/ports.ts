import type { SubscribeToList } from "../../shared/application/liveList";
import type { HistoryDraft, HistoryEntry } from "../domain/historyEntry";
import type { MuscleCorrection } from "../domain/muscles/corrections";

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

/**
 * The muscles one user set for their exercises (muscle-map D6, D8), one correction per exercise
 * key. Writes apply locally right away and sync when online.
 */
export interface MuscleCorrections {
  /** Every correction, sorted by key. */
  subscribe: SubscribeToList<MuscleCorrection>;
  /**
   * Stores the correction under its key, replacing the one that exercise had. Settles when the
   * server answers, which never happens offline, so callers must not wait for it.
   */
  save(correction: MuscleCorrection): Promise<void>;
  /**
   * Removes the exercise's correction, if any, so the app's guess applies again. Settles when the
   * server answers; it disappears right away.
   */
  remove(key: string): Promise<void>;
  /**
   * The keys saved on an earlier visit that the server refused, sorted: they were never stored,
   * and no `save` is waiting to be told. Told at once, then on every change, until the returned
   * function is called. A key leaves the list when it is saved again or dismissed.
   */
  subscribeRefused(onRefused: (keys: string[]) => void): () => void;
  /** Takes the key off the refused list, once the user has been told. */
  dismissRefused(key: string): void;
}
