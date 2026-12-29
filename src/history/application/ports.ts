import type { SubscribeToList } from "../../shared/application/liveList";
import type { UnmadeEdits } from "../../shared/application/unmadeEdits";
import type { HistoryDraft, HistoryEntry } from "../domain/historyEntry";
import type { MuscleCorrection } from "../domain/muscles/corrections";
import type { WeightStep } from "../domain/weightStep";

/** How many of the newest sessions the history loads; older ones are only counted (S15). */
export const HISTORY_WINDOW = 100;

/** How to add a session that may have been added already (gym-mode D3). */
export interface AddUnder {
  /** The id it is kept under: adding it again under the same one never makes two of it. */
  id: string;
  /** Told once this device holds it, long before the server answers: it can no longer be lost. */
  onHeld: () => void;
}

/** One user's finished sessions, newest first. Writes apply locally right away and sync when online. */
export interface HistoryLog {
  /** The newest `HISTORY_WINDOW` sessions. */
  subscribe: SubscribeToList<HistoryEntry>;
  /** Settles when the server answers, which never happens offline, so callers must not wait for it. */
  add(draft: HistoryDraft, under?: AddUnder): Promise<void>;
  /**
   * Settles when the server answers; the entry disappears from the list right away, and is held on
   * this device until sent, like a session. One changed elsewhere before that stays.
   */
  remove(id: string): Promise<void>;
  /**
   * Replaces a routine session with its edited version (history-session-edit S1, S2), shown
   * right away and held on this device until sent, like a session; settles when the server
   * answers, which never happens offline. Rejects a timer session, a session that is not a routine
   * session where it is stored, one deleted or being removed on this device, and one changed
   * elsewhere before an edit that waited could be sent, as `changed-elsewhere`: that change stays.
   */
  update(entry: HistoryEntry): Promise<void>;
  /** The edits not made that no caller of `update` heard of; without it, none is ever told. */
  unmadeEdits?: UnmadeEdits;
  /**
   * How many sessions finished from `from` up to, not including, `to` (T13, S15), asked of the
   * server: fails offline. Read only, about one read per call, and one more for each session of
   * those days being removed on this device, which is not counted, or being edited on it to another
   * day, which is counted there.
   */
  countFinishedBetween(from: number, to: number): Promise<number>;
  /**
   * Every session, newest first (T2, S4, D5): read from the server in pages, one read per
   * session, plus those still held on this device, without those being removed on it, and with
   * those being edited on it as edited. Fails offline, unlike `subscribe`.
   */
  listAll(): Promise<HistoryEntry[]>;
}

/**
 * Who answered a list of what the user set for their exercises (muscle-map D12 a): only what this
 * device holds unsent, so the stored ones are still unknown; this device's copy, which may miss
 * another device's changes, all of them on one that never synced; or the server.
 */
export type SettingsSource = "device" | "cache" | "server";
export type CorrectionsSource = SettingsSource;

/** What the user set for one exercise: `key` is its name as `muscleKey` writes it. */
export interface ExerciseSetting {
  key: string;
}

/**
 * What one user set for their exercises, one setting per exercise key. Writes apply locally right
 * away and sync when online.
 */
export interface ExerciseSettings<Setting extends ExerciseSetting> {
  /**
   * Every setting, sorted by key, and who answered: told again when either changes. After an
   * error nothing more is read, though what this device holds may still be told.
   */
  subscribe: (
    onData: (settings: Setting[], source: SettingsSource) => void,
    onError: (error: Error) => void,
  ) => () => void;
  /**
   * Stores the setting under its key, replacing the one that exercise had. Settles when the
   * server answers, which never happens offline, so callers must not wait for it.
   */
  save(setting: Setting): Promise<void>;
  /**
   * Removes the exercise's setting, if any, so what the app uses by itself applies again. As
   * durable as a save (D12 c), and settles when the server answers; it disappears right away.
   */
  remove(key: string): Promise<void>;
  /**
   * The keys whose last change the server refused, sorted, whichever visit made it (D12 e): the
   * change was not stored. Told at once, then on every change, until the returned function is
   * called. A key leaves the list when it is saved or removed again, or dismissed.
   */
  subscribeRefused(onRefused: (keys: string[]) => void): () => void;
  /** Takes the key off the refused list, once the user has been told. */
  dismissRefused(key: string): void;
}

/** The muscles one user set for their exercises (muscle-map D6, D8), instead of the app's guess. */
export type MuscleCorrections = ExerciseSettings<MuscleCorrection>;

/**
 * How much weight one user goes up by at once in each exercise (next-weight D4, D7), instead of
 * the default step. A key `muscleKey` never gives, such as an empty one, is refused.
 */
export type WeightSteps = ExerciseSettings<WeightStep>;
