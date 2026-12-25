import type { Edited, OutboxStore, Pending } from "./outbox";
import { createServerQuestions, FIRST_RETRY_MS, type Retry } from "./serverQuestions";
import {
  changedElsewhere,
  type KeptUnmadeEdits,
  type UnmadeEdit,
  type WhyUnmade,
} from "./unmadeEdits";

/**
 * An edit of an item the collection has, as this device holds it until the server answers it
 * (durable-edits D2). It is only ever sent as an update, never as a save (D3).
 */
export interface Edit<Draft = unknown> {
  id: string;
  /** The item as edited. */
  edited: Draft;
  /**
   * Every version the server may have had when the edit was made, as far as this device knew: over
   * any other one, the edit is not made (D4).
   */
  was: unknown[];
  /** Tells it from every other edit, the same one made again included. */
  mark: string;
  /**
   * Whether it was given to Firestore, whose own queue carries it from then on. It is then kept
   * only to know, on the next visit, how it ended when the page closed before the answer (S4).
   */
  given: boolean;
}

/** Where edits are held, which also tells whether they may have been discarded. */
export interface EditStore extends OutboxStore<Edit> {
  /** As HeldRemovals has it; null too when nobody can tell. */
  session: () => string | null;
  /** Calls `listener` whenever another tab holds an edit. Returns the unsubscribe function. */
  onHeldElsewhere: (listener: (edit: Edit) => void) => () => void;
}

export const isEdit = (id: string, raw: unknown): raw is Edit => {
  if (typeof raw !== "object" || raw === null) return false;
  const edit = raw as Partial<Edit>;
  return (
    edit.id === id &&
    typeof edit.edited === "object" &&
    edit.edited !== null &&
    Array.isArray(edit.was) &&
    typeof edit.mark === "string" &&
    typeof edit.given === "boolean" &&
    Object.keys(raw).every((key) => ["id", "edited", "was", "mark", "given"].includes(key))
  );
};

/** The document as the server has it, with this device's queued writes on top. */
export interface StoredItem {
  /** Undefined when it is gone. */
  data: unknown;
  /** Whether some of it is only queued on this device, so that the server may still refuse it. */
  queued: boolean;
}

interface Options<Draft> {
  store: EditStore;
  /** Where the edits not made are kept until the user is told. */
  unmade: KeptUnmadeEdits;
  whenReady: () => Promise<boolean>;
  retry: Retry;
  collection: {
    /** Changes a document that exists, and is refused when there is none. */
    update: (id: string, draft: Draft) => Promise<void>;
    /** Settles once the local cache, which answers in order, has the writes before it. */
    inLocalCache: (id: string) => Promise<unknown>;
    /** Rejects when the server cannot be asked now. */
    stored: (id: string) => Promise<StoredItem>;
    /** Whether it has told this page what it has. */
    hasTold: () => boolean;
  };
  /** One form for each version of an item, however it is written; null for one nobody can read. */
  versionOf: (id: string, raw: unknown) => string | null;
  /** Whether a save of the item is held here: it goes first. */
  isSaveHeld: (id: string) => boolean;
  /** Whether a removal of the item is held here: it beats every edit of it. */
  isRemoved: (id: string) => boolean;
  /** How many times this page has known of a removal of the item. */
  timesRemoved: (id: string) => number;
  /** What an edit of an item deleted elsewhere is refused with. */
  gone: () => Error;
  /** Tells why the server refused an edit: as gone, when the item is. */
  explainRefusal: (id: string, error: unknown) => Promise<unknown>;
  isGone: (error: unknown) => boolean;
  /** How the user knows an item. */
  describe: (
    id: string,
    was: unknown[],
    edited: unknown,
  ) => Pick<UnmadeEdit, "name" | "finishedAt">;
  /** Another tab gave Firestore an edit, so the server may have it though nothing here told it. */
  onGivenElsewhere: (id: string, edited: Draft) => void;
  /** What the items are, for the developer's log. */
  what: string;
}

