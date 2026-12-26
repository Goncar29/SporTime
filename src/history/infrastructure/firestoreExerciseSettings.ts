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
import type { ExerciseSetting, ExerciseSettings, SettingsSource } from "../application/ports";

/**
 * That an exercise's setting is to be removed. Always said by name: an empty setting, or a held
 * value that cannot be read, never stands for a removal (muscle-map D12 c).
 */
export interface SettingRemoval {
  key: string;
  removed: true;
}

/** A change to an exercise's setting, as this device holds it until Firestore has it. */
export type SettingChange<Setting> = Setting | SettingRemoval;

/** What tells one kind of setting from another: where it is stored, and how it is read. */
export interface SettingKind<Setting extends ExerciseSetting> {
  /** The user's collection that holds them, one document per exercise key. */
  collection: string;
  /** The settings in plain words, for what is logged. */
  name: string;
  /** What is stored under a key, read leniently; undefined when that is no setting. */
  parse: (key: string, data: unknown) => Setting | undefined;
  /** The setting with its own fields only; throws when it cannot be stored. */
  storable: (setting: Setting) => Setting;
  /** The document's fields besides `updatedAt`; undefined stands for one that cannot be read. */
  toFields: (setting: Setting | undefined) => Record<string, unknown>;
}

export interface Durability<Setting> {
  /** Settings saved or removed on this device and not yet handed to Firestore. */
  store: OutboxStore<SettingChange<Setting>>;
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
  refused?: RefusedKeysStore;
}

/** The keys whose last change the server refused, kept across page loads. */
export interface RefusedKeysStore {
  load(): string[];
  /**
   * Applies a change to the keys stored now, which other tabs or a discard may have changed since
   * this page read them, and returns what is stored; `null` when the device cannot keep them. Once
   * the account's data here is discarded it writes nothing and returns none (D12 d).
   */
  update(change: (keys: string[]) => string[]): string[] | null;
}

const inMemoryOnly: RefusedKeysStore = { load: () => [], update: () => null };

const sortedOnce = (keys: Iterable<string>) => [...new Set(keys)].sort();

const runAtOnce = <T>(write: () => Promise<T>) => write();

/** Exactly the marker of this key's removal, and nothing else. */
const isRemoval = (key: string, raw: unknown): raw is SettingRemoval =>
  typeof raw === "object" &&
  raw !== null &&
  (raw as Partial<SettingRemoval>).removed === true &&
  (raw as Partial<SettingRemoval>).key === key &&
  Object.keys(raw).length === 2;

/** The outbox knows items by `id`, which for a setting is its key. */
interface Held<Setting> {
  id: string;
  change: SettingChange<Setting>;
}

const byKey = (a: ExerciseSetting, b: ExerciseSetting) =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The server's answer, kept apart so the guard does not wait for it. */
function answerLater(answer: Promise<void>): { answer: Promise<void> } {
  // Read after the guard ends; until then a refusal must not count as unhandled.
  answer.catch(() => undefined);
  return { answer };
}

/**
 * What a user sets for their exercises, one document each at `users/{uid}/{collection}/{muscleKey}`
 * (muscle-map D8, next-weight D8), through the outbox and with the body log's versions
 * (firestoreBodyLog): a setting is edited under the same key, so a copy in the cache never means
 * that the version held here was sent. A removal goes the same way, held as a marker (D12 c).
 */
export function createFirestoreExerciseSettings<Setting extends ExerciseSetting>(
  db: Firestore,
  userId: string,
  {
    store,
    whenReady,
    guard = runAtOnce,
    refused: refusedStore = inMemoryOnly,
  }: Durability<Setting>,
  { collection: collectionName, name, parse, storable, toFields }: SettingKind<Setting>,
): ExerciseSettings<Setting> & HeldWrites {
  type Change = SettingChange<Setting>;

  /** A held change, as far as it can be read; undefined when it cannot, and then it is dropped. */
  const readChange = (key: string, raw: unknown): Change | undefined =>
    isRemoval(key, raw) ? { key, removed: true } : parse(key, raw);
  const parseHeld = (id: string, raw: unknown): Held<Setting> | null => {
    const change = readChange(id, raw);
    return change ? { id, change } : null;
  };
  /** Whether two held forms of one exercise's change read as the same one. */
  const sameChange = (id: string, a: unknown, b: unknown) =>
    same(readChange(id, a), readChange(id, b));
  /** A held change is newer than what Firestore has, which it replaces whole or hides, so it wins. */
  const withHeld = (settings: Setting[], held: Pending<Change>[]): Setting[] => {
    const byId = new Map(settings.map((setting) => [setting.key, setting]));
    for (const { id, draft } of held) {
      const change = readChange(id, draft);
      if (change === undefined) continue;
      if (isRemoval(id, change)) byId.delete(id);
      else byId.set(id, change);
    }
    return [...byId.values()].sort(byKey);
  };

  const documents = collection(db, "users", userId, collectionName);
  const heldDraft = (id: string) => store.load().find((item) => item.id === id)?.draft;
  /**
   * The version of each change this page handed to Firestore and has not yet seen in its cache;
   * forgotten once the server answers it, since a refused write rolls the cache back.
   */
  const written = new Map<string, Change>();
  /**
   * How many times this page saved or removed each key, so the server's answer to an older version
   * never completes a newer one saved meanwhile. One held from an earlier page load is version 0.
   */
  const versions = new Map<string, number>();
  /**
   * The version of each change the server has answered, acknowledged or refused, while still
   * held: either way it is finished, leaves the queue and is never sent again.
   */
  const answered = new Map<string, { version: number; change: Change }>();
  const isHeld = (id: string, change: Change) => {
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

  const outbox = withOutbox<Held<Setting>, Change>({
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
        throw new Error(`The ${name} are always saved under their exercise's key`);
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
            // As read back: one held by another version may say what this one cannot store.
            answer = setDoc(doc(documents, id), {
              ...toFields(parse(id, change)),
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
            console.error(`Sending held ${name} after the server answered failed`, error);
          });
        return answer;
      },
      // A setting the cache holds may be an older version, or one another device has changed
      // since: it never stands for a held one by itself. A held one is done once the server has
      // answered that very version, or once this page has written that very version and the cache,
      // which answers in order, holds that setting, or no document for a removal: Firestore's own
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
        let cached: Setting | undefined;
        try {
          const read = await getDocFromCache(doc(documents, id));
          if (isRemoval(id, sent) === read.exists()) return false;
          cached = parse(id, read.data());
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
  const make = async (id: string, change: Change) => {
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
      let stored: Setting[] = [];
      let source: SettingsSource = "device";
      let told: string | undefined;
      const tell = () => {
        const settings = withHeld(stored, store.load());
        // Before any answer, no settings would be a guess.
        if (told === undefined && source === "device" && settings.length === 0) return;
        // Firestore also tells what changes nothing here, such as a write reaching the server.
        const news = JSON.stringify([source, settings]);
        if (news === told) return;
        told = news;
        onData(settings, source);
      };
      const stopHeld = outbox.subscribe(tell, onError);
      const stopStored = onSnapshot(
        documents,
        // Without these, the server confirming what the cache answered would go untold (D12 a).
        { includeMetadataChanges: true },
        (snapshot) => {
          stored = snapshot.docs.flatMap((item) => parse(item.id, item.data()) ?? []);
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
      // Before anything is held or written: a broken setting is refused, never queued.
      const setting = storable(given);
      await make(setting.key, setting);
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
