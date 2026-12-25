import { isEdit, type Edit, type EditStore } from "../application/heldEdits";
import {
  isRemoval,
  type HandedOver,
  type HeldRemovals,
  type Removal,
} from "../application/heldRemovals";
import type { OutboxStore, Pending } from "../application/outbox";
import { isUnmadeEdit, type UnmadeEdit } from "../application/unmadeEdits";
import {
  createLocalStorageOutboxStore,
  isOutboxKey,
  outboxItemId,
  outboxItemKey,
  parsePending,
} from "./localStorageOutboxStore";

/** What this device knows of the ends of its accounts' sessions, in any tab. */
export interface SessionEnds {
  /** Whether the account signed out or was deleted in any tab since this page loaded. */
  signedOutSinceLoad: () => boolean;
  /** Changes with every sign-out or deletion in any tab. */
  lastSignOut: () => string;
  /**
   * Whether another tab is deleting the account now, which discards what is held before it says
   * that the session ended; a sign-out says so first. Without it, that is not known.
   */
  beingDeleted?: () => boolean;
}

export const noSessionEnds: SessionEnds = {
  signedOutSinceLoad: () => false,
  lastSignOut: () => "",
};

/** Calls `listener` on every change another tab makes to the store under `key`. */
function onChangeElsewhere(key: string, listener: (event: StorageEvent) => void) {
  const onStorage = (event: StorageEvent) => {
    // Null when the whole storage was cleared.
    if (event.key === null || isOutboxKey(key, event.key)) listener(event);
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
  };
}

/** The same, with the write it makes, if any and it can be read. */
export const onSaveElsewhere = (
  key: string,
  listener: (written: Pending<unknown> | null) => void,
) =>
  onChangeElsewhere(key, ({ newValue }) => {
    listener(parsePending(newValue));
  });

/** What a session store adds to each write. */
interface OfSession {
  /** The last sign-out before it. */
  since: string;
  /** Tells it from an equal one held later. */
  made?: string;
}

/**
 * A store under a key that versions from before it do not know, so they do not erase it when they
 * sign out. Each write is kept with the last sign-out before it, and one from before the last, or
 * that cannot be read, is never told of, and is erased.
 */
