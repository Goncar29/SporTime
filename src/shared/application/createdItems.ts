import { storeFailureCode } from "../domain/storeFailure";
import { createHeldEdits, type Edit, type EditStore, type HeldEdits } from "./heldEdits";
import {
  createCreatedItemsCore,
  isRemoval,
  type CreatedItemsCore,
  type HeldRemovals,
  type Removal,
} from "./heldRemovals";
import type { SubscribeToNewest } from "./liveList";
import type { HeldWrites, OutboxStore, Pending } from "./outbox";
import type { Retry } from "./serverQuestions";
import { createUnmadeEdits, type UnmadeEdit, type UnmadeEdits } from "./unmadeEdits";

/** Where the edits of items Firestore has are held, as main.tsx wires it. */
export interface EditsDurability {
  /**
   * Edits Firestore's cache does not have yet, kept across page loads (durable-edits D2, D8).
   * Without a place for them, or for those not made, an edit is given to Firestore at once.
   */
  edits?: EditStore | undefined;
  /** The edits that could not be made, until the user is told (durable-edits S4). */
  unmade?: OutboxStore<UnmadeEdit> | undefined;
  /**
   * Calls `listener` when another tab changes a held save, which an edit may be waiting on, with
   * what it writes, if anything.
   */
  onSaveElsewhere?:
    | ((listener: (written: Pending<unknown> | null) => void) => () => void)
    | undefined;
}

interface Options<T, Draft> extends EditsDurability {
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
    /** The document as the local cache has it; rejects or is undefined when it does not. */
    cached: (id: string) => Promise<unknown>;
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
  /** How to wait before asking the server about a removal or an edit again. */
  retry: Retry;
  /** What an edit of an item being removed is refused with. */
  gone: () => Error;
  /** Tells why Firestore refused an edit made where the item is stored; the outbox's are saves. */
  explainRefusal: (id: string, error: unknown) => Promise<unknown>;
  /** How the user knows an item, to tell of an edit that was not made. */
  describe: (item: T) => Pick<UnmadeEdit, "name" | "finishedAt">;
  /** What the items are, for the developer's log. */
  what: string;
}

