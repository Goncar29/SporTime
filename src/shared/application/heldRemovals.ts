import type { SubscribeToNewest } from "./liveList";
import { withOutbox, type HeldWrites, type Outbox, type OutboxStore, type Pending } from "./outbox";

/**
 * That an item is to be removed, as this device holds it until Firestore has it. Always said by
 * name: a held value that cannot be read never stands for a removal (silent-data-loss D3).
 */
export interface Removal {
  id: string;
  removed: true;
  /** The item removed, as this device knew it; none when it did not. */
  was?: unknown;
  /** When it was removed, by this device's clock (T2d). */
  at?: number;
}

/** Where removals are held, which also tells whether they may have been discarded. */
export interface HeldRemovals extends OutboxStore<Removal> {
  /**
   * What the removals held now belong to: it changes when they are discarded or the account's
   * session ends, in any tab. Null while they may be discarded before anyone is told. Without it,
   * one no longer held was always sent or replaced.
   */
  session?: () => string | null;
  /**
   * Calls `listener` with the id of each item another tab removes, also when that removal has been
   * sent and dropped by the time this tab is told. Returns the unsubscribe function.
   */
  onRemovedElsewhere?: (listener: (id: string) => void) => () => void;
}

/** Exactly the marker of this item's removal, and nothing else. */
export const isRemoval = (id: string, raw: unknown): raw is Removal =>
  typeof raw === "object" &&
  raw !== null &&
  (raw as Partial<Removal>).removed === true &&
  (raw as Partial<Removal>).id === id &&
  ["undefined", "number"].includes(typeof (raw as Partial<Removal>).at) &&
  Object.keys(raw).every((key) => ["id", "removed", "was", "at"].includes(key));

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
 * version that knows of no removals: the save wins, and the removal is erased at once, as that
 * version sends the save and drops it without a word of the removal (D4).
 */
