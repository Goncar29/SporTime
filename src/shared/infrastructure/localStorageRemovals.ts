import { isRemoval, type Removal } from "../application/heldRemovals";
import type { OutboxStore, Pending } from "../application/outbox";
import { createLocalStorageOutboxStore, isOutboxKey } from "./localStorageOutboxStore";

/** What this device knows of the ends of its accounts' sessions, in any tab. */
export interface SessionEnds {
  /** Whether the account signed out or was deleted in any tab since this page loaded. */
  signedOutSinceLoad: () => boolean;
  /** Changes with every sign-out or deletion in any tab. */
  lastSignOut: () => string;
}

export const noSessionEnds: SessionEnds = {
  signedOutSinceLoad: () => false,
  lastSignOut: () => "",
};

/** A removal, with the last sign-out before it. */
type StoredRemoval = Removal & { since: string };

/**
 * Items removed on this device and not yet handed to Firestore, under a key of their own: a tab
 * still running a version from before them reads the saves' key, cannot parse a removal there, and
 * would drop it (silent-data-loss D3).
 *
 * That version does not erase this key when it signs out either, so each removal is kept with the
 * last sign-out before it, and one from before the last is never sent nor told of, and is erased:
 * made in an ended session, it could remove what was saved since (D4).
 */
export function createLocalStorageRemovals(
  key: string,
  { lastSignOut }: SessionEnds = noSessionEnds,
): OutboxStore<Removal> {
  const stored = createLocalStorageOutboxStore<StoredRemoval>(key);
  /** The removal, when it can be read and its session has not ended since. */
  const current = ({ id, draft }: Pending<unknown>): Pending<Removal>[] => {
    if (typeof draft !== "object" || draft === null) return [];
    const { since, ...removal } = draft as Partial<StoredRemoval>;
    return since === lastSignOut() && isRemoval(id, removal) ? [{ id, draft: removal }] : [];
  };
  const withSession = ({ id, draft }: Pending<Removal>): Pending<StoredRemoval> => ({
    id,
    draft: { ...draft, since: lastSignOut() },
  });

  stored
    .load()
    .filter((item) => current(item).length === 0)
    .forEach(({ id }) => stored.remove?.(id));

  return {
    load: () => stored.load().flatMap(current),
    save(items) {
      stored.save(items.map(withSession));
    },
    put(item) {
      stored.put?.(withSession(item));
    },
    remove(id) {
      stored.remove?.(id);
    },
    subscribe(listener) {
      const onStorage = (event: StorageEvent) => {
        // Null when the whole storage was cleared.
        if (event.key === null || isOutboxKey(key, event.key)) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}

export interface RemovableOutbox<Draft> {
  /** Saves, under the key every app version reads. */
  store: OutboxStore<Draft>;
  /** Removals, under their own key. */
  removals: OutboxStore<Removal>;
  /** Discards both, as a sign-out or the account's deletion does. */
  discard: () => void;
}

export function createLocalStorageRemovableOutbox<Draft>(
  key: string,
  removalsKey: string,
  ends?: SessionEnds,
): RemovableOutbox<Draft> {
  const store = createLocalStorageOutboxStore<Draft>(key);
  const removals = createLocalStorageRemovals(removalsKey, ends);
  return {
    store,
    removals,
    discard() {
      store.save([]);
      removals.save([]);
    },
  };
}
