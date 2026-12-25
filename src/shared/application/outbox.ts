import type { SubscribeToNewest } from "./liveList";

export interface Pending<Draft> {
  id: string;
  draft: Draft;
  /**
   * Only on a save edited while it was held: the versions before the edit, which another tab may
   * have sent (durable-edits D4). Kept beside the draft, where versions that do not know it never
   * look.
   */
  was?: unknown[];
}

/**
 * Edits held apart from this outbox, of items the collection has: each is told in place of what the
 * collection has of its item (durable-edits S3).
 */
export interface Edited {
  load: () => Pending<unknown>[];
  /**
   * What the lists told last, for as long as the collection has told nothing: another outbox may
   * have sent some of it since, and it is still there.
   */
  stillTold: () => Pending<unknown>[];
  /** Calls `listener` whenever they change. Returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
}

export interface OutboxStore<Draft> {
  load: () => Pending<Draft>[];
  /** Replaces everything held; `save([])` discards it all. */
  save: (items: Pending<Draft>[]) => void;
  /**
   * Adds or replaces one write without rewriting the others, so tabs sharing the store never
   * undo each other's changes. Without it, the outbox rewrites the whole list.
   */
  put?: (item: Pending<Draft>) => void;
  /** Drops one write without rewriting the others. */
  remove?: (id: string) => void;
  /** Calls `listener` when another tab changes what is held. Returns the unsubscribe function. */
  subscribe?: (listener: () => void) => () => void;
}

export interface DurableCollection<T, Draft> {
  /** Given `newest`, reads only that many of the newest items (T38); otherwise all of them. */
  subscribe: SubscribeToNewest<T>;
  newId: () => string;
  /** Settles when the server answers, which never happens offline. */
  put: (id: string, draft: Draft) => Promise<void>;
  /** Answers from the local cache, including writes still waiting for the server. */
  has: (id: string) => Promise<boolean>;
}

interface Options<T, Draft> {
  collection: DurableCollection<T, Draft>;
  store: OutboxStore<Draft>;
  parse: (id: string, draft: unknown) => T | null;
  /**
   * Whether a held draft removes its item: it is sent like any other, and until then the item is
   * told to nobody. Without it, every draft is an item.
   */
  removes?: (id: string, draft: unknown) => boolean;
  newestFirst: (a: T, b: T) => number;
  /**
   * Says "beforeAnswer" with what is told before the collection's first answer, for a list that
   * must not take it for the whole one.
   */
  saysBeforeAnswer?: boolean;
  /** Without it, what the collection has is told as it is. */
  edited?: Edited | undefined;
  /** A held write is about to be dropped because the collection had its item before it was sent. */
  onFound?: (item: Pending<Draft>) => void;
  /** Resolves true once the collection can accept writes for this account. */
  whenReady: () => Promise<boolean>;
}

/** Writes this device holds for an account before Firestore's own cache has them. */
export interface HeldWrites {
  /**
   * Tries now to hand every held write to the collection, and resolves to how many it still
   * holds. Zero means Firestore's local cache has them all, not that the server does.
   */
  flushNow: () => Promise<number>;
}

