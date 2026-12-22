import { FirebaseError } from "firebase/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OutboxStore, Pending } from "../../shared/application/outbox";
import { INVALID_MUSCLE_CORRECTION, type MuscleCorrection } from "../domain/muscles/corrections";
import type { MuscleGroupId } from "../domain/muscles/muscleGroups";
import {
  createFirestoreMuscleCorrections,
  type CorrectionChange,
  type RefusedCorrectionsStore,
} from "./firestoreMuscleCorrections";
import {
  createLocalStorageMuscleCorrectionOutbox,
  refusedMuscleCorrectionsKey,
} from "./muscleCorrectionOutboxStores";

const SERVER_TIME = { serverTimestamp: true };

interface Snapshot {
  docs: { id: string; data: () => unknown }[];
  metadata: { fromCache: boolean };
}

const firestore = vi.hoisted(() => ({
  /** What this device's cache holds, by path. */
  cache: new Map<string, unknown>(),
  /** What happened, in order, including cache reads. */
  calls: [] as string[],
  setDoc: vi.fn((_ref: { path: string }, _data: unknown, ..._options: unknown[]) =>
    Promise.resolve(),
  ),
  deleteDoc: vi.fn((_ref: { path: string }) => Promise.resolve()),
  /** The live queries, with the listener each one feeds. */
  listened: [] as { query: unknown; onData: (snapshot: Snapshot) => void }[],
  /** When set, every cache read fails with it. */
  cacheFailure: null as unknown,
}));

vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  doc: (parent: { path: string }, id: string) => ({ path: `${parent.path}/${id}`, id }),
  getDocFromCache: (ref: { path: string }) => {
    firestore.calls.push(`cacheRead ${ref.path}`);
    if (firestore.cacheFailure !== null) return Promise.reject(firestore.cacheFailure);
    const data = firestore.cache.get(ref.path);
    return Promise.resolve({ exists: () => data !== undefined, data: () => data });
  },
  onSnapshot: (q: unknown, _options: unknown, onData: (snapshot: Snapshot) => void) => {
    firestore.listened.push({ query: q, onData });
    return () => undefined;
  },
  serverTimestamp: () => SERVER_TIME,
  setDoc: firestore.setDoc,
  deleteDoc: firestore.deleteDoc,
}));

const KEY = "press banca";
const PATH = `users/u1/exerciseMuscles/${KEY}`;
const correct = (
  primary: MuscleGroupId[],
  secondary: MuscleGroupId[] = [],
  key = KEY,
): MuscleCorrection => ({ key, primary, secondary });
/** A correction's document as Firestore is given it. */
const document = (primary: MuscleGroupId[], secondary: MuscleGroupId[] = []) => ({
  primary,
  secondary,
  updatedAt: SERVER_TIME,
});
const held = (change: CorrectionChange): Pending<CorrectionChange> => ({
  id: change.key,
  draft: change,
});

type Guard = <T>(write: () => Promise<T>) => Promise<T>;

function memoryStore(): OutboxStore<CorrectionChange> & {
  items: () => Pending<CorrectionChange>[];
} {
  let items: Pending<CorrectionChange>[] = [];
  return {
    load: () => items,
    save(next) {
      items = next;
    },
    items: () => items,
  };
}

function setup({
  guard,
  ready = true,
  refused,
}: { guard?: Guard; ready?: boolean; refused?: RefusedCorrectionsStore } = {}) {
  const store = memoryStore();
  let open: (value: boolean) => void = () => undefined;
  const whenReady = ready
    ? Promise.resolve(true)
    : new Promise<boolean>((resolve) => {
        open = resolve;
      });
  const corrections = createFirestoreMuscleCorrections({} as never, "u1", {
    store,
    whenReady: () => whenReady,
    guard,
    refused,
  });
  return {
    corrections,
    store,
    ready: () => {
      open(true);
    },
  };
}

type Corrections = ReturnType<typeof setup>["corrections"];

function recordingGuard(): Guard {
  return async (write) => {
    firestore.calls.push("lock");
    const result = await write();
    firestore.calls.push("unlock");
    return result;
  };
}

