import type { OutboxStore, Pending } from "./outbox";
import { createServerQuestions, FIRST_RETRY_MS, type Retry } from "./serverQuestions";
import {
  changedElsewhere,
  type KeptUnmadeEdits,
  type UnmadeEdit,
  type WhyUnmade,
} from "./unmadeEdits";

/**
 * An edit of an item the collection has, as this device holds it until Firestore's own cache has it
 * (durable-edits D2, D8). It is only ever sent as an update, never as a save (D3).
 */
export interface Edit<Draft = unknown> {
  id: string;
  /** The item as edited. */
  edited: Draft;
  /**
   * Every version the server may have, as far as this device knows: over any other one, the edit is
   * not made (D4). The edited one is among them once some tab may have given it to Firestore, so
   * that whatever replaces the edit counts on it.
   */
  was: unknown[];
  /** Tells it from every other edit, the same one made again included. */
  mark: string;
}

/** Where edits are held, which also tells whether they may have been discarded. */
export interface EditStore extends OutboxStore<Edit> {
  /** As HeldRemovals has it; null too when nobody can tell. */
  session: () => string | null;
  /**
   * Calls `listener` whenever another tab holds an edit, even if it is no longer held. Returns the
   * unsubscribe function.
   */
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
    Object.keys(raw).every((key) => ["id", "edited", "was", "mark"].includes(key))
  );
};

interface Options<Draft> {
  store: EditStore;
  /** Where the edits not made are kept until the user is told. */
  unmade: KeptUnmadeEdits;
  whenReady: () => Promise<boolean>;
  retry: Retry;
  collection: {
    /** Changes a document that exists, and is refused when there is none. */
    update: (id: string, draft: Draft) => Promise<void>;
    /** As this device's cache has it, in order after the writes before; undefined without it. */
    cached: (id: string) => Promise<unknown>;
    /** As the server has it, or undefined when it is gone. Rejects when it cannot be asked now. */
    stored: (id: string) => Promise<unknown>;
  };
  /** Whether two forms of an item are the same version; never when one cannot be read. */
  isSame: (id: string, a: unknown, b: unknown) => boolean;
  /** Whether a removal of the item is held here: it beats every edit of it. */
  isRemoved: (id: string) => boolean;
  /** Grows with every change made of the item on this page, and every removal it knows of. */
  turnOf: (id: string) => number;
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
  /** Another tab made this version of the item, held or given to Firestore at once. */
  onMadeElsewhere: (id: string, edited: unknown) => void;
  /** What the items are, for the developer's log. */
  what: string;
}