export interface HeldEdits<Draft> {
  /** Whether the account can write now, as far as this page knows. */
  isReady: () => boolean;
  /** The edit of an item that this device keeps, waiting or given. */
  of: (id: string) => Edit<Draft> | undefined;
  /** Those the collection does not have yet. */
  waiting: () => Edit<Draft>[];
  /** What the lists tell in place of what the collection has. */
  edited: Edited<Draft>;
  /**
   * Holds an edit, which replaces any other of the item and settles whoever waits for that one, and
   * sends it once the account is ready and the server says it may be made. Settles with the
   * server's answer; rejects when it was not made.
   */
  hold: (id: string, edited: Draft, was: unknown[]) => Promise<void>;
  /**
   * The same when nobody waits to hear of it. With `apart`, someone will: it is not sent before
   * they `release` it, unless a sign-out here sends it first.
   */
  keep: (id: string, edited: Draft, was: unknown[], apart: boolean) => void;
  /**
   * Lets one that was kept apart go, and hears its answer; settles at once when it is no longer
   * held, as then another tab sent or replaced it.
   */
  release: (id: string) => Promise<void>;
  /** Keeps word of an edit given to Firestore at once, until it is answered. */
  follow: (id: string, edited: Draft, was: unknown[], answer: Promise<void>) => void;
  /** Drops the item's edit, as a later change replaced it, and settles whoever waits for it. */
  drop: (id: string) => void;
  /** Sends what may be sent now: for a save that went first. Nobody waits for it. */
  sendAfterSave: () => void;
  /**
   * As HeldWrites has it, for these and what `first` sends before them. Also counts those that
   * could not be made meanwhile: a sign-out would erase them before the user is told.
   */
  flushNow: (first: () => Promise<number>) => Promise<number>;
}

interface Caller {
  mark: string;
  session: string | null;
  resolve: () => void;
  reject: (error: unknown) => void;
}

/**
 * The edits made while Firestore could not take them, held on this device so that closing the page
 * does not lose them (durable-edits S3, D2). The last edit of an item is the only one held (D5).
 * Once the account is ready the server is asked first: the edit is made if the server still has a
 * version this device knew, and otherwise the user is told that it was not (D4, S4), by the promise
 * of whoever made it on this page, or else by `unmade`, never by both.
 */
