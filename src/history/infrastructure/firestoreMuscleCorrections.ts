import { FirebaseError } from "firebase/app";
import {
  collection,
  deleteDoc,
  doc,
  getDocFromCache,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type DocumentSnapshot,
  type Firestore,
} from "firebase/firestore";
import {
  withOutbox,
  type HeldWrites,
  type OutboxStore,
  type Pending,
} from "../../shared/application/outbox";
import type { MuscleCorrections } from "../application/ports";
import {
  parseStoredMuscleCorrection,
  storableMuscleCorrection,
  type MuscleCorrection,
} from "../domain/muscles/corrections";

interface Durability {
  /** Corrections saved on this device and not yet handed to Firestore. */
  store: OutboxStore<MuscleCorrection>;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
  /**
   * Where the refused keys are kept on this device, so a reload still reports them. Without one,
   * they live as long as the page.
   */
  refused?: RefusedCorrectionsStore;
}

/** The keys held from an earlier page load that the server refused, kept across page loads. */
export interface RefusedCorrectionsStore {
  load(): string[];
  /**
   * Applies a change to the keys stored now, which other tabs or a discard may have changed since
   * this page read them, and returns what is stored; `null` when the device cannot keep them.
   */
  update(change: (keys: string[]) => string[]): string[] | null;
}

const inMemoryOnly: RefusedCorrectionsStore = { load: () => [], update: () => null };

const sortedOnce = (keys: Iterable<string>) => [...new Set(keys)].sort();

const runAtOnce = <T>(write: () => Promise<T>) => write();

/** The outbox knows items by `id`, which for a correction is its key. */
type Held = MuscleCorrection & { id: string };

const parseHeld = (id: string, raw: unknown): Held | null => {
  const correction = parseStoredMuscleCorrection(id, raw);
  return correction ? { ...correction, id } : null;
};

const withoutId = ({ id: _id, ...correction }: Held): MuscleCorrection => correction;

const byKey = (a: MuscleCorrection, b: MuscleCorrection) =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

/** Whether two stored forms of one exercise's correction read as the same muscles. */
const sameMuscles = (id: string, a: unknown, b: unknown) =>
  JSON.stringify(parseHeld(id, a)) === JSON.stringify(parseHeld(id, b));

/** A held correction is newer than the one Firestore has, which it replaces whole, so it wins. */
function withHeld(items: Held[], held: Pending<MuscleCorrection>[]): MuscleCorrection[] {
  const corrections = new Map(items.map((item) => [item.id, item]));
  for (const { id, draft } of held) {
    const correction = parseHeld(id, draft);
    if (correction) corrections.set(id, correction);
  }
  return [...corrections.values()].map(withoutId).sort(byKey);
}

/** The server's answer, kept apart so the guard does not wait for it. */
function answerLater(answer: Promise<void>): { answer: Promise<void> } {
  // Read after the guard ends; until then a refusal must not count as unhandled.
  answer.catch(() => undefined);
  return { answer };
}

/**
 * One document per exercise at `users/{uid}/exerciseMuscles/{muscleKey}` (muscle-map D8), through
 * the outbox and with the body log's versions (firestoreBodyLog): a correction is edited under the
 * same key, so a copy in the cache never means that the version held here was sent.
 */
