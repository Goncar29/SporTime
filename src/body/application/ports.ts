import type { SubscribeToList } from "../../shared/application/liveList";
import type { BodyEntry } from "../domain/bodyEntry";
import type { UnitSystem } from "../domain/units";

/** One user's body entries, one per local day, newest first (S3, D2). Writes apply locally right away and sync when online. */
export interface BodyLog {
  /** Every entry, newest day first. */
  subscribe: SubscribeToList<BodyEntry>;
  /**
   * Stores the entry under its day, replacing whatever that day held (S3, D2). Settles when the
   * server answers, which never happens offline, so callers must not wait for it.
   */
  save(entry: BodyEntry): Promise<void>;
  /** Removes the day's entry, if any. Settles when the server answers; it disappears right away. */
  remove(date: string): Promise<void>;
  /** Every entry, newest day first, for the export (S9). Fails offline, unlike `subscribe`. */
  listAll(): Promise<BodyEntry[]>;
  /**
   * The days saved on an earlier visit that the server refused, newest first: they were never
   * stored, and no `save` is waiting to be told (T5c). Told at once, then on every change, until
   * the returned function is called. A day leaves the list when it is saved again or dismissed.
   */
  subscribeRefused(onRefused: (dates: string[]) => void): () => void;
  /** Takes the day off the refused list, once the user has been told. */
  dismissRefused(date: string): void;
}

/** The unit preference on this device (D3), read with `parseBodyUnits`. */
export interface BodyUnitsStore {
  get(): string | null;
  set(units: UnitSystem): void;
}