export function withHeldRemovals<Draft>(
  saves: OutboxStore<Draft>,
  removals: OutboxStore<Removal>,
): OutboxStore<Draft | Removal> {
  const isRemovalItem = (item: Pending<Draft | Removal>): item is Pending<Removal> =>
    isRemoval(item.id, item.draft);
  return {
    load() {
      // Read in this order, which `put` relies on: a removal seen here had already dropped the
      // save before it, so a save seen after it is a later one, whatever other tabs do meanwhile.
      const removed = removals.load();
      const saved = saves.load();
      const ids = new Set(saved.map(({ id }) => id));
      removed.forEach(({ id }) => {
        if (ids.has(id)) removeFrom(removals, id);
      });
      return [...saved, ...removed.filter(({ id }) => !ids.has(id))];
    },
    save(items) {
      saves.save(items.filter((item) => !isRemovalItem(item)) as Pending<Draft>[]);
      removals.save(items.filter(isRemovalItem));
    },
    put(item) {
      if (isRemovalItem(item)) {
        // In this order, so no tab reading in between finds both and erases the removal.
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

/**
 * That a save held from an earlier visit was handed to Firestore, so that its refusal, which may
 * come much later, is told only if the item has not changed since (T2c). Kept under a token of its
 * own for each hand-over, as two tabs may hand the same save over.
 */
export interface HandedOver {
  item: string;
  /** When, to erase the oldest first. */
  at: number;
}

/** Far more than are ever waited for at once: what is left by pages that closed is erased. */
const MOST_HANDED_OVER = 100;

function memoryStore<Draft>(): OutboxStore<Draft> {
  let items: Pending<Draft>[] = [];
  return {
    load: () => items,
    save(next) {
      items = next;
    },
  };
}

/** The marks of the saves handed over, in every tab of this device. */
function createMarks(store: OutboxStore<HandedOver>) {
  let last = 0;
  const erase = (marks: Pending<HandedOver>[]) => {
    marks.forEach(({ id }) => {
      removeFrom(store, id);
    });
  };
  return {
    /** Leaves one and returns its token. */
    leave(item: string): string {
      last = Math.max(Date.now(), last + 1);
      const token = `${String(last)}-${String(Math.random())}`;
      putIn(store, { id: token, draft: { item, at: last } });
      const oldestFirst = [...store.load()].sort((a, b) => a.draft.at - b.draft.at);
      erase(oldestFirst.slice(0, Math.max(0, oldestFirst.length - MOST_HANDED_OVER)));
      return token;
    },
    /** Erases one, and says whether it was still there. */
    take(token: string): boolean {
      const there = store.load().some(({ id }) => id === token);
      if (there) removeFrom(store, token);
      return there;
    },
    /** Erases every one of an item, once it changed or its refusal was told. */
    forget(item: string) {
      erase(store.load().filter(({ draft }) => draft.item === item));
    },
  };
}

const FIRST_RETRY_MS = 1_000;
const LAST_RETRY_MS = 30_000;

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
     * held, and asked again. Nothing else waits for the answer. Without it, a removal is made
     * however long it waited.
     */
    outdated?: (id: string, removal: Removal) => Promise<boolean>;
  };
  /** How to wait before asking `outdated` again; without it, only the next flush asks. */
  retry?: {
    wait: (ms: number) => Promise<void>;
    connectivity: { isOnline: () => boolean; whenOnline: () => Promise<void> };
  };
  /**
   * The server refused a save held from an earlier page load, which no caller is waiting to hear
   * of; told once for each, however late the answer comes, unless the item changed since.
   */
  onEarlierSaveRefused?: (id: string) => void;
  /** Where the marks of those saves are kept, for every tab. Without one, for this page alone. */
  handed?: OutboxStore<HandedOver> | undefined;
  /** What the items are, for the developer's log. */
  what: string;
  /** Only for items created under a new id each; the others are saved whole under a known one. */
  created?: {
    newId: () => string;
    /** As the outbox's own option. */
    saysBeforeAnswer?: boolean | undefined;
  };
}

/** The server's answer to a change, kept apart so that nobody waits for it by accident. */
export interface Change {
  answer: Promise<void>;
}

export interface RemovableItems<T, Draft> extends HeldWrites {
  /** Also waits for what the server was asked about the removals held, so as to send them. */
  flushNow: () => Promise<number>;
  subscribe: SubscribeToNewest<T>;
  /** Resolves once Firestore's cache has it, or it cannot be handed over now. */
  save: (id: string, draft: Draft) => Promise<Change>;
  /** Resolves like `save`; `was` is the item, as far as this device knows it. */
  remove: (id: string, was?: unknown) => Promise<Change>;
  /** Every change still held here, saves and removals. */
  held: () => Pending<Draft | Removal>[];
}

/** What createCreatedItems builds on. */
export interface CreatedItemsCore<T, Draft> extends Omit<RemovableItems<T, Draft>, "save"> {
  /** Creates an item. Resolves like the changes of the others. */
  add: (draft: Draft) => Promise<Change>;
  /** Asked only of items not being removed: a removal is held in it like a save. */
  outbox: Pick<Outbox<T, Draft>, "revise" | "follow">;
  /** Whether the item is being removed, here or in another tab. */
  isRemoved: (id: string) => boolean;
  /**
   * How many times this page has known of a removal of the item, its own or another tab's, so that
   * whoever waited can tell one that came and went meanwhile.
   */
  timesRemoved: (id: string) => number;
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
export function createRemovableItems<T extends { id: string }, Draft>(
  options: Omit<Options<T, Draft>, "created">,
): RemovableItems<T, Draft> {
  const { subscribe, flushNow, save, remove, held } = createItems<T, Draft>(options);
  return { subscribe, flushNow, save, remove, held };
}

/**
 * The same removals for items created under a new id each and then edited where they are stored
 * (durable-removals D4, D6). The saves go as through any outbox: a copy of one in Firestore's cache
 * does mean that it was sent. An id is never used again, so nothing follows a removal but another
 * one, and whatever waited here for the item is settled by it.
 */
export function createCreatedItemsCore<T extends { id: string }, Draft>(
  options: Options<T, Draft> & Required<Pick<Options<T, Draft>, "created">>,
): CreatedItemsCore<T, Draft> {
  const { save: _save, ...items } = createItems<T, Draft>(options);
  return items;
}

function createItems<T extends { id: string }, Draft>({
  store: saves,
  removals,
  parse,
  newestFirst,
  whenReady,
  collection,
  retry,
  onEarlierSaveRefused,
  handed = memoryStore(),
  what,
  created,
}: Options<T, Draft>): RemovableItems<T, Draft> & CreatedItemsCore<T, Draft> {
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
  const marks = createMarks(handed);
  /** The removals made on this page with the account ready, which never waited here. */
  const unwaited = new Set<string>();
  /** How many times each item was known to be removed; only for created ones. */
  const removedTimes = new Map<string, number>();
  const countRemoval = (id: string) => {
    if (created) removedTimes.set(id, (removedTimes.get(id) ?? 0) + 1);
  };
  let ready = false;
  const nowReady = async () => {
    ready = await whenReady();
    return ready;
  };
  // Asked only where a removal that waited is treated apart.
  if (removals && collection.outdated) void nowReady().catch(() => undefined);

  /** The removals made here and not handed to Firestore by this page, each with its session. */
  const waitingHere = new Map<string, { removal: Removal; session: string | null }>();
  const session = () => (removals?.session ? removals.session() : "");
  /**
   * Another tab may send a removal made here, or replace it with a later change, and then nobody
   * here hears an answer: it settles, as it is not lost. One that was discarded never does, which
   * is how the user is told (T2d).
   */
  const settleTakenOver = () => {
    waitingHere.forEach(({ removal, session: madeIn }, id) => {
      if (isHeld(id, removal)) return;
      waitingHere.delete(id);
      if (madeIn !== null && session() === madeIn) outbox.settle(id);
    });
    if (waitingHere.size === 0) stopFollowing();
  };
  let following: (() => void) | undefined;
  const stopFollowing = () => {
    following?.();
    following = undefined;
  };
  /** Hands over what is held, and looks at what no longer is. */
  const flush = async () => {
    const left = await outbox.flushNow();
    settleTakenOver();
    return left;
  };

  /** The removals that waited and the server said may still be made, until they are sent. */
  const cleared = new Map<string, Removal>();
  /** The questions the server has not answered; they never reject. */
  const questions = new Map<string, Promise<void>>();
  let retryIn = FIRST_RETRY_MS;
  let willRetry = false;
  const askAgainLater = async () => {
    if (!retry || willRetry) return;
    willRetry = true;
    if (retry.connectivity.isOnline()) {
      await retry.wait(retryIn);
      retryIn = Math.min(retryIn * 2, LAST_RETRY_MS);
    }
    // Also when it went offline during the wait.
    if (!retry.connectivity.isOnline()) {
      await retry.connectivity.whenOnline();
      retryIn = FIRST_RETRY_MS;
    }
    willRetry = false;
    await flushAgain();
  };
  /**
   * Asks the server about a removal that waited, apart from the queue: a save made meanwhile, a
   * guard or a sign-out never waits behind the question. The next flush sends it, if it may be.
   */
  const ask = (id: string, removal: Removal, outdated: NonNullable<typeof collection.outdated>) => {
    if (questions.has(id)) return;
    const asked = outdated(id, removal)
      .then(
        (isOutdated) => {
          retryIn = FIRST_RETRY_MS;
          // Read again after the wait: a later change may have replaced it.
          if (isHeld(id, removal)) {
            if (isOutdated) outbox.cancel(id);
            else cleared.set(id, removal);
          }
          return true;
        },
        (error: unknown) => {
          // Once for each time the server is out of reach, not for each try.
          if (retryIn === FIRST_RETRY_MS) {
            console.error("A pending write could not be stored", error);
          }
          return false;
        },
      )
      .then((answered) => {
        questions.delete(id);
        // Not awaited: whoever waits for the question flushes too.
        void (answered ? flushAgain() : askAgainLater());
      });
    questions.set(id, asked);
  };

  const outbox = withOutbox<T, Held>({
    store,
    whenReady: nowReady,
    parse,
    removes: isRemoval,
    newestFirst,
    saysBeforeAnswer: created?.saysBeforeAnswer ?? false,
    collection: {
      subscribe: collection.subscribe,
      newId:
        created?.newId ??
        (() => {
          throw new Error("These items are always saved under their own id");
        }),
      put(id, change) {
        if (created && !isRemoval(id, change)) return collection.set(id, change);
        const { outdated } = collection;
        const waited = isRemoval(id, change) && !unwaited.has(id);
        if (outdated && waited && !(cleared.has(id) && same(id, cleared.get(id), change))) {
          ask(id, change, outdated);
          // Not given to Firestore yet: its caller hears of the hand-over that follows.
          return new Promise<void>(() => undefined);
        }
        cleared.delete(id);
        waitingHere.delete(id);
        const version = versionOf(id);
        const isEarlierSave = version === 0 && !isRemoval(id, change);
        const mark = onEarlierSaveRefused && isEarlierSave ? marks.leave(id) : null;
        written.set(id, change);
        let answer: Promise<void>;
        try {
          answer = isRemoval(id, change) ? collection.remove(id) : collection.set(id, change);
        } catch (error) {
          // Failing before Firestore took it (T5c, R3-001) is a refusal like any other.
          answer = Promise.reject(error as Error);
        }
        const finished = (refusal: boolean) => {
          if (written.get(id) === change) written.delete(id);
          // Its own mark goes whatever the answer; gone already, the item changed since.
          const unchanged = mark !== null && marks.take(mark);
          // Only that version: one made here meanwhile is still sent, and tells its own caller.
          if (version !== versionOf(id)) return;
          const stillHeld = isHeld(id, change);
          // Another tab holds a newer change of the item, which replaces this one, and may be of
          // a version that knows of no marks.
          if (!stillHeld && heldDraft(id) !== undefined) return;
          if (stillHeld) answered.set(id, { version, change });
          // Even once the cache had it and it left the queue, as the server may refuse it long
          // after.
          if (refusal && unchanged) {
            marks.forget(id);
            onEarlierSaveRefused?.(id);
          }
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
        const done = answered.get(id);
        if (done && done.version === versionOf(id) && isHeld(id, done.change)) {
          answered.delete(id);
          written.delete(id);
          return true;
        }
        const held = heldDraft(id);
        if (created && !isRemoval(id, held)) return collection.shows(id, held as Draft);
        if (held === undefined) return false;
        const sent = written.get(id);
        // Not sent yet, or it replaced another while that was handed over.
        if (sent === undefined || !same(id, sent, held)) return false;
        if (!(await collection.shows(id, isRemoval(id, sent) ? null : sent))) return false;
        // Read again after the wait: a refusal may have come meanwhile.
        if (written.get(id) !== sent) return false;
        written.delete(id);
        unwaited.delete(id);
        return true;
      },
    },
  });

  /** A flush nobody waits for. */
  async function flushAgain() {
    await flush().catch((error: unknown) => {
      console.error(`Sending held ${what} failed`, error);
    });
  }

  /**
   * Handed to Firestore's cache now, where a sign-out in another tab waits for the server. Settled
   * before the account is ready, another tab took the change over, or a removal of the item
   * replaced it: nothing is left to wait for.
   */
  const handedOver = async (answer: Promise<void>) => {
    const flushed = flush();
    const settled = answer.catch(() => undefined);
    await Promise.race([flushed, settled.then(() => (ready ? flushed : undefined))]);
  };

  /** Holds the change on this device, then hands it to Firestore. */
  const make = async (id: string, change: Held): Promise<Change> => {
    // A new version, even if it is the same as one the server has answered.
    versions.set(id, versionOf(id) + 1);
    answered.delete(id);
    marks.forget(id);
    if (ready && isRemoval(id, change)) unwaited.add(id);
    else unwaited.delete(id);
    if (created && !answers.has(id)) {
      // Whoever waits for the save or an edit it replaces has nothing left to hear.
      outbox.settle(id);
      countRemoval(id);
    }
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
    if (isRemoval(id, change)) {
      waitingHere.set(id, { removal: change, session: session() });
      following ??= store.subscribe?.(settleTakenOver);
    } else waitingHere.delete(id);
    await handedOver(answer);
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

  /** Set while this page waits to send what another tab removed. */
  let willSend = false;
  /**
   * Another tab removed an item: what this page waits to hear of it is superseded, and it sends the
   * removal too, as that tab may be closed or stalled. After a while, as most are sent at once.
   */
  const hearRemoval = async (id: string) => {
    // Removed here too, this page's own removal hears of it.
    if (!answers.has(id)) {
      countRemoval(id);
      outbox.settle(id);
    }
    if (willSend || !retry) return;
    willSend = true;
    await retry.wait(FIRST_RETRY_MS);
    willSend = false;
    await flushAgain();
  };
  if (created && removals) {
    removals.load().forEach(({ id }) => {
      countRemoval(id);
    });
    removals.onRemovedElsewhere?.((id) => void hearRemoval(id));
  }

  return {
    outbox,
    async add(draft) {
      const answer = outbox.add(draft);
      const made = answerLater(answer);
      await handedOver(answer);
      return made;
    },
    isRemoved: (id) => isRemoval(id, heldDraft(id)),
    timesRemoved: (id) => removedTimes.get(id) ?? 0,
    subscribe: outbox.subscribe,
    async flushNow() {
      const left = await flush();
      if (left === 0 || questions.size === 0) return left;
      await Promise.all(questions.values());
      return flush();
    },
    save: make,
    remove(id, was) {
      if (!removals) return removeNow(id);
      // Removed again while it waits, it still counts from the first time.
      const earlier = heldDraft(id);
      const at = isRemoval(id, earlier) && earlier.at !== undefined ? earlier.at : Date.now();
      return make(id, { id, removed: true, ...(was !== undefined && { was }), at });
    },
    held: () => store.load(),
  };
}