export interface Outbox<T, Draft> extends HeldWrites {
  /**
   * The collection's items, with the writes still held here; `newest` is passed on to the
   * collection, and every held write is shown whatever it asks for. One that removes an item the
   * collection reads leaves its place to an older one: as many more are asked for as are held when
   * the read starts, and `more` is said when that is not enough. The same goes for an edited one,
   * which may move past those read: then it is not told, as nobody knows here what is in between.
   *
   * The collection's listener stops for good after an error, so a failed read stays failed until
   * a new one answers: meanwhile what is held is told as "unread", and any change made here starts
   * the new read (silent-data-loss D2).
   */
  subscribe: SubscribeToNewest<T>;
  /**
   * Durable as soon as it returns. Settles when the server answers, so callers must not wait for it.
   * Written under `id` when the item has its own, otherwise under a new one.
   */
  add: (draft: Draft, id?: string) => Promise<void>;
  cancel: (id: string) => void;
  /**
   * Settles what was added or edited here under `id` and still waits, without touching what is
   * held: for a write that another tab took over, whose answer this one never hears, or that a
   * later one replaced.
   */
  settle: (id: string) => void;
  /**
   * Replaces the draft of a write still held here, so an edit made before it reached the
   * collection is the version sent. False when this outbox does not hold that write. `was` is kept
   * with it.
   */
  revise: (id: string, draft: Draft, was?: unknown[]) => boolean;
  /**
   * The server's answer to an edit of a write held from an earlier visit, which nobody on this
   * page waits for otherwise (silent-data-loss T2b). Called right after `revise`, before any wait.
   * Every edit of it until then shares the answer to the last one, and rejects when that is
   * refused. Resolves true once answered, or once the write is removed here; false when the write
   * was dropped because the collection had the item already, without this edit, which is then the
   * caller's to make. It never settles once another tab took the write away: that one may have
   * sent it or discarded it. Null for a write added on this page, whose `add` hears the answer.
   */
  follow: (id: string) => Promise<boolean> | null;
  /** Whether the last edit followed was sent from here, so its answer will be heard. */
  isAnswering: (id: string) => boolean;
}

/** One subscription to the outbox. */
interface Listener {
  /** Tells it what is known now. */
  refresh: () => void;
  /** Reads the collection again, only if its read failed and none was started since. */
  readAgain: () => void;
}

interface Waiter {
  resolve: () => void;
  reject: (error: unknown) => void;
}

/** The edits of one held write waiting for the server's answer. */
interface Following {
  settled: Promise<boolean>;
  resolve: (answered: boolean) => void;
  reject: (error: unknown) => void;
  /** The answer they wait for: null until the last of them is sent. */
  answer: Promise<void> | null;
}

/**
 * Firestore holds every local read and write until Firebase Auth finishes its
 * start-up lookup, which takes about 30 s on a stalled network, and a write
 * still held when the page goes away is lost. This keeps writes on the device
 * until Firestore's own cache has them, and shows them in the meantime.
 */
