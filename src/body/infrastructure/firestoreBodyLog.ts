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
}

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
  { store, whenReady, guard = runAtOnce }: Durability,
): BodyLog & HeldWrites {
  const days = collection(db, "users", userId, "bodyLog");
  const heldDraft = (id: string) => store.load().find((item) => item.id === id)?.draft;
  /**
   * The version of each day this page handed to Firestore and has not yet seen stored; forgotten
   * when the server refuses it, since the cache then rolls back to an older copy.
   */
  const written = new Map<string, BodyEntry>();
  /** The server's answer to the save of each day still on its way, so a later save can wait for it. */
  const answers = new Map<string, Promise<void>>();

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
      async put(id, entry) {
        written.set(id, entry);
        try {
          // No merge: the day is replaced whole.
          await setDoc(doc(days, id), {
            ...parseStoredBodyEntry(entry),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          // Refused (T4b): this version is not stored, so a held day must be sent again.
          if (written.get(id) === entry) written.delete(id);
          throw error;
        }
      },
      // Unlike other collections, a day the cache holds may be an older version, or one another
      // device has changed since: what the cache holds never stands for a held day. A held day
      // counts as stored only once this page has written that very version, the server has not
      // refused it, and the cache, which answers in order, holds those values: a refused write
      // rolls the cache back to an older copy (T4b). Sending a day again is harmless: it replaces
      // the whole day.
      async has(id) {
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
      outbox.subscribe((items) => {
        onData(withHeld(items, store.load()));
      }, onError),
    flushNow: outbox.flushNow,
    async save(given) {
      // Before anything is held or written: a broken entry is refused, never queued.
      const entry = storableBodyEntry(given);
      const id = entry.date;
      const { answer } = await guard(async () => {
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
  };
}
