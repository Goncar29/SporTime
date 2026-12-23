import { FirebaseError } from "firebase/app";
import {
  collection,
  deleteDoc,
  doc,
  getDocFromCache,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Firestore,
} from "firebase/firestore";
import {
  withOutbox,
  type HeldWrites,
  type OutboxStore,
  type Pending,
} from "../../shared/application/outbox";
import type { CorrectionsSource, MuscleCorrections } from "../application/ports";
import {
  parseStoredMuscleCorrection,
  storableMuscleCorrection,
  type MuscleCorrection,
} from "../domain/muscles/corrections";

/**
 * That an exercise's correction is to be removed. Always said by name: a correction with no
 * muscles, or a held value that cannot be read, never stands for a removal (muscle-map D12 c).
 */
export interface CorrectionRemoval {
  key: string;
  removed: true;
}

/** A change to an exercise's correction, as this device holds it until Firestore has it. */
export type CorrectionChange = MuscleCorrection | CorrectionRemoval;

interface Durability {
  /** Corrections saved or removed on this device and not yet handed to Firestore. */
  store: OutboxStore<CorrectionChange>;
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

/** The keys whose last change the server refused, kept across page loads. */
export interface RefusedCorrectionsStore {
  load(): string[];
  /**
   * Applies a change to the keys stored now, which other tabs or a discard may have changed since
   * this page read them, and returns what is stored; `null` when the device cannot keep them. Once
   * the account's data here is discarded it writes nothing and returns none (D12 d).
   */
  update(change: (keys: string[]) => string[]): string[] | null;
}

const inMemoryOnly: RefusedCorrectionsStore = { load: () => [], update: () => null };

const sortedOnce = (keys: Iterable<string>) => [...new Set(keys)].sort();

const runAtOnce = <T>(write: () => Promise<T>) => write();

/** Exactly the marker of this key's removal, and nothing else. */
const isRemoval = (key: string, raw: unknown): raw is CorrectionRemoval =>
  typeof raw === "object" &&
  raw !== null &&
  (raw as Partial<CorrectionRemoval>).removed === true &&
  (raw as Partial<CorrectionRemoval>).key === key &&
  Object.keys(raw).length === 2;

/** A held change, as far as it can be read; undefined when it cannot, and then it is dropped. */
const readChange = (key: string, raw: unknown): CorrectionChange | undefined =>
  isRemoval(key, raw) ? { key, removed: true } : parseStoredMuscleCorrection(key, raw);

/** The outbox knows items by `id`, which for a correction is its key. */
interface Held {
  id: string;
  change: CorrectionChange;
}

const parseHeld = (id: string, raw: unknown): Held | null => {
  const change = readChange(id, raw);
  return change ? { id, change } : null;
};

const byKey = (a: MuscleCorrection, b: MuscleCorrection) =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Whether two held forms of one exercise's change read as the same one. */
const sameChange = (id: string, a: unknown, b: unknown) =>
  same(readChange(id, a), readChange(id, b));

/** A held change is newer than what Firestore has, which it replaces whole or hides, so it wins. */
function withHeld(
  corrections: MuscleCorrection[],
  held: Pending<CorrectionChange>[],
): MuscleCorrection[] {
  const byId = new Map(corrections.map((correction) => [correction.key, correction]));
  for (const { id, draft } of held) {
    const change = readChange(id, draft);
    if (change === undefined) continue;
    if ("removed" in change) byId.delete(id);
    else byId.set(id, change);
  }
  return [...byId.values()].sort(byKey);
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
 * same key, so a copy in the cache never means that the version held here was sent. A removal goes
 * the same way, held as a marker (D12 c).
 */
export function createFirestoreMuscleCorrections(
  db: Firestore,
  userId: string,
  { store, whenReady, guard = runAtOnce, refused: refusedStore = inMemoryOnly }: Durability,
): MuscleCorrections & HeldWrites {
  const documents = collection(db, "users", userId, "exerciseMuscles");
  const heldDraft = (id: string) => store.load().find((item) => item.id === id)?.draft;
  /**
   * The version of each change this page handed to Firestore and has not yet seen in its cache;
   * forgotten once the server answers it, since a refused write rolls the cache back.
   */
  const written = new Map<string, CorrectionChange>();
  /**
   * How many times this page saved or removed each key, so the server's answer to an older version
   * never completes a newer one saved meanwhile. One held from an earlier page load is version 0.
   */
  const versions = new Map<string, number>();
  /**
   * The version of each change the server has answered, acknowledged or refused, while still
   * held: either way it is finished, leaves the queue and is never sent again.
   */
  const answered = new Map<string, { version: number; change: CorrectionChange }>();
  const isHeld = (id: string, change: CorrectionChange) => {
    const held = heldDraft(id);
    return held !== undefined && sameChange(id, held, change);
  };
  /** The server's answer to each change still on its way, so a later one can wait for it. */
  const answers = new Map<string, Promise<void>>();
  /**
   * The exercises whose last change the server refused (D12 e): their keys are kept here, and on
   * the device, until the user is told and dismisses them or changes the exercise again.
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

  const outbox = withOutbox<Held, CorrectionChange>({
    store,
    whenReady,
    parse: parseHeld,
    newestFirst: () => 0,
    collection: {
      // Firestore is listened to below, with who answered, which the outbox does not know of. Told
      // of no documents here, the outbox tells every change to what it holds.
      subscribe(onData) {
        onData([]);
        return () => undefined;
      },
      newId: () => {
        throw new Error("A correction is always saved under its exercise's key");
      },
      put(id, change) {
        const version = versions.get(id) ?? 0;
        written.set(id, change);
        // No merge: the document is replaced whole. Firestore settles this only on the server's
        // answer, never offline, and rejects it only when the server refuses the write.
        let answer: Promise<void>;
        try {
          if (isRemoval(id, change)) answer = deleteDoc(doc(documents, id));
          else {
            // As read back: one held by another version may name groups this one cannot store.
            const readable = parseStoredMuscleCorrection(id, change);
            answer = setDoc(doc(documents, id), {
              primary: readable?.primary ?? [],
              secondary: readable?.secondary ?? [],
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          // Failing before Firestore took it is a refusal like any other.
          answer = Promise.reject(error as Error);
        }
        const finished = (refusal: boolean) => {
          if (written.get(id) === change) written.delete(id);
          // Only that version: one made here meanwhile is still sent, and tells its own caller.
          if (version !== (versions.get(id) ?? 0)) return;
          const stillHeld = isHeld(id, change);
          // Another tab holds a newer change of the exercise, which replaces this one.
          if (!stillHeld && heldDraft(id) !== undefined) return;
          if (stillHeld) answered.set(id, { version, change });
          // Whichever page load made it (D12 e), and even once the cache had it and it left the
          // queue, as the server may refuse it long after (R3-001).
          if (refusal) changeRefused(id, true);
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
      // which answers in order, holds those muscles, or no document for a removal: Firestore's own
      // pending writes then carry it. Sending one not yet answered again is harmless: it replaces
      // the whole document.
      async has(id) {
        const done = answered.get(id);
        if (done && done.version === (versions.get(id) ?? 0) && isHeld(id, done.change)) {
          answered.delete(id);
          written.delete(id);
          return true;
        }
        const sent = written.get(id);
        const held = heldDraft(id);
        if (sent === undefined || held === undefined) return false;
        if (!sameChange(id, sent, held)) return false;
        let cached: MuscleCorrection | undefined;
        try {
          const read = await getDocFromCache(doc(documents, id));
          if (isRemoval(id, sent) === read.exists()) return false;
          cached = parseStoredMuscleCorrection(id, read.data());
        } catch (error) {
          // Firestore reports a document missing from its cache as `unavailable`.
          const missing = error instanceof FirebaseError && error.code === "unavailable";
          if (!missing) throw error;
          if (!isRemoval(id, sent)) return false;
        }
        // Read again after the wait: a refusal may have come meanwhile.
        if (written.get(id) !== sent) return false;
        if (!isRemoval(id, sent) && !same(cached, readChange(id, held))) return false;
        written.delete(id);
        return true;
      },
    },
  });

  /** Holds the change on this device, hands it to Firestore, and settles on the server's answer. */
  const make = async (id: string, change: CorrectionChange) => {
    const { answer } = await guard(async () => {
      // Changed again, a refused exercise is no longer one to tell the user about.
      forgetRefused(id);
      // A new version, even if it is the same as one the server has answered.
      versions.set(id, (versions.get(id) ?? 0) + 1);
      answered.delete(id);
      // A change of this key still held here sends this version instead, and answers for both.
      const earlier = answers.get(id);
      const made =
        earlier && outbox.revise(id, change)
          ? answerLater(earlier)
          : answerLater(outbox.add(change, id));
      if (made.answer !== earlier) {
        answers.set(id, made.answer);
        const forget = () => {
          if (answers.get(id) === made.answer) answers.delete(id);
        };
        made.answer.then(forget, forget);
      }
      // Handed to Firestore's cache now, where a sign-out in another tab waits for the server.
      await outbox.flushNow();
      return made;
    });
    await answer;
  };

  return {
    subscribe(onData, onError) {
      let stored: MuscleCorrection[] = [];
      let source: CorrectionsSource = "device";
      let told: string | undefined;
      const tell = () => {
        const corrections = withHeld(stored, store.load());
        // Before any answer, no corrections would be a guess.
        if (told === undefined && source === "device" && corrections.length === 0) return;
        // Firestore also tells what changes nothing here, such as a write reaching the server.
        const news = JSON.stringify([source, corrections]);
        if (news === told) return;
        told = news;
        onData(corrections, source);
      };
      const stopHeld = outbox.subscribe(tell, onError);
      const stopStored = onSnapshot(
        documents,
        // Without these, the server confirming what the cache answered would go untold (D12 a).
        { includeMetadataChanges: true },
        (snapshot) => {
          stored = snapshot.docs.flatMap(
            (item) => parseStoredMuscleCorrection(item.id, item.data()) ?? [],
          );
          source = snapshot.metadata.fromCache ? "cache" : "server";
          tell();
        },
        onError,
      );
      return () => {
        stopHeld();
        stopStored();
      };
    },
    flushNow: outbox.flushNow,
    async save(given) {
      // Before anything is held or written: a broken correction is refused, never queued.
      const correction = storableMuscleCorrection(given);
      await make(correction.key, correction);
    },
    remove: (key) => make(key, { key, removed: true }),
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