export function createFirestoreMuscleCorrections(
  db: Firestore,
  userId: string,
  { store, whenReady, guard = runAtOnce, refused: refusedStore = inMemoryOnly }: Durability,
): MuscleCorrections & HeldWrites {
  const documents = collection(db, "users", userId, "exerciseMuscles");
  const heldDraft = (id: string) => store.load().find((item) => item.id === id)?.draft;
  /**
   * The version of each correction this page handed to Firestore and has not yet seen stored;
   * forgotten once the server answers it, since a refused write rolls the cache back.
   */
  const written = new Map<string, MuscleCorrection>();
  /**
   * How many times this page saved or removed each key, so the server's answer to an older version
   * never completes a newer one saved meanwhile. One held from an earlier page load is version 0.
   */
  const versions = new Map<string, number>();
  /**
   * The version of each correction the server has answered, acknowledged or refused, while still
   * held: either way it is finished, leaves the queue and is never sent again.
   */
  const answered = new Map<string, { version: number; correction: MuscleCorrection }>();
  const isHeld = (id: string, correction: MuscleCorrection) => {
    const held = heldDraft(id);
    return held !== undefined && sameMuscles(id, held, correction);
  };
  /** The server's answer to each save still on its way, so a later save can wait for it. */
  const answers = new Map<string, Promise<void>>();
  /**
   * Corrections held from an earlier page load that the server refused: no save is waiting to
   * hear of them, so their keys are kept here, and on the device, until the user is told and
   * dismisses them or saves the exercise again.
   */
  let refused = sortedOnce(refusedStore.load());
  const refusedListeners = new Set<(keys: string[]) => void>();
  /**
   * Adds or removes one key in the list stored now, never writing this page's copy over another
   * tab's change or a discard; this page's copy is then what is stored. Only when the device
   * cannot keep them does the change apply to this page's copy alone.
   */
  const changeRefused = (id: string, isRefused: boolean) => {
    const apply = (keys: string[]) =>
      sortedOnce(isRefused ? [...keys, id] : keys.filter((key) => key !== id));
    const next = sortedOnce(refusedStore.update(apply) ?? apply(refused));
    if (next.length === refused.length && next.every((key, index) => key === refused[index])) {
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

  const outbox = withOutbox<Held, MuscleCorrection>({
    store,
    whenReady,
    parse: parseHeld,
    newestFirst: byKey,
    collection: {
      subscribe(onData, onError) {
        return onSnapshot(
          documents,
          (snapshot) => {
            onData(snapshot.docs.flatMap((item) => parseHeld(item.id, item.data()) ?? []));
          },
          onError,
        );
      },
      newId: () => {
        throw new Error("A correction is always saved under its exercise's key");
      },
      put(id, correction) {
        const version = versions.get(id) ?? 0;
        written.set(id, correction);
        // No merge: the document is replaced whole. Firestore settles this only on the server's
        // answer, never offline, and rejects it only when the server refuses the write.
        let answer: Promise<void>;
        try {
          // As read back: one held by another version may name groups this one cannot store.
          const readable = parseStoredMuscleCorrection(id, correction);
          answer = setDoc(doc(documents, id), {
            primary: readable?.primary ?? [],
            secondary: readable?.secondary ?? [],
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          // Failing before Firestore took it is a refusal like any other.
          answer = Promise.reject(error as Error);
        }
        const finished = (refusal: boolean) => {
          if (written.get(id) === correction) written.delete(id);
          // Only that version: one saved here meanwhile is still sent, and tells its own save.
          if (version !== (versions.get(id) ?? 0)) return;
          const stillHeld = isHeld(id, correction);
          // Another tab holds a newer save of the exercise, which replaces this one.
          if (!stillHeld && heldDraft(id) !== undefined) return;
          if (stillHeld) answered.set(id, { version, correction });
          // Held from an earlier page load: no save hears of the refusal, even once the cache had
          // it and it left the queue, as the server may refuse it long after (R3-001).
          if (refusal && version === 0) changeRefused(id, true);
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
            console.error(
              "Sending held muscle corrections after the server answered failed",
              error,
            );
          });
        return answer;
      },
      // A correction the cache holds may be an older version, or one another device has changed
      // since: it never stands for a held one by itself. A held one is done once the server has
      // answered that very version, or once this page has written that very version and the cache,
      // which answers in order, holds those muscles: Firestore's own pending writes then carry
      // it. Sending one not yet answered again is harmless: it replaces the whole document.
      async has(id) {
        const done = answered.get(id);
        if (done && done.version === (versions.get(id) ?? 0) && isHeld(id, done.correction)) {
          answered.delete(id);
          written.delete(id);
          return true;
        }
        const sent = written.get(id);
        const held = heldDraft(id);
        if (sent === undefined || held === undefined) return false;
        if (!sameMuscles(id, sent, held)) return false;
        let cached: DocumentSnapshot;
        try {
          cached = await getDocFromCache(doc(documents, id));
        } catch (error) {
          // Firestore reports a document missing from its cache as `unavailable`.
          if (error instanceof FirebaseError && error.code === "unavailable") return false;
          throw error;
        }
        if (!cached.exists()) return false;
        // Read again after the wait: a refusal may have come meanwhile.
        if (written.get(id) !== sent) return false;
        if (!sameMuscles(id, cached.data(), held)) return false;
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
      // Before anything is held or written: a broken correction is refused, never queued.
      const correction = storableMuscleCorrection(given);
      const id = correction.key;
      const { answer } = await guard(async () => {
        // Saved again, a refused correction is no longer one to tell the user about.
        forgetRefused(id);
        // A new version, even with the same muscles as one the server has answered.
        versions.set(id, (versions.get(id) ?? 0) + 1);
        answered.delete(id);
        // A save of this key still held here sends this version instead, and answers for both.
        const earlier = answers.get(id);
        const saved =
          earlier && outbox.revise(id, correction)
            ? answerLater(earlier)
            : answerLater(outbox.add(correction, id));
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
    async remove(key) {
      const ref = doc(documents, key);
      const { answer } = await guard(async () => {
        outbox.cancel(key);
        written.delete(key);
        answered.delete(key);
        // Whatever the server answers to the save removed no longer matters.
        versions.set(key, (versions.get(key) ?? 0) + 1);
        // Also covers a write that was already on its way when it was cancelled.
        const removed = answerLater(deleteDoc(ref));
        // Firestore answers in order, so once this read answers, the removal is in the cache.
        await getDocFromCache(ref).catch(() => undefined);
        return removed;
      });
      await answer;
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
