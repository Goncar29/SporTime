import type { SubscribeToNewest } from "./liveList";
import { withOutbox, type HeldWrites, type OutboxStore, type Pending } from "./outbox";

/**
 * That an item is to be removed, as this device holds it until Firestore has it. Always said by
 * name: a held value that cannot be read never stands for a removal (silent-data-loss D3).
 */
export interface Removal {
  id: string;
  removed: true;
  /** The item removed, as this device knew it; none when it did not. */
  was?: unknown;
}

/** Exactly the marker of this item's removal, and nothing else. */
export const isRemoval = (id: string, raw: unknown): raw is Removal =>
  typeof raw === "object" &&
  raw !== null &&
  (raw as Partial<Removal>).removed === true &&
  (raw as Partial<Removal>).id === id &&
  Object.keys(raw).every((key) => key === "id" || key === "removed" || key === "was");

function putIn<Draft>(store: OutboxStore<Draft>, item: Pending<Draft>) {
  if (store.put) store.put(item);
  else store.save([...store.load().filter(({ id }) => id !== item.id), item]);
}

function removeFrom<Draft>(store: OutboxStore<Draft>, id: string) {
  if (store.remove) store.remove(id);
  else if (store.load().some((item) => item.id === id)) {
    store.save(store.load().filter((item) => item.id !== id));
  }
}

/**
 * One store over the saves and the removals, which hold at most one change of each item between
 * them. A removal drops the save it follows, so a save found next to one was made after it, by a
 * version that knows of no removals: the save wins, and both leave together (D4).
 */
export function withHeldRemovals<Draft>(
  saves: OutboxStore<Draft>,
  removals: OutboxStore<Removal>,
): OutboxStore<Draft | Removal> {
  const isRemovalItem = (item: Pending<Draft | Removal>): item is Pending<Removal> =>
    isRemoval(item.id, item.draft);
  return {
    load() {
      const saved = saves.load();
      const ids = new Set(saved.map(({ id }) => id));
      return [...saved, ...removals.load().filter(({ id }) => !ids.has(id))];
    },
    save(items) {
      saves.save(items.filter((item) => !isRemovalItem(item)) as Pending<Draft>[]);
      removals.save(items.filter(isRemovalItem));
    },
    put(item) {
      if (isRemovalItem(item)) {
        removeFrom(saves, item.id);
        putIn(removals, item);
      } else {
        putIn(saves, item as Pending<Draft>);
        removeFrom(removals, item.id);
      }
    },
    remove(id) {
      removeFrom(saves, id);
      removeFrom(removals, id);
    },
    subscribe(listener) {
      const stops = [saves.subscribe?.(listener), removals.subscribe?.(listener)];
      return () => {
        stops.forEach((stop) => stop?.());
      };
    },
  };
}

interface Options<T, Draft> {
  /** Items saved on this device and not yet handed to Firestore. */
  store: OutboxStore<Draft>;
  /**
   * Items removed on this device and not yet handed to Firestore. Without a place for them a
   * removal is only in this page's memory, wherever it waits, so Firestore is given it at once.
   */
  removals?: OutboxStore<Removal> | undefined;
  parse: (id: string, draft: unknown) => T | null;
  newestFirst: (a: T, b: T) => number;
  whenReady: () => Promise<boolean>;
  collection: {
    subscribe: SubscribeToNewest<T>;
    /** Replaces the whole document. Settles when the server answers, which never happens offline. */
    set: (id: string, draft: Draft) => Promise<void>;
    /** Settles like `set`. */
    remove: (id: string) => Promise<void>;
    /** Whether the local cache, which answers in order, shows this save, or null for a removal. */
    shows: (id: string, saved: Draft | null) => Promise<boolean>;
    /**
     * Whether a removal that waited on this device must not be made any more, because the item is
     * gone or another one took its place. Rejects when that cannot be known now; it is then still
     * held, for the next flush. Without it, a removal is made however long it waited.
     */
    outdated?: (id: string, removal: Removal) => Promise<boolean>;
  };
  /**
   * The server refused a save held from an earlier page load, which no caller is waiting to hear
   * of; told once for each, however late the answer comes.
   */
  onEarlierSaveRefused?: (id: string) => void;
  /** What the items are, for the developer's log. */
  what: string;
}