export function withOutbox<T extends { id: string }, Draft>({
  collection,
  store,
  parse,
  removes = () => false,
  newestFirst,
  saysBeforeAnswer = false,
  edited,
  onFound,
  whenReady,
}: Options<T, Draft>): Outbox<T, Draft> {
  const listeners = new Set<Listener>();
  /** The last read failed and none has answered since, so nobody told now knows the whole list. */
  let unanswered = false;
  /** Saves made here that wait for the server, each until it is answered. */
  const waiters = new Map<string, Waiter>();
  /** Edits made here of writes held from before, each until it is answered. */
  const followed = new Map<string, Following>();
  let queue = Promise.resolve();

  const readAgain = () => {
    listeners.forEach((listener) => {
      listener.readAgain();
    });
  };

  const changed = () => {
    listeners.forEach((listener) => {
      listener.refresh();
    });
    readAgain();
  };

  const hold = (item: Pending<Draft>) => {
    if (store.put) store.put(item);
    else {
      const items = store.load();
      store.save(
        items.some(({ id }) => id === item.id)
          ? items.map((each) => (each.id === item.id ? item : each))
          : [...items, item],
      );
    }
    changed();
  };

  const drop = (id: string) => {
    if (store.remove) store.remove(id);
    else store.save(store.load().filter((item) => item.id !== id));
    changed();
  };

  const held = (id: string) => store.load().find((item) => item.id === id);
  const sameDraft = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

  /** Ends following a write: a later edit of it hears its own answer. */
  const endFollowing = (id: string, end: (following: Following) => void) => {
    const following = followed.get(id);
    if (!following) return;
    followed.delete(id);
    end(following);
  };

  /** The edits of a write now wait for this answer, which is to the version they left. */
  const waitFor = (id: string, answer: Promise<void>) => {
    const following = followed.get(id);
    if (!following || following.answer === answer) return;
    following.answer = answer;
    const end = (how: (following: Following) => void) => {
      // Edited again meanwhile, it waits for the answer to that edit instead.
      if (followed.get(id)?.answer === answer) endFollowing(id, how);
    };
    answer.then(
      () => {
        end(({ resolve }) => {
          resolve(true);
        });
      },
      (error: unknown) => {
        end(({ reject }) => {
          reject(error);
        });
      },
    );
  };

  const send = async ({ id, draft }: Pending<Draft>) => {
    if (!removes(id, draft) && parse(id, draft) === null) {
      drop(id);
      return;
    }
    /** Whether a removal of the item has taken the place of this write. */
    const removedSince = () => {
      const now = held(id);
      return !removes(id, draft) && now !== undefined && removes(id, now.draft);
    };
    // Asked after the wait: that the collection has the item is no answer to its removal.
    if ((await collection.has(id)) && !removedSince()) {
      waiters.get(id)?.resolve();
      // Unless it was this very version, sent before, whose answer is still to come, or another
      // tab took it away meanwhile.
      if (held(id) && followed.get(id)?.answer === null) {
        endFollowing(id, ({ resolve }) => {
          resolve(false);
        });
      }
      const found = held(id);
      if (found) onFound?.(found);
      drop(id);
      return;
    }
    // Read again after every wait: a delete may have removed it, or an edit revised it, meanwhile.
    let latest = held(id);
    while (latest) {
      const waiter = waiters.get(id);
      const sent = latest.draft;
      const answer = collection.put(id, sent);
      answer.then(
        () => waiter?.resolve(),
        (error: unknown) => {
          if (waiter) waiter.reject(error);
          // Left behind by an earlier page load, so nobody is waiting to hear about it.
          else if (followed.get(id)?.answer !== answer) {
            console.error("A pending write was refused", error);
          }
        },
      );
      waitFor(id, answer);
      // The cache answers in order, so a hit means the write above is stored locally.
      const cached = await collection.has(id);
      latest = held(id);
      const unchanged = latest !== undefined && sameDraft(latest.draft, sent);
      // An edit made meanwhile that changed nothing is not sent again: that answer is its own.
      if (unchanged) waitFor(id, answer);
      if (!cached || !latest) return;
      if (unchanged) {
        drop(id);
        return;
      }
    }
    // Deleted, discarded, or sent by another tab before it was sent here: never write it now.
    waiters.get(id)?.resolve();
  };

  const flush = () => {
    queue = queue.then(async () => {
      if (store.load().length === 0 || !(await whenReady())) return;
      // Read after waiting: anything cancelled during the wait must not be sent.
      for (const item of store.load()) {
        // A broken cache leaves the write here for the next page load.
        await send(item).catch((error: unknown) => {
          console.error("A pending write could not be stored", error);
        });
      }
    });
    return queue;
  };

  void flush();

  return {
    subscribe(onData, onError, newest) {
      let answered: T[] | null = null;
      let reported = false;
      let unread = unanswered;
      /** Its read failed and no other was started since. */
      let failed = false;
      /** How many items the read asked for; undefined for all of them. */
      let asked: number | undefined;
      let stop: () => void = () => undefined;

      /** What was read as edited here, with the edited ones it lacks, where their order puts them. */
      const withEdits = (stored: T[], edits: ReadonlyMap<string, T>) => {
        const all = new Map([...stored, ...edits.values()].map((item) => [item.id, item]));
        const isFull = asked !== undefined && answered !== null && answered.length >= asked;
        // The oldest read, when older ones are left: nothing past it is told.
        const last = isFull ? answered?.at(-1) : undefined;
        return [...all.values()]
          .filter((item) => last === undefined || newestFirst(item, last) <= 0)
          .sort(newestFirst);
      };

      const refresh = () => {
        const held = store.load();
        const removed = new Set(
          held.filter(({ id, draft }) => removes(id, draft)).map(({ id }) => id),
        );
        const edits = new Map(
          [...(edited?.stillTold() ?? []), ...(edited?.load() ?? [])].flatMap(({ id, draft }) => {
            const item = removed.has(id) ? null : parse(id, draft);
            return item ? [[id, item] as const] : [];
          }),
        );
        const stored = (answered ?? []).filter(({ id }) => !removed.has(id));
        const known = (edits.size === 0 ? stored : withEdits(stored, edits)).slice(0, newest);
        const pending = held
          .filter(({ id }) => !removed.has(id) && !known.some((item) => item.id === id))
          .flatMap(({ id, draft }) => edits.get(id) ?? parse(id, draft) ?? []);
        // Without an answer, an empty list would be a guess.
        if (answered === null && pending.length + known.length === 0 && !reported) return;
        reported = true;
        const items = [...pending, ...known].sort(newestFirst);
        const news = unread
          ? "unread"
          : saysBeforeAnswer && answered === null
            ? "beforeAnswer"
            : undefined;
        const isCut = newest !== undefined && known.length < newest;
        if (isCut && answered !== null && answered.length >= (asked ?? newest)) {
          onData(items, news, true);
        } else if (news) onData(items, news);
        else onData(items);
      };

      const read = () => {
        asked =
          newest === undefined
            ? undefined
            : newest +
              store.load().filter(({ id, draft }) => removes(id, draft)).length +
              (edited?.load().length ?? 0);
        stop = collection.subscribe(
          (items) => {
            answered = items;
            unread = false;
            unanswered = false;
            refresh();
          },
          (error) => {
            failed = true;
            unread = true;
            unanswered = true;
            onError(error);
          },
          asked,
        );
      };

      const listener: Listener = {
        refresh,
        readAgain() {
          if (!failed) return;
          failed = false;
          stop();
          read();
        },
      };
      listeners.add(listener);
      const stopElsewhere = store.subscribe?.(refresh);
      const stopEdited = edited?.subscribe(refresh);
      refresh();
      read();

      return () => {
        listeners.delete(listener);
        stopElsewhere?.();
        stopEdited?.();
        stop();
      };
    },
    add(draft, givenId) {
      const id = givenId ?? collection.newId();
      const settled = new Promise<void>((resolve, reject) => {
        const answered = () => {
          if (waiters.get(id) === waiter) waiters.delete(id);
        };
        const waiter: Waiter = {
          resolve() {
            answered();
            resolve();
          },
          reject(error) {
            answered();
            reject(error);
          },
        };
        waiters.set(id, waiter);
      });
      hold({ id, draft });
      void flush();
      return settled;
    },
    cancel(id) {
      waiters.get(id)?.resolve();
      endFollowing(id, ({ resolve }) => {
        resolve(true);
      });
      drop(id);
    },
    settle(id) {
      waiters.get(id)?.resolve();
      endFollowing(id, ({ resolve }) => {
        resolve(true);
      });
    },
    revise(id, draft, was) {
      if (!held(id)) {
        // Not held, so nothing changes here; the edit goes straight to the collection.
        readAgain();
        return false;
      }
      hold({ id, draft, ...(was && { was }) });
      return true;
    },
    follow(id) {
      if (waiters.has(id)) return null;
      const following = followed.get(id);
      if (following) {
        // What was sent until now is not this edit.
        following.answer = null;
        return following.settled;
      }
      let resolve: Following["resolve"] = () => undefined;
      let reject: Following["reject"] = () => undefined;
      const settled = new Promise<boolean>((resolveIt, rejectIt) => {
        resolve = resolveIt;
        reject = rejectIt;
      });
      // Whoever asked may no longer wait for it.
      settled.catch(() => undefined);
      followed.set(id, { settled, resolve, reject, answer: null });
      return settled;
    },
    isAnswering: (id) => (followed.get(id)?.answer ?? null) !== null,
    async flushNow() {
      await flush();
      return store.load().length;
    },
  };
}