export interface CreatedItems<T, Draft> extends HeldWrites {
  subscribe: SubscribeToNewest<T>;
  /**
   * Settles when the server answers, like the others here. Under an id of its own, one added again
   * is still one item, and `onHeld` tells that this device holds it, long before the answer.
   */
  add: (draft: Draft, under?: { id: string; onHeld: () => void }) => Promise<void>;
  /**
   * Changes an item where it is: in the outbox, or in Firestore, at once when the account is ready.
   * Before that, the edit is held on this device and made only if the server still has a version
   * known here; otherwise it rejects as `changed-elsewhere` or as gone (durable-edits D3, D4). One
   * being removed is refused, in any tab; one removed while the edit waits is not brought back, and
   * the edit just ends.
   */
  update: (id: string, draft: Draft) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** The edits not made that nobody was told of; none without a place for them. */
  unmadeEdits?: UnmadeEdits;
  /** Saves and removals still held here. */
  held: () => Pending<Draft | Removal>[];
  /** Whether this page knows of a removal of the item, held now or made since it loaded. */
  wasRemoved: (id: string) => boolean;
  /** The items being removed here, whichever tab or visit removed them. */
  removing: () => Removing<T>[];
  /** The items edited here whose edit Firestore does not have yet, whichever tab made it. */
  editing: () => Editing<T>[];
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

export interface Editing<T> {
  id: string;
  edited: T;
  /** The item as this device knew it: the edit is made over any of these, and over no other. */
  versions: T[];
  isOver: (stored: T) => boolean;
  /** The one of those the server has now; null with none. Rejects when it cannot be asked. */
  stored: () => Promise<T | null>;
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
 * removed (durable-removals D6). A removal or an edit is held on this device like a save until
 * Firestore has it, and one that waited is made only after asking the server that the item is still
 * one of the versions this device knew when it was made: in doubt, the item stays as it is there
 * (durable-removals D3, durable-edits D4). Of the changes held of one item, the last wins.
 */
export function createCreatedItems<T extends { id: string }, Draft>({
  store,
  removals,
  edits: editStore,
  unmade,
  onSaveElsewhere,
  parse,
  newestFirst,
  saysBeforeAnswer,
  whenReady,
  guard = runAtOnce,
  collection,
  retry,
  gone,
  explainRefusal,
  describe,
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
   * The versions this device made since this page loaded, here or in another tab, and the held ones
   * they replaced: until Firestore tells of the last, what the server has may be any of them.
   */
  const madeHere = new Map<string, unknown[]>();
  const noteMade = (id: string, ...versions: unknown[]) => {
    madeHere.set(id, [...(madeHere.get(id) ?? []), ...versions]);
  };
  /** How many times each item was edited on this page: only the end of the last edit is told. */
  const edited = new Map<string, number>();

  /** Whether Firestore has told this page anything. */
  let hasTold = false;

  const versionsOf = (id: string, { was }: Pick<Removal | Edit, "was">): T[] =>
    (Array.isArray(was) ? was : []).flatMap((version) => parse(id, version) ?? []);
  /** In doubt, as with one this app cannot read, it is not one of them. */
  const isSame = (id: string, a: unknown, b: unknown) => {
    const version = versionOf(id, a);
    return version !== null && version === versionOf(id, b);
  };
  const isOneOf = (id: string, versions: unknown[], stored: unknown) =>
    versions.some((version) => isSame(id, stored, version));

  /** Firestore answers in order, so once this read answers, the change before it is in the cache. */
  const inLocalCache = (id: string) => isCached(id).catch(() => undefined);

  const unmadeEdits = unmade && createUnmadeEdits(unmade);
  const edits: HeldEdits<Draft> | undefined =
    editStore &&
    unmadeEdits &&
    createHeldEdits<Draft>({
      store: editStore,
      unmade: unmadeEdits,
      whenReady,
      retry,
      collection: {
        update: collection.update,
        cached: collection.cached,
        stored: collection.stored,
      },
      isSame,
      isRemoved: (id) => (removals?.load() ?? []).some((item) => item.id === id),
      turnOf: (id) => (edited.get(id) ?? 0) + items.timesRemoved(id),
      gone,
      explainRefusal,
      isGone: (error) => storeFailureCode(error) === "not-found",
      describe(id, was, last) {
        const item = [...was, last].flatMap((version) => parse(id, version) ?? [])[0];
        return item ? describe(item) : { name: "" };
      },
      onMadeElsewhere: noteMade,
      what,
    });
  /** The last edit followed here of each held save, with the session it was made in. */
  const following = new Map<string, { draft: Draft; session: string | null }>();
  /**
   * A save edited here was handed to Firestore by another tab, or discarded, and its answer will
   * never be heard here: the edit went with it, unless it was discarded, which it is never told.
   */
  const settleTakenSaves = () => {
    following.forEach(({ session }, id) => {
      if (store.load().some((item) => item.id === id) || items.outbox.isAnswering(id)) return;
      following.delete(id);
      if (session !== null && editStore?.session() === session) items.outbox.settle(id);
    });
  };

  const items: CreatedItemsCore<T, Draft> = createCreatedItemsCore<T, Draft>({
    store,
    removals,
    retry,
    whenReady,
    parse,
    newestFirst,
    what,
    created: {
      newId: collection.newId,
      saysBeforeAnswer,
      edited: edits && {
        load: () => edits.waiting().map(({ id, edited: draft }) => ({ id, draft })),
        stillTold: () =>
          hasTold
            ? []
            : [...told.values()]
                .filter(
                  ({ id }) => !heldItem(id) && !items.timesRemoved(id) && !unmadeEdits?.has(id),
                )
                .map((item) => ({ id: item.id, draft: item })),
        subscribe: edits.subscribe,
      },
      // Another tab may have sent the version before an edit of it, which is then still to be made,
      // or the edited one. Whoever made it here hears how it ends, but not of another tab's.
      onSentElsewhere({ id, draft, was }) {
        const isMine = isSame(id, following.get(id)?.draft, draft);
        if (was) edits?.keep(id, draft, [...was, draft], isMine);
      },
    },
    collection: {
      subscribe: (onData, onError, newest) =>
        collection.subscribe(
          (stored) => {
            hasTold = true;
            stored.forEach((item) => {
              if (isSame(item.id, madeHere.get(item.id)?.at(-1), item)) madeHere.delete(item.id);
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
  onSaveElsewhere?.((written) => {
    if (written) noteMade(written.id, written.draft);
    settleTakenSaves();
  });
  const heldItem = (id: string) => items.held().find((item) => item.id === id);
  /** Every version the server may have, as far as this device knows; none when nobody knows. */
  const knownVersions = (id: string): unknown[] => {
    const held = heldItem(id);
    const all = [
      // While an edit waits, it is what is told here, though the server may never have had it.
      ...(edits?.of(id)?.was ?? [told.get(id), ...(madeHere.get(id) ?? [])]),
      ...(held?.was ?? []),
      held?.draft,
    ].filter((version) => version !== undefined);
    const versions = new Map(all.map((version) => [versionOf(id, version), version]));
    versions.delete(null);
    return [...versions.values()];
  };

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
    flushNow() {
      // The saves first: only then it is known whether some of their edits are still to be made.
      const saves = async () => {
        const left = await items.flushNow();
        settleTakenSaves();
        return left;
      };
      return edits ? edits.flushNow(saves) : saves();
    },
    ...(unmadeEdits && { unmadeEdits }),
    held: items.held,
    wasRemoved: (id) => items.isRemoved(id) || items.timesRemoved(id) > 0,
    removing: () =>
      items.held().flatMap(({ id, draft }) => {
        if (!isRemoval(id, draft)) return [];
        const versions = versionsOf(id, draft);
        const isStored = async () => isOneOf(id, versions, await collection.stored(id));
        return [{ id, versions, isStored }];
      }),
    editing: () =>
      (edits?.waiting() ?? []).flatMap((edit) => {
        const { id } = edit;
        const item = parse(id, edit.edited);
        const versions = versionsOf(id, edit);
        const isOver = (stored: T) => isOneOf(id, versions, stored);
        const stored = async () => {
          const now = parse(id, await collection.stored(id));
          return now && isOver(now) ? now : null;
        };
        return item ? [{ id, edited: item, versions, isOver, stored }] : [];
      }),
    async add(draft, under) {
      const { answer } = await guard(() => {
        const added = items.add(draft, under?.id);
        // Told before any wait: the outbox holds it already.
        under?.onHeld();
        return added;
      });
      await answer;
    },
    async update(id, draft) {
      let removedBefore = 0;
      const removedMeanwhile = () =>
        items.isRemoved(id) || items.timesRemoved(id) !== removedBefore;
      let turn = 0;
      /** A later edit made here tells how it ended for both. */
      const isReplaced = () => edited.get(id) !== turn;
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
        turn = (edited.get(id) ?? 0) + 1;
        edited.set(id, turn);
        const was = knownVersions(id);
        const heldBefore = heldItem(id)?.draft;
        // Revised first, so a save still waiting in the outbox sends this version and never the old one.
        const heldHere = outbox.revise(id, draft, edits && was);
        // Firestore would only keep it in this page's memory (S2). One that replaces an edit still
        // waiting is made over the same versions as that one, so it asks as well (D4).
        if (!heldHere && edits && (!edits.isReady() || edits.of(id))) {
          return answerLater(edits.hold(id, draft, was));
        }
        noteMade(id, ...(heldBefore === undefined ? [] : [heldBefore]), draft);
        // Asked before any wait. Null when it was saved on this page: that save hears the answer.
        const followed = heldHere ? outbox.follow(id) : null;
        if (heldHere && edits) {
          edits.drop(id);
          if (followed) following.set(id, { draft, session: editStore?.session() ?? null });
          // The outbox finds out whether another tab sent it before this edit.
          return { followed };
        }
        // Once the outbox has handed it to Firestore, or it was never here, Firestore updates it.
        if (heldHere && !(await isCached(id))) return { followed };
        if (removedMeanwhile()) return ended;
        // Nothing of it waits here: a notice of an edit before it is over too.
        edits?.announce(id, draft);
        return updateStored();
      });
      if ("followed" in sent) {
        // The outbox sends this version, and a refusal is of a save: nothing was deleted elsewhere.
        if (!sent.followed) return;
        const isSent = await sent.followed.finally(() => following.delete(id));
        if (isSent) return;
        // Another tab handed Firestore the version before this one, so Firestore updates it.
        sent = await guard(() => {
          if (removedMeanwhile() || (edits && isReplaced())) return Promise.resolve(ended);
          return edits ? Promise.resolve(answerLater(edits.release(id))) : updateStored();
        });
      }
      try {
        await sent.answer;
      } catch (error) {
        // Refused because it was removed here or in another tab, which is what the user asked for.
        if (removedMeanwhile() || isReplaced()) return;
        throw await explainRefusal(id, error);
      }
    },
    async remove(id) {
      const { answer } = await guard(() => {
        const heldNow = heldItem(id)?.draft;
        // Everything it may be on the server; empty when nobody here knows what it was.
        const was = isRemoval(id, heldNow) ? heldNow.was : knownVersions(id);
        const removed = items.remove(id, was);
        // After the removal is held, which beats every edit made before it (D5).
        edits?.drop(id);
        return removed;
      });
      await answer;
    },
  };
}