function createSessionStore<Draft extends object>(
  key: string,
  { lastSignOut }: SessionEnds,
  isReadable: (id: string, raw: unknown) => raw is Draft,
): OutboxStore<Draft> & {
  /** Calls `listener` with each write another tab makes, even if it is no longer held. */
  onWriteElsewhere: (listener: (item: Pending<Draft>) => void) => () => void;
} {
  const stored = createLocalStorageOutboxStore<Draft & OfSession>(key);
  const current = ({ id, draft }: Pending<unknown>): Pending<Draft>[] => {
    if (typeof draft !== "object" || draft === null) return [];
    const { since, made: _made, ...rest } = draft as Partial<OfSession>;
    return since === lastSignOut() && isReadable(id, rest) ? [{ id, draft: rest }] : [];
  };
  const withSession = ({ id, draft }: Pending<Draft>): Pending<Draft & OfSession> => ({
    id,
    draft: {
      ...draft,
      since: lastSignOut(),
      made: `${String(Date.now())}-${String(Math.random())}`,
    },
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
    subscribe: (listener) => onChangeElsewhere(key, listener),
    onWriteElsewhere(listener) {
      const onStorage = ({ key: name, newValue }: StorageEvent) => {
        const id = name === null || newValue === null ? null : outboxItemId(key, name);
        if (id === null) return;
        const written = parsePending(newValue);
        if (written?.id === id) current(written).forEach(listener);
      };
      window.addEventListener("storage", onStorage);
      return () => {
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}

/**
 * Tabs of a version that knows neither removals nor marks save an item, send it and drop it, all
 * within an instant. The browser tells of that save, which then replaces what `store` has of the
 * item: only what this tab knew of before it heard of the save. Storage changes are told in order,
 * so a tab that slept meanwhile hears of old saves first, and must not erase what came after them.
 *
 * It listens for as long as the page lives, as the removal may be held with its screen closed.
 */
function giveWayToSavesElsewhere<Draft>(
  store: OutboxStore<Draft>,
  {
    key,
    savesKey,
    itemOf,
  }: { key: string; savesKey: string; itemOf: (held: Pending<Draft>) => string },
): OutboxStore<Draft> {
  /** What is stored under each name, as far as this tab was told. */
  const known = new Map<string, string>();
  const learn = (name: string, value: string | null) => {
    if (value === null) known.delete(name);
    else known.set(name, value);
  };
  /** Null too when the storage is blocked. */
  const read = (name: string) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  };
  const learnOf = ({ id }: Pending<Draft>) => {
    learn(outboxItemKey(key, id), read(outboxItemKey(key, id)));
  };
  store.load().forEach(learnOf);

  window.addEventListener("storage", ({ key: name, newValue }) => {
    if (name === null) known.clear();
    else if (isOutboxKey(key, name)) learn(name, newValue);
    else if (newValue !== null) {
      const saved = outboxItemId(savesKey, name);
      if (saved === null) return;
      store.load().forEach((held) => {
        const kept = outboxItemKey(key, held.id);
        if (itemOf(held) !== saved || !known.has(kept) || known.get(kept) !== read(kept)) return;
        store.remove?.(held.id);
      });
    }
  });

  return {
    ...store,
    put(item) {
      store.put?.(item);
      learnOf(item);
    },
  };
}

/**
 * Items removed on this device and not yet handed to Firestore, under a key of their own: a tab
 * still running a version from before them reads the saves' key, cannot parse a removal there, and
 * would drop it (silent-data-loss D3). They end with the session they were made in, and when such a
 * tab saves the item again: sent later, they would remove what was saved since (D4). With no
 * `savesKey`, for items whose ids are never used again, no save comes after a removal, and word of
 * one can only be an old one that arrives late (durable-removals D4).
 */
export const createLocalStorageRemovals = (
  key: string,
  savesKey: string | null,
  ends: SessionEnds = noSessionEnds,
): HeldRemovals => {
  const removed = createSessionStore<Removal>(key, ends, isRemoval);
  const store =
    savesKey === null
      ? removed
      : giveWayToSavesElsewhere<Removal>(removed, { key, savesKey, itemOf: ({ id }) => id });
  let discards = 0;
  return {
    ...store,
    onRemovedElsewhere: (listener) =>
      removed.onWriteElsewhere(({ id }) => {
        listener(id);
      }),
    save(items) {
      if (items.length === 0) discards += 1;
      store.save(items);
    },
    session: () => (ends.beingDeleted?.() ? null : `${String(discards)} ${ends.lastSignOut()}`),
  };
};

const isHandedOver = (_id: string, raw: unknown): raw is HandedOver =>
  typeof (raw as Partial<HandedOver>).item === "string" &&
  typeof (raw as Partial<HandedOver>).at === "number";

/** The marks of the saves handed to Firestore whose answer some tab waits for (T2c). */
export const createLocalStorageHandedOver = (
  key: string,
  savesKey: string,
  ends: SessionEnds = noSessionEnds,
): OutboxStore<HandedOver> =>
  giveWayToSavesElsewhere(createSessionStore<HandedOver>(key, ends, isHandedOver), {
    key,
    savesKey,
    itemOf: ({ draft }) => draft.item,
  });

export interface RemovableOutbox<Draft> {
  /** Saves, under the key every app version reads. */
  store: OutboxStore<Draft>;
  /** Removals, under their own key. */
  removals: HeldRemovals;
  /** Discards both, as a sign-out or the account's deletion does. */
  discard: () => void;
}

/** One for each page. */
export function createLocalStorageRemovableOutbox<Draft>(
  key: string,
  removalsKey: string,
  ends?: SessionEnds,
): RemovableOutbox<Draft> {
  const store = createLocalStorageOutboxStore<Draft>(key);
  const removals = createLocalStorageRemovals(removalsKey, key, ends);
  return {
    // Told after the removals, which may have given way to the save.
    store: { ...store, subscribe: (listener) => onChangeElsewhere(key, listener) },
    removals,
    discard() {
      store.save([]);
      removals.save([]);
    },
  };
}

/** What this device holds of the edits of one kind of item. */
export interface EditsOutbox {
  /** Edits Firestore's cache does not have yet, under a key older versions never read. */
  edits: EditStore;
  /** The edits that could not be made and nobody was told of yet, under another. */
  unmade: OutboxStore<UnmadeEdit>;
  /** Discards both, as a sign-out or the account's deletion does. */
  discard: () => void;
}

/**
 * Edits end with the session they were made in, like removals, and so do the notices of those that
 * could not be made (durable-edits D2): once discarded, or signed out in another tab, an edit that
 * ends later writes nothing here, until another one is made, as after a deletion that failed.
 */
export function createLocalStorageEdits(
  editsKey: string,
  unmadeKey: string,
  ends?: SessionEnds,
): EditsOutbox {
  const held = createSessionStore<Edit>(editsKey, ends ?? noSessionEnds, isEdit);
  const kept = createSessionStore<UnmadeEdit>(unmadeKey, ends ?? noSessionEnds, isUnmadeEdit);
  let discards = 0;
  let discarded = false;
  return {
    edits: {
      ...held,
      put(item) {
        if (ends?.signedOutSinceLoad()) return;
        discarded = false;
        held.put?.(item);
      },
      // Without word of the other tabs, whether one discarded an edit is not known.
      session: () =>
        ends === undefined || ends.beingDeleted?.()
          ? null
          : `${String(discards)} ${ends.lastSignOut()}`,
      onHeldElsewhere: (listener) =>
        held.onWriteElsewhere(({ draft }) => {
          listener(draft);
        }),
    },
    unmade: {
      ...kept,
      put(item) {
        if (!discarded && !ends?.signedOutSinceLoad()) kept.put?.(item);
      },
    },
    discard() {
      discards += 1;
      discarded = true;
      held.save([]);
      kept.save([]);
    },
  };
}

/** What this device holds of one kind of item created under a new id each. */
export interface CreatedOutbox<Draft> extends RemovableOutbox<Draft>, Omit<EditsOutbox, "discard"> {
  /**
   * Calls `listener` when another tab changes what is held of the saves, with the one it writes, if
   * any. The lists do not follow it.
   */
  onSaveElsewhere: (listener: (written: Pending<unknown> | null) => void) => () => void;
}

/**
 * The same for items created under a new id each, which is never used again (durable-removals D2,
 * D4), with the edits of those Firestore has. The saves of other tabs are read when something
 * changes here, as they always were.
 */
export function createLocalStorageCreatedOutbox<Draft>(
  keys: { saves: string; removals: string; edits: string; unmade: string },
  ends?: SessionEnds,
): CreatedOutbox<Draft> {
  const store = createLocalStorageOutboxStore<Draft>(keys.saves);
  const removals = createLocalStorageRemovals(keys.removals, null, ends);
  const { edits, unmade, discard } = createLocalStorageEdits(keys.edits, keys.unmade, ends);
  return {
    store,
    removals,
    edits,
    unmade,
    onSaveElsewhere: (listener) => onSaveElsewhere(keys.saves, listener),
    discard() {
      store.save([]);
      removals.save([]);
      discard();
    },
  };
}