/** Firestore's cache takes each write at once, and the server answers it. */
function cachingWrites(answer: () => Promise<void> = () => Promise.resolve()) {
  firestore.setDoc.mockImplementation((ref, data) => {
    firestore.calls.push(`setDoc ${ref.path}`);
    firestore.cache.set(ref.path, data);
    return answer();
  });
  firestore.deleteDoc.mockImplementation((ref) => {
    firestore.calls.push(`deleteDoc ${ref.path}`);
    firestore.cache.delete(ref.path);
    return answer();
  });
}

/** Offline: the cache takes each write, and the server never answers it. */
const neverAnswered = () => new Promise<void>(() => undefined);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const sent = () => firestore.setDoc.mock.calls.map(([, data]) => data);

function watch(corrections: Corrections) {
  const seen: MuscleCorrection[][] = [];
  const stop = corrections.subscribe(
    (items) => {
      seen.push(items);
    },
    () => undefined,
  );
  return { seen, stop };
}

function watchRefused(corrections: Corrections) {
  const seen: string[][] = [];
  const stop = corrections.subscribeRefused((keys) => {
    seen.push(keys);
  });
  return { seen, stop };
}

/** What the live query hears from Firestore: these documents, as given. */
function serverSends(docs: { id: string; data: unknown }[]) {
  firestore.listened.at(-1)?.onData({
    docs: docs.map(({ id, data }) => ({ id, data: () => data })),
    metadata: { fromCache: false },
  });
}

