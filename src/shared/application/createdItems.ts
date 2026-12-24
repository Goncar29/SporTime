import { createCreatedItemsCore, isRemoval, type HeldRemovals, type Removal } from "./heldRemovals";
import type { SubscribeToNewest } from "./liveList";
import type { HeldWrites, OutboxStore, Pending } from "./outbox";

interface Options<T, Draft> {
  /** Items saved on this device and not yet handed to Firestore. */
  store: OutboxStore<Draft>;
  /**
   * Items removed on this device and not yet handed to Firestore. Without a place for them a
   * removal is only in this page's memory, wherever it waits, so Firestore is given it at once.
   */
  removals?: HeldRemovals | undefined;
  parse: (id: string, draft: unknown) => T | null;
  newestFirst: (a: T, b: T) => number;
  /** As the outbox's own option. */
  saysBeforeAnswer?: boolean;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: (<R>(write: () => Promise<R>) => Promise<R>) | undefined;
  collection: {
    subscribe: SubscribeToNewest<T>;
    newId: () => string;
    /** Creates the document. Settles when the server answers, which never happens offline. */
    set: (id: string, draft: Draft) => Promise<void>;
    /** Changes a document that exists, and is refused when there is none. Settles like `set`. */
    update: (id: string, draft: Draft) => Promise<void>;
    /** Settles like `set`. */
    remove: (id: string) => Promise<void>;
    /** Whether the local cache, which answers in order, has the document. */
    isCached: (id: string) => Promise<boolean>;
    /**
     * The document as the server has it, with this device's queued writes on top, or undefined
     * when it is gone. Rejects when the server cannot be asked now.
     */
    stored: (id: string) => Promise<unknown>;
    /** An item as `parse` reads it once stored, so that two forms of one version compare equal. */
    asStored: (draft: Draft) => unknown;
    /**
     * Whether a removal must still be made though its document is gone, because something that
     * would bring the item back is left. Without it, nothing is.
     */
    leavesSomething?: (id: string, versions: T[]) => Promise<boolean>;
  };
  /** How to wait before asking the server about a removal again. */
  retry: {
    wait: (ms: number) => Promise<void>;
    connectivity: { isOnline: () => boolean; whenOnline: () => Promise<void> };
  };
  /** What an edit of an item being removed is refused with. */
  gone: () => Error;
  /** Tells why Firestore refused an edit made where the item is stored; the outbox's are saves. */
  explainRefusal: (id: string, error: unknown) => Promise<unknown>;
  /** What the items are, for the developer's log. */
  what: string;
}

export interface CreatedItems<T, Draft> extends HeldWrites {
  subscribe: SubscribeToNewest<T>;
  /** Settles when the server answers, like the others here. */
  add: (draft: Draft) => Promise<void>;
  /**
   * Changes an item where it is: in the outbox, or in Firestore. One being removed is refused, in
   * any tab; one removed while the edit waits is not brought back, and the edit just ends.
   */
  update: (id: string, draft: Draft) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Every change still held here, saves and removals. */
  held: () => Pending<Draft | Removal>[];
  /** Whether this page knows of a removal of the item, held now or made since it loaded. */
  wasRemoved: (id: string) => boolean;
  /** The items being removed here, whichever tab or visit removed them. */
  removing: () => Removing<T>[];
}

export interface Removing<T> {
  id: string;
  /** The item as this device knew it: any of these is what the removal removes. */
  versions: T[];
  /**
   * Whether the server still has one of those: it has not when the item is gone or was changed
   * elsewhere since, and then it is not removed. Rejects when the server cannot be asked.
   */
  isStored: () => Promise<boolean>;
}

const runAtOnce = <R>(write: () => Promise<R>) => write();

/** The server's answer, kept apart so the guard does not wait for it. */
function answerLater(answer: Promise<void>): { answer: Promise<void> } {
  // Read after the guard ends; until then a refusal must not count as unhandled.
  answer.catch(() => undefined);
  return { answer };
}

/**
 * Saved workouts, routines and history sessions: created under a new id, edited in place and
 * removed (durable-removals D6). A removal is held on this device like a save until Firestore has
 * it, and one that waited is made only after asking the server that the item is still one of the
 * versions this device knew when it was removed: in doubt, the item stays (D3).
 */
