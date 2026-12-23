import { FirebaseError } from "firebase/app";
import {
  collection,
  deleteDoc,
  doc,
  getDocFromCache,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  type DocumentSnapshot,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import {
  withOutbox,
  type HeldWrites,
  type OutboxStore,
  type Pending,
} from "../../shared/application/outbox";
import type { BodyLog } from "../application/ports";
import {
  newestFirst,
  parseStoredBodyEntry,
  storableBodyEntry,
  type BodyEntry,
} from "../domain/bodyEntry";

interface Durability {
  /** Days saved on this device and not yet handed to Firestore. */
  store: OutboxStore<BodyEntry>;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
  /**
   * Where the refused days are kept on this device, so a reload still reports them (T5d).
   * Without one, they live as long as the page.
   */
  refused?: RefusedDaysStore;
}

/** The days held from an earlier page load that the server refused, kept across page loads. */
export interface RefusedDaysStore {
  load(): string[];
  /**
   * Applies a change to the days stored now, which other tabs or a discard may have changed since
   * this page read them (T5e), and returns what is stored; `null` when the device cannot keep them.
   */
  update(change: (dates: string[]) => string[]): string[] | null;
}

const inMemoryOnly: RefusedDaysStore = { load: () => [], update: () => null };

const newestDayFirst = (dates: Iterable<string>) => [...new Set(dates)].sort().reverse();

/** Days read per request when listing them all; the reads billed are one per day anyway. */
const LIST_PAGE = 500;

const runAtOnce = <T>(write: () => Promise<T>) => write();

/** The outbox knows items by `id`, which for an entry is its day (D2). */
type Held = BodyEntry & { id: string };

/** A stored or held day, kept only when valid and filed under its own date. */
const parseDay = (id: string, raw: unknown): Held | null => {
  const entry = parseStoredBodyEntry(raw);
  return entry && entry.date === id ? { ...entry, id } : null;
};

const withoutId = ({ id: _id, ...entry }: Held): BodyEntry => entry;

const sameEntry = (a: BodyEntry | null, b: BodyEntry | null) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Days held here are newer than what Firestore has of them: a save replaces the day (S3), so the
 * held version wins, unlike history, where a session never changes.
 */
function withHeld(items: Held[], held: Pending<BodyEntry>[]): BodyEntry[] {
  const days = new Map(items.map((item) => [item.id, item]));
  for (const { id, draft } of held) {
    const entry = parseDay(id, draft);
    if (entry) days.set(id, entry);
  }
  return [...days.values()].map(withoutId).sort(newestFirst);
}

/** The server's answer, kept apart so the guard does not wait for it. */
function answerLater(answer: Promise<void>): { answer: Promise<void> } {
  // Read after the guard ends; until then a refusal must not count as unhandled.
  answer.catch(() => undefined);
  return { answer };
}

/**
 * One document per day at `users/{uid}/bodyLog/{YYYY-MM-DD}` (D2), through the outbox like
 * history, so a day saved offline or before the account is ready is never lost (S8). A save
 * replaces the whole document, so a value cleared since the last save is gone.
 */
export function createFirestoreBodyLog(
  db: Firestore,
  userId: string,
  { store, whenReady, guard = runAtOnce, refused: refusedStore = inMemoryOnly }: Durability,
): BodyLog & HeldWrites {
  const days = collection(db, "users", userId, "bodyLog");
  const heldDraft = (id: string) => store.load().find((item) => item.id === id)?.draft;
  /**
   * The version of each day this page handed to Firestore and has not yet seen stored; forgotten
   * once the server answers it, since a refused write rolls the cache back to an older copy.
   */
  const written = new Map<string, BodyEntry>();
  /**
   * How many times this page saved each day, so the server's answer to an older version never
   * completes a newer one saved meanwhile. A day held from an earlier page load is version 0.
   */
  const versions = new Map<string, number>();
  /**
   * The version of each day the server has answered, acknowledged or refused, while still held:
   * either way it is finished and leaves the queue (T5b). Acknowledged, it is stored, so it is
   * never sent again over a later save from another device; refused, sending it again would be
   * refused again, and its save has already been told so.
   */
  const answered = new Map<string, { version: number; entry: BodyEntry }>();
  const isHeld = (id: string, entry: BodyEntry) => {
    const held = heldDraft(id);
    return held !== undefined && sameEntry(parseStoredBodyEntry(held), parseStoredBodyEntry(entry));
  };
  /** The server's answer to the save of each day still on its way, so a later save can wait for it. */
  const answers = new Map<string, Promise<void>>();
  /**
   * Days held from an earlier page load that the server refused (T5c): no save is waiting to hear
   * of them, so they are kept here, and on the device (T5d), until the user is told and dismisses
   * them or saves the day.
   */
  let refused = newestDayFirst(refusedStore.load());
  const refusedListeners = new Set<(dates: string[]) => void>();
  /**
   * Adds or removes one day in the list stored now, never writing this page's copy over another
   * tab's change or a discard (T5e); this page's copy is then what is stored. Only when the device
   * cannot keep them does the change apply to this page's copy alone.
   */
  const changeRefused = (id: string, isRefused: boolean) => {
    const apply = (dates: string[]) =>
      newestDayFirst(isRefused ? [...dates, id] : dates.filter((date) => date !== id));
    const next = newestDayFirst(refusedStore.update(apply) ?? apply(refused));
    if (next.length === refused.length && next.every((date, index) => date === refused[index])) {
      return;
    }
    refused = next;
    refusedListeners.forEach((listener) => {
      listener(next);
    });
  };
  const forgetRefused = (id: string) => {
    changeRefused(id, false);
  };

  const outbox = withOutbox<Held, BodyEntry>({
    store,
    whenReady,
    parse: parseDay,
    newestFirst,
    collection: {
      subscribe(onData, onError) {
        return onSnapshot(
          query(days, orderBy("date", "desc")),
          (snapshot) => {
            onData(snapshot.docs.flatMap((item) => parseDay(item.id, item.data()) ?? []));
          },
          onError,
        );
      },
      newId: () => {
        throw new Error("A day is always saved under its date");
      },
      put(id, entry) {
        const version = versions.get(id) ?? 0;
        written.set(id, entry);
        // No merge: the day is replaced whole. Firestore settles this only on the server's
        // answer, never offline, and rejects it only when the server refuses the write.
        let answer: Promise<void>;
        try {
          answer = setDoc(doc(days, id), {
            ...parseStoredBodyEntry(entry),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          // Failing before Firestore took it (T5c, R3-001) is a refusal like any other.
          answer = Promise.reject(error as Error);
        }
        const finished = (refusal: boolean) => {
          if (written.get(id) === entry) written.delete(id);
          // Only a version still held here, and only that version: a newer save is still sent.
          if (version === (versions.get(id) ?? 0) && isHeld(id, entry)) {
            answered.set(id, { version, entry });
            // Held from an earlier page load and not saved since: no save hears of the refusal.
            if (refusal && version === 0) changeRefused(id, true);
          }
        };
        // Attached before the outbox hears the answer, so it is recorded by then; the version then
        // leaves the queue once the outbox has passed the answer on to its save.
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
            console.error("Sending held body entries after the server answered failed", error);
          });
        return answer;
      },
      // Unlike other collections, a day the cache holds may be an older version, or one another
      // device has changed since: what the cache holds never stands for a held day by itself.
      // A held day is done once the server has answered that very version (T5b), or once this
      // page has written that very version and the cache, which answers in order, holds those
      // values: Firestore's own pending writes then carry it, offline too, and its save still
      // settles on the server's answer. Sending a day not yet answered again is harmless: it
      // replaces the whole day with the same values.
      async has(id) {
        const done = answered.get(id);
        if (done && done.version === (versions.get(id) ?? 0) && isHeld(id, done.entry)) {
          answered.delete(id);
          written.delete(id);
          return true;
        }
        const sent = written.get(id);
        const held = heldDraft(id);
        if (sent === undefined || held === undefined) return false;
        if (!sameEntry(parseStoredBodyEntry(sent), parseStoredBodyEntry(held))) return false;
        let cached: DocumentSnapshot;
        try {
          cached = await getDocFromCache(doc(days, id));
        } catch (error) {
          // Firestore reports a document missing from its cache as `unavailable`.
          if (error instanceof FirebaseError && error.code === "unavailable") return false;
          throw error;
        }
        if (!cached.exists()) return false;
        // Read again after the wait: a refusal may have come meanwhile.
        if (written.get(id) !== sent) return false;
        if (!sameEntry(parseStoredBodyEntry(cached.data()), parseStoredBodyEntry(held))) {
          return false;
        }
        written.delete(id);
        return true;
      },
    },
  });

  return {
    subscribe: (onData, onError) =>
      outbox.subscribe((items, news) => {
        onData(withHeld(items, store.load()), news);
      }, onError),
    flushNow: outbox.flushNow,
    async save(given) {
      // Before anything is held or written: a broken entry is refused, never queued.
      const entry = storableBodyEntry(given);
      const id = entry.date;
      const { answer } = await guard(async () => {
        // Saved again, a refused day is no longer one to tell the user about.
        forgetRefused(id);
        // A new version, even with the same values as one the server has answered.
        versions.set(id, (versions.get(id) ?? 0) + 1);
        answered.delete(id);
        // A save of this day still held here sends this version instead, and answers for both.
        const earlier = answers.get(id);
        const saved =
          earlier && outbox.revise(id, entry)
            ? answerLater(earlier)
            : answerLater(outbox.add(entry, id));
        if (saved.answer !== earlier) {
          answers.set(id, saved.answer);
          const forget = () => {
            if (answers.get(id) === saved.answer) answers.delete(id);
          };
          saved.answer.then(forget, forget);
        }
        // Handed to Firestore's cache now, where a sign-out in another tab waits for the server.
        await outbox.flushNow();
        return saved;
      });
      await answer;
    },
    async remove(date) {
      const ref = doc(days, date);
      const { answer } = await guard(async () => {
        outbox.cancel(date);
        written.delete(date);
        answered.delete(date);
        // Also covers a write that was already on its way when it was cancelled.
        const removed = answerLater(deleteDoc(ref));
        // Firestore answers in order, so once this read answers, the removal is in the cache.
        await getDocFromCache(ref).catch(() => undefined);
        return removed;
      });
      await answer;
    },
    async listAll() {
      // Read before and after the server: a day handed to Firestore meanwhile is still listed.
      const heldBefore = store.load();
      const read: Held[] = [];
      let last: QueryDocumentSnapshot | undefined;
      for (;;) {
        // Only from the server, so it fails offline instead of exporting a partial cache.
        const page = await getDocsFromServer(
          query(
            days,
            orderBy("date", "desc"),
            ...(last ? [startAfter(last)] : []),
            limit(LIST_PAGE),
          ),
        );
        // Invalid documents are skipped, as the live list does.
        read.push(...page.docs.flatMap((item) => parseDay(item.id, item.data()) ?? []));
        if (page.docs.length < LIST_PAGE) break;
        last = page.docs.at(-1);
      }
      return withHeld(read, [...heldBefore, ...store.load()]);
    },
    subscribeRefused(onRefused) {
      refusedListeners.add(onRefused);
      onRefused(refused);
      return () => {
        refusedListeners.delete(onRefused);
      };
    },
    dismissRefused: forgetRefused,
  };
}