export interface HeldEdits<Draft> {
  /** Whether the account can write now, as far as this page knows. */
  isReady: () => boolean;
  /** The edit of an item held here, by any tab. */
  of: (id: string) => Edit<Draft> | undefined;
  /** Every one held here whose item is not being removed. */
  waiting: () => Edit<Draft>[];
  /** Calls `listener` whenever they change. Returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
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
  /**
   * Tells the other tabs open now of an edit given to Firestore at once: one whose Firestore tells
   * nothing yet would take it for a change made elsewhere. Nothing of it stays on the device (D8).
   */
  announce: (id: string, edited: Draft) => void;
  /** Drops the item's edit, as a later change replaced it, and settles whoever waits for it. */
  drop: (id: string) => void;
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
 * of whoever made it on this page, or else by `unmade`, never by both. Once Firestore's cache has
 * an edit its queue carries it, and nothing of it is kept here (D8).
 */
export function createHeldEdits<Draft>({
  store,
  unmade,
  whenReady,
  retry,
  collection,
  isSame,
  isRemoved,
  turnOf,
  gone,
  explainRefusal,
  isGone,
  describe,
  onMadeElsewhere,
  what,
}: Options<Draft>): HeldEdits<Draft> {
  const load = () => store.load() as Pending<Edit<Draft>>[];
  const of = (id: string) => load().find((item) => item.id === id)?.draft;
  const isHeld = ({ id, mark }: Edit) => of(id)?.mark === mark;
  const waiting = () => load().flatMap(({ id, draft }) => (isRemoved(id) ? [] : [draft]));

  /** Who made the edit of each item on this page, and waits to hear of it. */
  const callers = new Map<string, Caller>();
  /** Kept apart until whoever will hear of them releases them, by their marks. */
  const heldApart = new Set<string>();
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
      if (of(id)?.mark === mark) return;
      callers.delete(id);
      if (session !== null && store.session() === session) resolve();
    });
  };

  const forget = (edit: Edit) => {
    heldApart.delete(edit.mark);
    if (!isHeld(edit)) return;
    store.remove?.(edit.id);
    changed();
  };
  const notMade = (
    edit: Edit<Draft>,
    why: WhyUnmade,
    error: unknown,
    caller = takeCaller(edit),
  ) => {
    lost += 1;
    if (caller) caller.reject(error);
    else unmade.keep({ id: edit.id, ...describe(edit.id, edit.was, edit.edited), why });
    // Last, so that the lists no longer tell it.
    forget(edit);
  };
  const made = (edit: Edit<Draft>) => {
    forget(edit);
    takeCaller(edit)?.resolve();
  };

  /** Gives it to Firestore, and drops it once its cache has it; the answer may come much later. */
  const give = async (edit: Edit<Draft>) => {
    const { id, edited, was } = edit;
    // First, so that nobody replaces it without counting on this version.
    store.put?.({ id, draft: { ...edit, was: [...was, edited] } });
    const caller = takeCaller(edit);
    const turn = turnOf(id);
    let answer: Promise<void>;
    try {
      answer = collection.update(id, edited);
    } catch (error) {
      answer = Promise.reject(error as Error);
    }
    answer.then(
      () => caller?.resolve(),
      async (error: unknown) => {
        const why = isGone(await explainRefusal(id, error)) ? "gone" : "refused";
        // Changed again here since, the end of that change is the one to tell.
        if (turnOf(id) === turn) notMade(edit, why, error, caller);
        else caller?.resolve();
      },
    );
    await collection.cached(id).catch(() => undefined);
    forget(edit);
  };

  /**
   * Still held as it was when asked about: no later change replaced it, and no tab sent it or is
   * giving it to Firestore right now, which has it asked about once more.
   */
  const isAsAsked = ({ id, was, mark }: Edit) => {
    const held = of(id);
    return held?.mark === mark && held.was.length === was.length;
  };

  /** Makes one that waited, if it may still be made. Rejects when the server cannot be asked. */
  const make = async (edit: Edit<Draft>) => {
    const { id, edited, was } = edit;
    // Given to Firestore already, by a tab that closed right then: only then is it among `was`.
    // Otherwise the cache may not know of a change elsewhere yet (T1c).
    const given = was.some((version) => isSame(id, version, edited));
    if (given && isSame(id, await collection.cached(id).catch(() => undefined), edited)) {
      made(edit);
      return;
    }
    const now = await collection.stored(id);
    // Read again after the wait.
    if (!isAsAsked(edit)) return;
    if (now === undefined) notMade(edit, "gone", gone());
    else if (isSame(id, now, edited)) made(edit);
    else if (was.some((version) => isSame(id, now, version))) await give(edit);
    else notMade(edit, "changed", changedElsewhere());
  };

  const questions = createServerQuestions(retry, () => flushAgain());
  const flush = async () => {
    settleTakenOver();
    if (load().length === 0 || !(await nowReady())) return;
    // Read after waiting: anything dropped during the wait must not be sent.
    load().forEach(({ id, draft: edit }) => {
      // A removal beats it, though a page closed before it could drop it (D5); and one that nobody
      // can read is no edit, like a held save.
      if (isRemoved(id) || !isSame(id, edit.edited, edit.edited)) forget(edit);
      else if (!heldApart.has(edit.mark) || flushing > 0) {
        questions.ask(
          id,
          () => make(edit),
          (error) => {
            if (isAsAsked(edit)) notMade(edit, "refused", error);
          },
        );
      }
    });
    settleTakenOver();
  };
  /** A flush nobody waits for. */
  async function flushAgain() {
    await flush().catch((error: unknown) => {
      console.error(`Sending held edits of ${what} failed`, error);
    });
  }

  /** Set while this page waits to send what another tab holds, as that one may be closed. */
  let willSend = false;
  store.onHeldElsewhere(({ id, edited }) => {
    onMadeElsewhere(id, edited);
    if (willSend) return;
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
  const put = (id: string, edited: Draft, was: unknown[]): string => {
    settle(id);
    const mark = `${String(Date.now())}-${String(Math.random())}`;
    store.put?.({ id, draft: { id, edited, was, mark } });
    return mark;
  };

  return {
    isReady: () => ready,
    of,
    waiting,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    hold(id, edited, was) {
      // The edited version is among `was` only once some tab may have given it to Firestore.
      const mark = put(
        id,
        edited,
        was.filter((version) => !isSame(id, version, edited)),
      );
      // Not kept, as after a sign-out elsewhere: given to Firestore at once, as before (T1c).
      if (of(id)?.mark !== mark) return (async () => collection.update(id, edited))();
      const answer = hear(id, mark);
      changed();
      void flushAgain();
      return answer;
    },
    keep(id, edited, was, apart) {
      const mark = put(id, edited, was);
      if (apart) heldApart.add(mark);
      changed();
      void flushAgain();
    },
    release(id) {
      const edit = of(id);
      if (!edit || !heldApart.delete(edit.mark)) return Promise.resolve();
      const answer = hear(id, edit.mark);
      void flushAgain();
      return answer;
    },
    announce(id, edited) {
      put(id, edited, []);
      // At once: the browser still tells the other tabs of it.
      store.remove?.(id);
    },
    drop(id) {
      const edit = of(id);
      settle(id);
      if (edit) forget(edit);
    },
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
      } finally {
        flushing -= 1;
      }
      return left + waiting().length + lost - lostBefore;
    },
  };
}