export function createCreatedItems<T extends { id: string }, Draft>({
  store,
  removals,
  parse,
  newestFirst,
  saysBeforeAnswer,
  whenReady,
  guard = runAtOnce,
  collection,
  retry,
  gone,
  explainRefusal,
  what,
}: Options<T, Draft>): CreatedItems<T, Draft> {
  const { isCached } = collection;
  const versionOf = (id: string, raw: unknown): string | null => {
    const item = parse(id, raw);
    return item && JSON.stringify(parse(id, collection.asStored(item as unknown as Draft)));
  };

  /** Each item as this page last told of it, from Firestore or from what was held. */
  const told = new Map<string, T>();
  /**
   * The versions edited here, and the held ones they replaced: until Firestore tells of the last,
   * what the server has may be any of them.
   */
  const editedHere = new Map<string, unknown[]>();

  const versionsOf = (id: string, { was }: Removal): T[] =>
    (Array.isArray(was) ? was : []).flatMap((version) => parse(id, version) ?? []);
  /** In doubt, as with one this app cannot read, it is not one of them. */
  const isOneOf = (id: string, versions: T[], stored: unknown) => {
    const now = versionOf(id, stored);
    return now !== null && versions.some((version) => versionOf(id, version) === now);
  };

  const items = createCreatedItemsCore<T, Draft>({
    store,
    removals,
    retry,
    whenReady,
    parse,
    newestFirst,
    what,
    created: { newId: collection.newId, saysBeforeAnswer },
    collection: {
      subscribe: (onData, onError, newest) =>
        collection.subscribe(
          (stored) => {
            stored.forEach((item) => {
              const last = editedHere.get(item.id)?.at(-1);
              if (last && versionOf(item.id, last) === versionOf(item.id, item)) {
                editedHere.delete(item.id);
              }
            });
            onData(stored);
          },
          onError,
          newest,
        ),
      set: collection.set,
      remove: collection.remove,
      shows: async (id, saved) => (await isCached(id)) === (saved !== null),
      async outdated(id, removal) {
        const versions = versionsOf(id, removal);
        const stored = await collection.stored(id);
        if (stored === undefined) return !(await collection.leavesSomething?.(id, versions));
        return !isOneOf(id, versions, stored);
      },
    },
  });
  const { outbox } = items;
  const heldDraft = (id: string) => items.held().find((item) => item.id === id)?.draft;

  /** Firestore answers in order, so once this read answers, the change before it is in the cache. */
  const inLocalCache = (id: string) => isCached(id).catch(() => undefined);

  return {
    subscribe: (onData, onError, newest) =>
      items.subscribe(
        (all, ...news) => {
          all.forEach((item) => {
            told.set(item.id, item);
          });
          onData(all, ...news);
        },
        onError,
        newest,
      ),
    flushNow: items.flushNow,
    held: items.held,
    wasRemoved: (id) => items.isRemoved(id) || items.timesRemoved(id) > 0,
    removing: () =>
      items.held().flatMap(({ id, draft }) => {
        if (!isRemoval(id, draft)) return [];
        const versions = versionsOf(id, draft);
        const isStored = async () => isOneOf(id, versions, await collection.stored(id));
        return [{ id, versions, isStored }];
      }),
    async add(draft) {
      const { answer } = await guard(() => items.add(draft));
      await answer;
    },
    async update(id, draft) {
      let removedBefore = 0;
      const removedMeanwhile = () =>
        items.isRemoved(id) || items.timesRemoved(id) !== removedBefore;
      const updateStored = async () => {
        // An update, unlike a save, is refused for an item deleted elsewhere instead of bringing
        // it back.
        const updated = answerLater(collection.update(id, draft));
        await inLocalCache(id);
        return updated;
      };
      const ended = { answer: Promise.resolve() };
      let sent = await guard(async () => {
        if (items.isRemoved(id)) throw gone();
        removedBefore = items.timesRemoved(id);
        const heldBefore = heldDraft(id);
        editedHere.set(id, [
          ...(editedHere.get(id) ?? []),
          ...(heldBefore === undefined ? [] : [heldBefore]),
          draft,
        ]);
        // Revised first, so a save still waiting in the outbox sends this version and never the old one.
        const heldHere = outbox.revise(id, draft);
        // Asked before any wait. Null when it was saved on this page: that save hears the answer.
        const following = heldHere ? outbox.follow(id) : null;
        // Once the outbox has handed it to Firestore, or it was never here, Firestore updates it.
        if (heldHere && !(await isCached(id))) return { following };
        return removedMeanwhile() ? ended : updateStored();
      });
      if ("following" in sent) {
        // The outbox sends this version, and a refusal is of a save: nothing was deleted elsewhere.
        if (!sent.following || (await sent.following)) return;
        // Another tab handed Firestore the version before this one, so Firestore updates it.
        sent = await guard(() => (removedMeanwhile() ? Promise.resolve(ended) : updateStored()));
      }
      try {
        await sent.answer;
      } catch (error) {
        // Refused because it was removed here or in another tab, which is what the user asked for.
        if (removedMeanwhile()) return;
        throw await explainRefusal(id, error);
      }
    },
    async remove(id) {
      const { answer } = await guard(() => {
        const heldNow = heldDraft(id);
        // Everything it may be on the server; empty when nobody here knows what it was.
        const was = isRemoval(id, heldNow)
          ? heldNow.was
          : [told.get(id), ...(editedHere.get(id) ?? []), heldNow].filter(
              (version) => version !== undefined,
            );
        return items.remove(id, was);
      });
      await answer;
    },
  };
}