describe("createFirestoreMuscleCorrections (muscle-map D8)", () => {
  let errors: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    firestore.cache.clear();
    firestore.calls.length = 0;
    firestore.listened.length = 0;
    firestore.cacheFailure = null;
    firestore.setDoc.mockReset();
    firestore.deleteDoc.mockReset();
    cachingWrites();
    localStorage.clear();
    errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    errors.mockRestore();
    localStorage.clear();
  });

  describe("saving a correction", () => {
    it("writes the exercise's document whole: exactly primary, secondary and the server's time", async () => {
      const { corrections, store } = setup();
      await corrections.save({ ...correct(["chest"], ["triceps"]), note: "x" } as MuscleCorrection);
      expect(firestore.setDoc).toHaveBeenCalledOnce();
      const [ref, data, ...options] = firestore.setDoc.mock.calls[0] ?? [];
      expect(ref).toEqual({ path: PATH, id: KEY });
      expect(data).toEqual(document(["chest"], ["triceps"]));
      // No merge: the document is replaced whole.
      expect(options).toEqual([]);
      expect(store.items()).toEqual([]);
    });

    it("refuses a correction that cannot be stored, writing and holding nothing", async () => {
      const { corrections, store } = setup({ guard: recordingGuard() });
      for (const broken of [
        correct(["chest"], [], ""),
        correct(["chest"], [], "Press Banca"),
        correct([]),
        correct(["chest", "chest"]),
        correct(["chest"], ["chest"]),
        correct(["neck" as MuscleGroupId]),
      ]) {
        await expect(corrections.save(broken)).rejects.toThrow(INVALID_MUSCLE_CORRECTION);
      }
      await corrections.flushNow();
      expect(firestore.setDoc).not.toHaveBeenCalled();
      expect(firestore.calls).toEqual([]);
      expect(store.items()).toEqual([]);
    });

    it("passes the server's refusal on to its save, drops it and never sends it again", async () => {
      // The cache cannot confirm the write, so only the server's answer tells it is finished.
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const refusal = new FirebaseError("permission-denied", "refused");
      cachingWrites(() => Promise.reject(refusal));
      const { corrections, store } = setup();
      const refused = watchRefused(corrections);
      await expect(corrections.save(correct(["chest"]))).rejects.toBe(refusal);
      await settle();
      expect(store.items()).toEqual([]);
      const tries = firestore.setDoc.mock.calls.length;
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledTimes(tries);
      // Its save was told, and it is kept until dismissed, as the page may go first (D12 e).
      expect(refused.seen).toEqual([[], [KEY]]);
    });

    it("handles a write that throws at once like a refusal", async () => {
      const failure = new Error("invalid data");
      firestore.setDoc.mockImplementation(() => {
        throw failure;
      });
      const { corrections, store } = setup();
      let outcome: unknown = "waiting";
      corrections.save(correct(["chest"])).then(
        () => (outcome = "saved"),
        (error: unknown) => (outcome = error),
      );
      await settle();
      await settle();
      expect(outcome).toBe(failure);
      expect(store.items()).toEqual([]);
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledOnce();
    });

    it("holds the account's lock until Firestore's cache has it, not until the server answers", async () => {
      cachingWrites(neverAnswered);
      const { corrections, store } = setup({ guard: recordingGuard() });
      void corrections.save(correct(["chest"]));
      await settle();
      const unlock = firestore.calls.indexOf("unlock");
      expect(firestore.calls[0]).toBe("lock");
      expect(unlock).toBeGreaterThan(firestore.calls.indexOf(`setDoc ${PATH}`));
      expect(firestore.calls.lastIndexOf(`cacheRead ${PATH}`)).toBeLessThan(unlock);
      expect(store.items()).toEqual([]);
    });
  });

  describe("offline", () => {
    it("sends only the last of two saves of one exercise held before the account is ready", async () => {
      const { corrections, store, ready } = setup({ ready: false });
      const first = corrections.save(correct(["chest"], ["triceps"]));
      const second = corrections.save(correct(["deltoids"]));
      await settle();
      expect(store.items()).toEqual([held(correct(["deltoids"]))]);
      expect(firestore.setDoc).not.toHaveBeenCalled();

      ready();
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(sent()).toEqual([document(["deltoids"])]);
      // Both settle once the server has the last one.
      await expect(first).resolves.toBeUndefined();
      await expect(second).resolves.toBeUndefined();
    });

    it("does not drop the second save although the cache already holds the first", async () => {
      cachingWrites(neverAnswered);
      const { corrections, store } = setup();
      void corrections.save(correct(["chest"]));
      await settle();
      void corrections.save(correct(["deltoids"]));
      await settle();
      await expect(corrections.flushNow()).resolves.toBe(0);
      // Firestore sends its own queue in order, so the last one is what stays on the server.
      expect(sent()).toEqual([document(["chest"]), document(["deltoids"])]);
      expect(firestore.cache.get(PATH)).toEqual(document(["deltoids"]));
      expect(store.items()).toEqual([]);
    });

    it("sends an edit held from an earlier page load although the cache holds an older version", async () => {
      firestore.cache.set(PATH, document(["chest"]));
      const { corrections, store, ready } = setup({ ready: false });
      store.save([held(correct(["deltoids"], ["triceps"]))]);
      ready();
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(sent()).toEqual([document(["deltoids"], ["triceps"])]);
      expect(store.items()).toEqual([]);
    });

    it("sends a held correction even when the cache holds the same muscles, as it may be stale", async () => {
      firestore.cache.set(PATH, document(["chest"]));
      const { corrections, store, ready } = setup({ ready: false });
      store.save([held(correct(["chest"]))]);
      ready();
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(sent()).toEqual([document(["chest"])]);
    });

    it("sends only what can be read of a held correction, as another version may have held it", async () => {
      const { corrections, store, ready } = setup({ ready: false });
      const groups = ["chest", "neck", "chest"] as MuscleGroupId[];
      store.save([held(correct(groups, ["chest", "triceps"]))]);
      ready();
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(sent()).toEqual([document(["chest"], ["triceps"])]);
    });

    it("keeps an unanswered correction held while the cache does not have it, listed and unreported", async () => {
      cachingWrites(neverAnswered);
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const { corrections, store } = setup();
      const { seen } = watch(corrections);
      serverSends([{ id: KEY, data: document(["chest"]) }]);
      let outcome = "waiting";
      corrections.save(correct(["deltoids"])).then(
        () => (outcome = "saved"),
        () => (outcome = "failed"),
      );
      await settle();
      await expect(corrections.flushNow()).resolves.toBe(1);
      expect(outcome).toBe("waiting");
      expect(store.items()).toEqual([held(correct(["deltoids"]))]);
      expect(seen.at(-1)).toEqual([correct(["deltoids"])]);
    });

    it("passes on any other cache failure, keeping the correction held", async () => {
      const failure = new FirebaseError("internal", "the cache is broken");
      cachingWrites(neverAnswered);
      firestore.cacheFailure = failure;
      const { corrections, store, ready } = setup({ ready: false });
      store.save([held(correct(["chest"]))]);
      ready();
      await expect(corrections.flushNow()).resolves.toBe(1);
      expect(errors).toHaveBeenCalledWith("A pending write could not be stored", failure);
      expect(store.items()).toHaveLength(1);
    });

    it("removes after a save: a save still held here is never sent", async () => {
      const { corrections, store, ready } = setup({ ready: false });
      const saved = corrections.save(correct(["chest"]));
      await settle();
      const removed = corrections.remove(KEY);
      await settle();
      // The removal is held in its place, by name (D12 c).
      expect(store.items()).toEqual([held({ key: KEY, removed: true })]);
      expect(firestore.deleteDoc).not.toHaveBeenCalled();
      ready();
      await expect(removed).resolves.toBeUndefined();
      await expect(saved).resolves.toBeUndefined();
      expect(store.items()).toEqual([]);
      await corrections.flushNow();
      expect(firestore.setDoc).not.toHaveBeenCalled();
      expect(firestore.deleteDoc).toHaveBeenCalledWith({ path: PATH, id: KEY });
    });

    it("removes after a save the cache already took, and a flush does not bring it back", async () => {
      cachingWrites(neverAnswered);
      const { corrections, store } = setup();
      void corrections.save(correct(["chest"]));
      await settle();
      void corrections.remove(KEY);
      await settle();
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(firestore.calls.filter((call) => !call.startsWith("cacheRead"))).toEqual([
        `setDoc ${PATH}`,
        `deleteDoc ${PATH}`,
      ]);
      expect(firestore.cache.has(PATH)).toBe(false);
      expect(store.items()).toEqual([]);
    });
  });

  describe("versions and the server's answers", () => {
    it("never sends again a version the server took, even once another device changed it", async () => {
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const { corrections, store } = setup();
      const { seen } = watch(corrections);
      serverSends([]);
      await corrections.save(correct(["chest"]));
      await settle();
      expect(store.items()).toEqual([]);
      const tries = firestore.setDoc.mock.calls.length;

      firestore.cacheFailure = null;
      firestore.cache.set(PATH, document(["abs"]));
      serverSends([{ id: KEY, data: document(["abs"]) }]);
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledTimes(tries);
      expect(seen.at(-1)).toEqual([correct(["abs"])]);
    });

    it("does not count the answer to an older version as the answer to a newer one", async () => {
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const answers: (() => void)[] = [];
      cachingWrites(
        () =>
          new Promise<void>((resolve) => {
            answers.push(resolve);
          }),
      );
      const { corrections, store } = setup();
      const first = corrections.save(correct(["chest"]));
      await settle();
      const second = corrections.save(correct(["deltoids"]));
      await settle();
      answers.shift()?.();
      await settle();
      expect(store.items()).toEqual([held(correct(["deltoids"]))]);

      answers.splice(0).forEach((answer) => {
        answer();
      });
      await settle();
      expect(store.items()).toEqual([]);
      expect(sent().at(-1)).toEqual(document(["deltoids"]));
      await expect(first).resolves.toBeUndefined();
      await expect(second).resolves.toBeUndefined();
    });

    it("logs a failure of the flush that follows the server's answer", async () => {
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const answers: (() => void)[] = [];
      cachingWrites(
        () =>
          new Promise<void>((resolve) => {
            answers.push(resolve);
          }),
      );
      const broken = new Error("the account check broke");
      let fail = false;
      const corrections = createFirestoreMuscleCorrections({} as never, "u1", {
        store: memoryStore(),
        whenReady: () => (fail ? Promise.reject(broken) : Promise.resolve(true)),
      });
      void corrections.save(correct(["chest"]));
      await settle();
      fail = true;
      answers.splice(0).forEach((answer) => {
        answer();
      });
      await settle();
      expect(errors).toHaveBeenCalledWith(
        "Sending held muscle corrections after the server answered failed",
        broken,
      );
    });
  });

  describe("corrections held from an earlier page load that the server refuses", () => {
    const onDevice = () => createLocalStorageMuscleCorrectionOutbox("u1").refused;
    const refuseEarlierLoad = async (keys: string[], refused?: RefusedCorrectionsStore) => {
      cachingWrites(() => Promise.reject(new FirebaseError("permission-denied", "refused")));
      const page = setup({ ready: false, refused });
      page.store.save(keys.map((key) => held(correct(["chest"], [], key))));
      page.ready();
      await page.corrections.flushNow();
      await settle();
      cachingWrites();
      return page;
    };

    it("drops and reports them, sorted, to every listener, whenever it started listening", async () => {
      const { corrections, store } = await refuseEarlierLoad(["remo", KEY]);
      expect(store.items()).toEqual([]);
      expect(watchRefused(corrections).seen).toEqual([[KEY, "remo"]]);
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledTimes(2);
    });

    it("forgets one once dismissed or saved again, and stops telling a listener that left", async () => {
      const { corrections } = await refuseEarlierLoad(["remo", KEY]);
      const { seen } = watchRefused(corrections);
      const gone = watchRefused(corrections);
      gone.stop();
      corrections.dismissRefused("remo");
      expect(seen.at(-1)).toEqual([KEY]);
      await corrections.save(correct(["deltoids"]));
      expect(seen.at(-1)).toEqual([]);
      expect(gone.seen).toHaveLength(1);
    });

    it("still reports them after a reload, until they are dismissed or discarded", async () => {
      const { corrections } = await refuseEarlierLoad(["remo", KEY], onDevice());
      const afterReload = () => watchRefused(setup({ refused: onDevice() }).corrections).seen;
      expect(afterReload()).toEqual([[KEY, "remo"]]);
      corrections.dismissRefused("remo");
      expect(afterReload()).toEqual([[KEY]]);

      createLocalStorageMuscleCorrectionOutbox("u1").discard();
      // A page still running does not write back what was discarded.
      corrections.dismissRefused("curl");
      expect(afterReload()).toEqual([[]]);
      expect(localStorage.getItem(refusedMuscleCorrectionsKey("u1"))).toBeNull();
    });

    it("keeps what another tab recorded when this one dismisses a key", async () => {
      onDevice().save(["curl"]);
      const tab = setup({ refused: onDevice() });
      await refuseEarlierLoad(["remo"], onDevice());
      tab.corrections.dismissRefused("curl");
      expect(onDevice().load()).toEqual(["remo"]);
      expect(watchRefused(tab.corrections).seen).toEqual([["remo"]]);
    });
  });

  describe("a refusal that arrives after the cache held the earlier page load's correction (R3-001)", () => {
    /** Holds a correction from an earlier page load, which the cache takes and the queue drops. */
    const confirmedByCache = async () => {
      const refusals: (() => void)[] = [];
      cachingWrites(
        () =>
          new Promise<void>((_resolve, reject) => {
            refusals.push(() => {
              reject(new FirebaseError("permission-denied", "refused"));
            });
          }),
      );
      const { refused: onDevice } = createLocalStorageMuscleCorrectionOutbox("u1");
      const page = setup({ ready: false, refused: onDevice });
      page.store.save([held(correct(["chest"]))]);
      page.ready();
      await expect(page.corrections.flushNow()).resolves.toBe(0);
      expect(page.store.items()).toEqual([]);
      const refused = watchRefused(page.corrections);
      expect(refused.seen).toEqual([[]]);
      return {
        ...page,
        refused,
        onDevice,
        /** The server refuses the oldest write it has not answered. */
        refuse: async () => {
          refusals.shift()?.();
          await settle();
        },
      };
    };

    it("reports it, on the device too, and never sends it again", async () => {
      const { corrections, refused, onDevice, refuse } = await confirmedByCache();
      await refuse();
      expect(refused.seen.at(-1)).toEqual([KEY]);
      expect(onDevice.load()).toEqual([KEY]);
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledOnce();
    });

    it("does not report it once the exercise was saved again", async () => {
      const { corrections, refused, onDevice, refuse } = await confirmedByCache();
      const told = expect(corrections.save(correct(["deltoids"]))).rejects.toThrow("refused");
      await settle();
      await refuse();
      expect(refused.seen).toEqual([[]]);
      expect(onDevice.load()).toEqual([]);
      // The new one's own refusal is told and kept (D12 e).
      await refuse();
      await told;
      expect(onDevice.load()).toEqual([KEY]);
    });

    it("does not report it once the correction was removed", async () => {
      const { corrections, refused, onDevice, refuse } = await confirmedByCache();
      const told = expect(corrections.remove(KEY)).rejects.toThrow("refused");
      await settle();
      await refuse();
      expect(refused.seen).toEqual([[]]);
      expect(onDevice.load()).toEqual([]);
      await refuse();
      await told;
      expect(onDevice.load()).toEqual([KEY]);
    });

    it("does not report it while another tab holds a newer save of the exercise", async () => {
      const { store, refused, onDevice, refuse } = await confirmedByCache();
      store.save([held(correct(["deltoids"]))]);
      await refuse();
      expect(refused.seen).toEqual([[]]);
      expect(onDevice.load()).toEqual([]);
    });
  });

  describe("another account's held writes", () => {
    it("are never sent, listed or discarded by this account", async () => {
      const mine = createLocalStorageMuscleCorrectionOutbox("u1");
      const theirs = createLocalStorageMuscleCorrectionOutbox("u2");
      theirs.store.put?.(held(correct(["abs"], [], "crunch")));
      mine.store.put?.(held(correct(["chest"])));
      const corrections = createFirestoreMuscleCorrections({} as never, "u1", {
        store: mine.store,
        whenReady: () => Promise.resolve(true),
        refused: mine.refused,
      });
      const { seen } = watch(corrections);
      serverSends([]);
      await expect(corrections.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc.mock.calls.map(([ref]) => ref.path)).toEqual([PATH]);
      expect(seen.flat().every(({ key }) => key === KEY)).toBe(true);
      expect(theirs.store.load()).toEqual([held(correct(["abs"], [], "crunch"))]);
    });

    it("are kept, not sent, while another account is the one signed in", async () => {
      const store = memoryStore();
      const corrections = createFirestoreMuscleCorrections({} as never, "u1", {
        store,
        // As accountReady answers when the session belongs to someone else.
        whenReady: () => Promise.resolve(false),
      });
      void corrections.save(correct(["chest"]));
      await expect(corrections.flushNow()).resolves.toBe(1);
      expect(firestore.setDoc).not.toHaveBeenCalled();
      expect(store.items()).toEqual([held(correct(["chest"]))]);
    });
  });

  it("removes the exercise's document under the lock, until Firestore's cache has the change", async () => {
    cachingWrites(neverAnswered);
    const { corrections } = setup({ guard: recordingGuard() });
    void corrections.remove(KEY);
    await settle();
    expect(firestore.calls).toEqual(["lock", `deleteDoc ${PATH}`, `cacheRead ${PATH}`, "unlock"]);
  });

  it("passes the server's refusal of a removal on", async () => {
    const refusal = new Error("permission-denied");
    cachingWrites(() => Promise.reject(refusal));
    await expect(setup().corrections.remove(KEY)).rejects.toBe(refusal);
  });

  it("writes and removes nothing when the lock refuses, and passes the refusal on", async () => {
    const refusal = new Error("signed out in another tab");
    const { corrections, store } = setup({ guard: () => Promise.reject(refusal) });
    await expect(corrections.save(correct(["chest"]))).rejects.toBe(refusal);
    await expect(corrections.remove(KEY)).rejects.toBe(refusal);
    expect(firestore.setDoc).not.toHaveBeenCalled();
    expect(firestore.deleteDoc).not.toHaveBeenCalled();
    expect(store.items()).toEqual([]);
  });

  describe("the live list", () => {
    it("listens to the account's corrections and lists the readable ones by key", () => {
      const { corrections } = setup();
      const { seen } = watch(corrections);
      expect(firestore.listened.map(({ query }) => query)).toEqual([
        { path: "users/u1/exerciseMuscles" },
      ]);
      serverSends([
        { id: "remo", data: { primary: ["upperBack", "neck"], secondary: ["upperBack"], x: 1 } },
        { id: "nothing left", data: { primary: ["neck"], secondary: [], updatedAt: {} } },
        { id: "curl", data: document(["biceps"], ["forearms"]) },
      ]);
      expect(seen).toEqual([
        [correct(["biceps"], ["forearms"], "curl"), correct(["upperBack"], [], "remo")],
      ]);
    });

    it("shows a held correction over the one Firestore has", async () => {
      const { corrections } = setup({ ready: false });
      const { seen } = watch(corrections);
      serverSends([
        { id: KEY, data: document(["chest"], ["triceps"]) },
        { id: "remo", data: document(["upperBack"]) },
      ]);
      void corrections.save(correct(["deltoids"]));
      void corrections.save(correct(["biceps"], [], "curl"));
      await settle();
      expect(seen.at(-1)).toEqual([
        correct(["biceps"], [], "curl"),
        correct(["deltoids"]),
        correct(["upperBack"], [], "remo"),
      ]);
    });
  });
});