export function createHeldEdits<Draft>({
  store,
  unmade,
  whenReady,
  retry,
  collection,
  versionOf,
  isSaveHeld,
  isRemoved,
  timesRemoved,
  gone,
  explainRefusal,
  isGone,
  describe,
  onGivenElsewhere,
  what,
}: Options<Draft>): HeldEdits<Draft> {
  const load = () => store.load() as Pending<Edit<Draft>>[];
  const of = (id: string) => load().find((item) => item.id === id)?.draft;
  const isHeld = ({ id, mark }: Edit) => of(id)?.mark === mark;
  const waiting = () =>
    load().flatMap(({ id, draft }) => (draft.given || isRemoved(id) ? [] : [draft]));

  /** Who made the edit of each item on this page, and waits to hear of it. */
  const callers = new Map<string, Caller>();
  /** Given to Firestore by this page and not answered yet, by their marks. */
  const unanswered = new Set<string>();
  /** Of those, the ones its cache does not have yet, by item. */
  const uncached = new Map<string, { draft: Draft; cached: Promise<unknown> }>();
  /** Given on an earlier visit that ended before the answer, by their marks. */
  const earlier = new Set(load().flatMap(({ draft }) => (draft.given ? [draft.mark] : [])));
  /**
   * Of those, the ones that seem not to have been made. The page that gave one may still be open and
   * hears its end first, so nothing is done about it before the server says the same once more.
   */
  const doubted = new Set<string>();
  /** Kept apart until whoever will hear of them releases them, by their marks. */
  const heldApart = new Set<string>();
  /** The edits told by this page, for when another tab takes one while Firestore tells nothing. */
  const told = new Map<string, { draft: Draft; session: string | null; removals: number }>();
  /** How many sign-outs here are sending what is held, each holding the account's lock. */
  let flushing = 0;
  /** How many edits could not be made since this page loaded. */
  let lost = 0;
  let ready = false;
  const nowReady = async () => {
    ready = await whenReady();
    return ready;
  };

  const listeners = new Set<() => void>();
  const changed = () => {
    listeners.forEach((listener) => {
      listener();
    });
  };

  const takeCaller = ({ id, mark }: Edit): Caller | undefined => {
    const caller = callers.get(id);
    if (caller?.mark !== mark) return undefined;
    callers.delete(id);
    return caller;
  };
  /**
   * Another tab may send an edit made here, or replace it, and then nobody here hears an answer: it
   * settles, as it is not lost. One that was discarded never does, which is how the user is told.
   */
  const settleTakenOver = () => {
    callers.forEach(({ mark, session, resolve }, id) => {
      if (unanswered.has(mark)) return;
      const now = of(id);
      if (now?.mark === mark && !now.given) return;
      callers.delete(id);
      if (session !== null && store.session() === session) resolve();
    });
  };

  const forget = (edit: Edit) => {
    earlier.delete(edit.mark);
    doubted.delete(edit.mark);
    heldApart.delete(edit.mark);
    if (isHeld(edit)) store.remove?.(edit.id);
  };
  const notMade = (edit: Edit<Draft>, why: WhyUnmade, error: unknown) => {
    const caller = takeCaller(edit);
    lost += 1;
    forget(edit);
    told.delete(edit.id);
    if (caller) caller.reject(error);
    else unmade.keep({ id: edit.id, ...describe(edit.id, edit.was, edit.edited), why });
    changed();
  };

  const refused = async (edit: Edit<Draft>, error: unknown) => {
    const caller = takeCaller(edit);
    if (caller) {
      forget(edit);
      caller.reject(error);
      return;
    }
    // Kept until it is told, in case the page closes first. Discarded, replaced or its item
    // removed, there is nothing to tell.
    const why = isGone(await explainRefusal(edit.id, error)) ? "gone" : "refused";
    if (isHeld(edit) && !isRemoved(edit.id)) notMade(edit, why, error);
    else forget(edit);
  };

  /** Gives it to Firestore, which carries it from then on. */
  const send = (edit: Edit<Draft>) => {
    const { id, edited, mark } = edit;
    earlier.delete(mark);
    heldApart.delete(mark);
    unanswered.add(mark);
    // Before the write, so that no tab takes a later edit for one the server never had.
    store.put?.({ id, draft: { ...edit, given: true } });
    let answer: Promise<void>;
    try {
      answer = collection.update(id, edited);
    } catch (error) {
      answer = Promise.reject(error as Error);
    }
    const cached = collection.inLocalCache(id).then(() => {
      if (uncached.get(id)?.cached === cached) uncached.delete(id);
      changed();
    });
    uncached.set(id, { draft: edited, cached });
    answer.then(
      () => {
        unanswered.delete(mark);
        forget(edit);
        takeCaller(edit)?.resolve();
      },
      (error: unknown) => {
        unanswered.delete(mark);
        void refused(edit, error);
      },
    );
  };

  /** What to do with an edit now that the server said what it has; false to ask again later. */
  const decide = (asked: Edit<Draft>, { data, queued }: StoredItem): boolean => {
    const { id, mark } = asked;
    // Read again after the wait: a later change may have replaced it, or another tab sent it.
    const edit = of(id);
    if (edit?.mark !== mark || (edit.given && !earlier.has(mark)) || isRemoved(id)) return true;
    /** Whether that has to be heard once more. */
    const isDoubted = () => {
      if (!edit.given || doubted.has(mark)) return false;
      doubted.add(mark);
      return true;
    };
    if (data === undefined) {
      if (isDoubted()) return false;
      notMade(edit, "gone", gone());
      return true;
    }
    const now = versionOf(id, data);
    if (now !== null && now === versionOf(id, edit.edited)) {
      // Not known until the server has it itself: it may still refuse what is only queued.
      if (queued) return false;
      forget(edit);
      takeCaller(edit)?.resolve();
      changed();
      return true;
    }
    if (now !== null && edit.was.some((version) => versionOf(id, version) === now)) {
      if (isDoubted()) return false;
      send(edit);
    }
    // Firestore gave it to the server whatever that had, so it was made, and changed since.
    else if (edit.given) forget(edit);
    else notMade(edit, "changed", changedElsewhere());
    return true;
  };

  const questions = createServerQuestions(retry, () => flushAgain());
  const flush = async () => {
    settleTakenOver();
    if (load().every(({ draft }) => draft.given && !earlier.has(draft.mark))) return;
    if (!(await nowReady())) return;
    settleTakenOver();
    // Read after waiting: anything dropped during the wait must not be sent.
    load().forEach(({ id, draft: edit }) => {
      if (isRemoved(id)) {
        // The removal beats it, though a page closed before it could drop it (D5).
        forget(edit);
        settleTakenOver();
        return;
      }
      if (versionOf(id, edit.edited) === null) {
        // Nobody can read it, like a held save that cannot be read.
        forget(edit);
        changed();
        return;
      }
      if (edit.given ? !earlier.has(edit.mark) : isSaveHeld(id)) return;
      if (heldApart.has(edit.mark) && flushing === 0) return;
      questions.ask(
        id,
        () => collection.stored(id),
        (stored) => decide(edit, stored),
      );
    });
  };
  /** A flush nobody waits for. */
  async function flushAgain() {
    await flush().catch((error: unknown) => {
      console.error(`Sending held edits of ${what} failed`, error);
    });
  }

  /** Set while this page waits to send what another tab holds, as that one may be closed. */
  let willSend = false;
  store.onHeldElsewhere(({ id, edited, given }) => {
    if (given) onGivenElsewhere(id, edited as Draft);
    if (given || willSend) return;
    willSend = true;
    void retry.wait(FIRST_RETRY_MS).then(() => {
      willSend = false;
      return flushAgain();
    });
  });
  store.subscribe?.(() => {
    settleTakenOver();
    changed();
  });
  void nowReady().catch(() => undefined);
  void flushAgain();

  const hear = (id: string, mark: string) =>
    new Promise<void>((resolve, reject) => {
      callers.set(id, { mark, session: store.session(), resolve, reject });
    });
  /** Whoever waits for the edit that a later change replaced has nothing left to hear. */
  const settle = (id: string) => {
    callers.get(id)?.resolve();
    callers.delete(id);
    unmade.dismiss(id);
  };
  const put = (id: string, edited: Draft, was: unknown[], given: boolean): Edit<Draft> => {
    settle(id);
    const mark = `${String(Date.now())}-${String(Math.random())}`;
    const edit = { id, edited, was, mark, given };
    if (given) unanswered.add(mark);
    store.put?.({ id, draft: edit });
    return edit;
  };
  const begin = () => {
    changed();
    void flushAgain();
  };

  return {
    isReady: () => ready,
    of,
    waiting,
    edited: {
      load() {
        const now = new Map(waiting().map(({ id, edited }) => [id, edited]));
        uncached.forEach(({ draft }, id) => {
          if (!now.has(id) && !isRemoved(id)) now.set(id, draft);
        });
        const session = store.session();
        if (collection.hasTold()) told.clear();
        else {
          // Sent by another tab, while Firestore still tells this page nothing at all.
          told.forEach((edit, id) => {
            if (now.has(id)) return;
            const isOver =
              session === null ||
              edit.session !== session ||
              edit.removals !== timesRemoved(id) ||
              unmade.has(id);
            if (isOver) told.delete(id);
            else now.set(id, edit.draft);
          });
          now.forEach((draft, id) => told.set(id, { draft, session, removals: timesRemoved(id) }));
        }
        return [...now].map(([id, draft]) => ({ id, draft }));
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    hold(id, edited, was) {
      const { mark } = put(id, edited, was, false);
      const answer = hear(id, mark);
      begin();
      return answer;
    },
    keep(id, edited, was, apart) {
      const { mark } = put(id, edited, was, false);
      if (apart) heldApart.add(mark);
      begin();
    },
    release(id) {
      const edit = of(id);
      if (!edit || edit.given || !heldApart.has(edit.mark)) return Promise.resolve();
      heldApart.delete(edit.mark);
      const answer = hear(id, edit.mark);
      void flushAgain();
      return answer;
    },
    follow(id, edited, was, answer) {
      const edit = put(id, edited, was, true);
      const answered = () => {
        unanswered.delete(edit.mark);
        forget(edit);
      };
      answer.then(answered, answered);
    },
    drop(id) {
      const edit = of(id);
      if (edit) forget(edit);
      settle(id);
      told.delete(id);
      uncached.delete(id);
      changed();
    },
    sendAfterSave: () => void flushAgain(),
    async flushNow(first) {
      const lostBefore = lost;
      flushing += 1;
      let left = 0;
      try {
        left = await first();
        // Again after the answers, for an edit that replaced another while it was asked about.
        for (let round = 0; round < 2; round += 1) {
          await flush();
          await questions.answered();
        }
        await Promise.all([...uncached.values()].map(({ cached }) => cached));
      } finally {
        flushing -= 1;
      }
      return left + waiting().length + lost - lostBefore;
    },
  };
}