/** The server's answer to a change, kept apart so that nobody waits for it by accident. */
export interface Change {
  answer: Promise<void>;
}

export interface RemovableItems<T, Draft> extends HeldWrites {
  subscribe: SubscribeToNewest<T>;
  /** Resolves once Firestore's cache has it, or it cannot be handed over now. */
  save: (id: string, draft: Draft) => Promise<Change>;
  /** Resolves like `save`; `was` is the item, as far as this device knows it. */
  remove: (id: string, was?: unknown) => Promise<Change>;
  /** Every change still held here, saves and removals. */
  held: () => Pending<Draft | Removal>[];
}

function answerLater(answer: Promise<void>): Change {
  // Read by whoever wants it, maybe much later; until then a refusal must not count as unhandled.
  answer.catch(() => undefined);
  return { answer };
}

/**
 * An outbox for items saved again and removed under the same id, where a copy in Firestore's cache
 * never means that the change held here was sent, and a removal is held like a save (D3).
 *
 * The last change made of an item is the one sent (D4). It is given to Firestore only once the
 * account is ready, right after reading that it is still the one held: until then it waits here,
 * where a later change made in any tab replaces it, and never in a page's Firestore, where a
 * removal could no longer be taken back.
 */
export function createRemovableItems<T extends { id: string }, Draft>({
  store: saves,
  removals,
  parse,
  newestFirst,
  whenReady,
  collection,
  onEarlierSaveRefused,
  what,
}: Options<T, Draft>): RemovableItems<T, Draft> {
  type Held = Draft | Removal;
  const store: OutboxStore<Held> = removals
    ? withHeldRemovals(saves, removals)
    : (saves as OutboxStore<Held>);
  const heldDraft = (id: string) => store.load().find((item) => item.id === id)?.draft;
  const read = (id: string, change: unknown) =>
    isRemoval(id, change) ? change : parse(id, change);
  /** Whether two held forms of one item's change read as the same one. */
  const same = (id: string, a: unknown, b: unknown) =>
    JSON.stringify(read(id, a)) === JSON.stringify(read(id, b));

  /**
   * The version of each change this page handed to Firestore and has not yet seen in its cache;
   * forgotten once the server answers it, since a refused write rolls the cache back.
   */
  const written = new Map<string, Held>();
  /** The changes being handed over right now, until the cache is asked for them. */
  const handingOver = new Set<string>();
  /**
   * How many times this page changed each item, so the server's answer to an older version never
   * completes a newer one made meanwhile. One held from an earlier page load is version 0.
   */
  const versions = new Map<string, number>();
  const versionOf = (id: string) => versions.get(id) ?? 0;
  /**
   * The version of each change the server has answered, acknowledged or refused, while still held:
   * either way it is finished, leaves the queue and is never sent again.
   */
  const answered = new Map<string, { version: number; change: Held }>();
  const isHeld = (id: string, change: Held) => {
    const held = heldDraft(id);
    return held !== undefined && same(id, held, change);
  };
  /** The server's answer to each change still on its way, so a later one can wait for it. */
  const answers = new Map<string, Promise<void>>();
  /** The saves held from an earlier page load whose refusal was told. */
  const told = new Map<string, Held>();
  /** The removals made on this page with the account ready, which never waited here. */
  const unwaited = new Set<string>();
  let ready = false;
  const nowReady = async () => {
    ready = await whenReady();
    return ready;
  };
  // Asked only where a removal that waited is treated apart.
  if (collection.outdated) void nowReady().catch(() => undefined);

  const refusedEarlier = (id: string, change: Held) => {
    const before = told.get(id);
    if (isRemoval(id, change) || (before !== undefined && same(id, before, change))) return;
    told.set(id, change);
    onEarlierSaveRefused?.(id);
  };

  /** Whether the change held is a removal that waited and must not be made any more. */
  const isOutdated = async (id: string, held: Held) => {
    if (!collection.outdated || !isRemoval(id, held) || unwaited.has(id)) return false;
    // Read again after the wait: a later change may have replaced it.
    return (await collection.outdated(id, held)) && isHeld(id, held);
  };

  const outbox = withOutbox<T, Held>({
    store,
    whenReady: nowReady,
    parse,
    removes: isRemoval,
    newestFirst,
    collection: {
      subscribe: collection.subscribe,
      newId: () => {
        throw new Error("These items are always saved under their own id");
      },
      put(id, change) {
        const version = versionOf(id);
        written.set(id, change);
        handingOver.add(id);
        let answer: Promise<void>;
        try {
          answer = isRemoval(id, change) ? collection.remove(id) : collection.set(id, change);
        } catch (error) {
          // Failing before Firestore took it (T5c, R3-001) is a refusal like any other.
          answer = Promise.reject(error as Error);
        }
        const finished = (refusal: boolean) => {
          if (written.get(id) === change) written.delete(id);
          // Only that version: one made here meanwhile is still sent, and tells its own caller.
          if (version !== versionOf(id)) return;
          const stillHeld = isHeld(id, change);
          // Another tab holds a newer change of the item, which replaces this one.
          if (!stillHeld && heldDraft(id) !== undefined) return;
          if (stillHeld) answered.set(id, { version, change });
          // Even once the cache had it and it left the queue, as the server may refuse it long
          // after.
          if (refusal && version === 0) refusedEarlier(id, change);
        };
        // Attached before the outbox hears the answer, so it is recorded by then; the version then
        // leaves the queue once the outbox has passed the answer on to its caller.
        answer
          .then(
            () => {
              finished(false);
            },
            () => {
              finished(true);
            },
          )
          .then(() => outbox.flushNow())
          .catch((error: unknown) => {
            console.error(`Sending held ${what} after the server answered failed`, error);
          });
        return answer;
      },
      // An item the cache holds may be an older version, or one another device has changed since:
      // it never stands for a held one by itself. A held change is done once the server has
      // answered that very version, or once this page has written that very version and the cache
      // shows it: Firestore's own pending writes then carry it, offline too, and its caller still
      // hears the server's answer. Sending one not yet answered again is harmless: it replaces the
      // whole item with the same values.
      async has(id) {
        const justHanded = handingOver.delete(id);
        const done = answered.get(id);
        if (done && done.version === versionOf(id) && isHeld(id, done.change)) {
          answered.delete(id);
          written.delete(id);
          return true;
        }
        const held = heldDraft(id);
        if (held === undefined) return false;
        const sent = written.get(id);
        // Not sent yet; one that replaced another while it was handed over waits for its own turn.
        if (sent === undefined || !same(id, sent, held)) {
          return justHanded ? false : isOutdated(id, held);
        }
        if (!(await collection.shows(id, isRemoval(id, sent) ? null : sent))) return false;
        // Read again after the wait: a refusal may have come meanwhile.
        if (written.get(id) !== sent) return false;
        written.delete(id);
        unwaited.delete(id);
        return true;
      },
    },
  });

  /** Holds the change on this device, then hands it to Firestore. */
  const make = async (id: string, change: Held): Promise<Change> => {
    // A new version, even if it is the same as one the server has answered.
    versions.set(id, versionOf(id) + 1);
    answered.delete(id);
    if (ready && isRemoval(id, change)) unwaited.add(id);
    else unwaited.delete(id);
    // A change of this item still held here sends this version instead, and answers for both.
    const earlier = answers.get(id);
    const answer = earlier && outbox.revise(id, change) ? earlier : outbox.add(change, id);
    const made = answerLater(answer);
    if (answer !== earlier) {
      answers.set(id, answer);
      const forget = () => {
        if (answers.get(id) === answer) answers.delete(id);
      };
      answer.then(forget, forget);
    }
    // Handed to Firestore's cache now, where a sign-out in another tab waits for the server.
    await outbox.flushNow();
    return made;
  };

  /** Without a place to hold it: given to Firestore at once, which keeps it once it starts. */
  const removeNow = async (id: string): Promise<Change> => {
    versions.set(id, versionOf(id) + 1);
    outbox.cancel(id);
    written.delete(id);
    answered.delete(id);
    // Also covers a write that was already on its way when it was cancelled.
    const removed = answerLater(collection.remove(id));
    // Firestore answers in order, so once this read answers, the removal is in the cache.
    await collection.shows(id, null).catch(() => undefined);
    return removed;
  };

  return {
    subscribe: outbox.subscribe,
    flushNow: outbox.flushNow,
    save: make,
    remove(id, was) {
      if (!removals) return removeNow(id);
      return make(id, was === undefined ? { id, removed: true } : { id, removed: true, was });
    },
    held: () => store.load(),
  };
}
