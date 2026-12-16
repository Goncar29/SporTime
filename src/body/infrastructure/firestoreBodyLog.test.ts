import { FirebaseError } from "firebase/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OutboxStore, Pending } from "../../shared/application/outbox";
import { INVALID_BODY_ENTRY, type BodyEntry } from "../domain/bodyEntry";
import { createLocalStorageBodyOutbox, refusedBodyDaysKey } from "./bodyOutboxStores";
import { createFirestoreBodyLog, type RefusedDaysStore } from "./firestoreBodyLog";

const SERVER_TIME = { serverTimestamp: true };

const firestore = vi.hoisted(() => ({
  /** What this device's cache holds, by path. */
  cache: new Map<string, unknown>(),
  /** What happened, in order, including cache reads. */
  calls: [] as string[],
  setDoc: vi.fn((_ref: { path: string }, _data: unknown, ..._options: unknown[]) =>
    Promise.resolve(),
  ),
  deleteDoc: vi.fn((_ref: { path: string }) => Promise.resolve()),
  /** What the server holds under users/u1/bodyLog, newest first, as getDocsFromServer reads it. */
  server: [] as { id: string; data: unknown }[],
  /** The queries getDocsFromServer was asked, in order. */
  serverQueries: [] as { path: string; constraints: Record<string, unknown>[] }[],
  /** The live queries, with the listener each one feeds. */
  listened: [] as {
    query: unknown;
    onData: (snapshot: { docs: { id: string; data: () => unknown }[] }) => void;
  }[],
  offline: false,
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
  getDocsFromServer: (q: { path: string; constraints: Record<string, unknown>[] }) => {
    firestore.serverQueries.push(q);
    if (firestore.offline) return Promise.reject(new Error("Failed to get documents from server"));
    const after = q.constraints.find((item) => "startAfter" in item)?.startAfter as
      | { id: string }
      | undefined;
    const size = q.constraints.find((item) => "limit" in item)?.limit as number;
    const from = after ? firestore.server.findIndex(({ id }) => id === after.id) + 1 : 0;
    const docs = firestore.server
      .slice(from, from + size)
      .map(({ id, data }) => ({ id, data: () => data }));
    return Promise.resolve({ docs, empty: docs.length === 0 });
  },
  limit: (count: number) => ({ limit: count }),
  onSnapshot: (
    q: unknown,
    onData: (snapshot: { docs: { id: string; data: () => unknown }[] }) => void,
  ) => {
    firestore.listened.push({ query: q, onData });
    return () => undefined;
  },
  orderBy: (field: string, direction: string) => ({ orderBy: [field, direction] }),
  startAfter: (cursor: unknown) => ({ startAfter: cursor }),
  query: (ref: { path: string }, ...constraints: unknown[]) => ({ path: ref.path, constraints }),
  serverTimestamp: () => SERVER_TIME,
  setDoc: firestore.setDoc,
  deleteDoc: firestore.deleteDoc,
}));

const DAY = "2025-03-01";
const PATH = `users/u1/bodyLog/${DAY}`;

type Guard = <T>(write: () => Promise<T>) => Promise<T>;

function memoryStore(): OutboxStore<BodyEntry> & { items: () => Pending<BodyEntry>[] } {
  let items: Pending<BodyEntry>[] = [];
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
}: { guard?: Guard; ready?: boolean; refused?: RefusedDaysStore } = {}) {
  const store = memoryStore();
  let open: (value: boolean) => void = () => undefined;
  const whenReady = ready
    ? Promise.resolve(true)
    : new Promise<boolean>((resolve) => {
        open = resolve;
      });
  const log = createFirestoreBodyLog({} as never, "u1", {
    store,
    whenReady: () => whenReady,
    guard,
    refused,
  });
  return {
    log,
    store,
    ready: () => {
      open(true);
    },
  };
}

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

const neverAnswered = () => new Promise<void>(() => undefined);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function watch(log: ReturnType<typeof setup>["log"]) {
  const seen: BodyEntry[][] = [];
  const stop = log.subscribe(
    (items) => {
      seen.push(items);
    },
    () => undefined,
  );
  return { seen, stop };
}

/** What the live query hears from Firestore: these documents, as given. */
function serverSends(docs: { id: string; data: unknown }[]) {
  firestore.listened
    .at(-1)
    ?.onData({ docs: docs.map(({ id, data }) => ({ id, data: () => data })) });
}

describe("createFirestoreBodyLog (T2, S8, D2)", () => {
  beforeEach(() => {
    firestore.cache.clear();
    firestore.calls.length = 0;
    firestore.server.length = 0;
    firestore.serverQueries.length = 0;
    firestore.listened.length = 0;
    firestore.offline = false;
    firestore.cacheFailure = null;
    firestore.setDoc.mockReset();
    firestore.deleteDoc.mockReset();
    cachingWrites();
  });

  describe("saving a day", () => {
    it("writes the day's document under its date, the whole of it, with the server's time", async () => {
      const { log, store } = setup();
      await log.save({ date: DAY, weightG: 80_500, waistMm: 850 });
      expect(firestore.setDoc).toHaveBeenCalledOnce();
      const [ref, data, ...options] = firestore.setDoc.mock.calls[0] ?? [];
      expect(ref).toEqual({ path: PATH, id: DAY });
      expect(data).toEqual({ date: DAY, weightG: 80_500, waistMm: 850, updatedAt: SERVER_TIME });
      // No merge: the document is replaced, so a value cleared since is gone.
      expect(options).toEqual([]);
      expect(store.items()).toEqual([]);
    });

    it("replaces the day: a value cleared since the last save is not written again (S3)", async () => {
      const { log } = setup();
      await log.save({ date: DAY, weightG: 80_500, waistMm: 850 });
      await log.save({ date: DAY, weightG: 80_000 });
      expect(firestore.setDoc).toHaveBeenCalledTimes(2);
      expect(firestore.setDoc.mock.calls[1]?.[1]).toEqual({
        date: DAY,
        weightG: 80_000,
        updatedAt: SERVER_TIME,
      });
      expect(firestore.setDoc.mock.calls[1]).toHaveLength(2);
    });

    it("writes only the entry's own fields, whatever else the object carries", async () => {
      const { log } = setup();
      await log.save({ date: DAY, weightG: 80_500, id: "x", note: "hi" } as BodyEntry);
      expect(firestore.setDoc.mock.calls[0]?.[1]).toEqual({
        date: DAY,
        weightG: 80_500,
        updatedAt: SERVER_TIME,
      });
    });

    it("sends a new version of a day this device's cache already holds, even when held first", async () => {
      // Saved before, so the cache holds the day; the new version waits for the account to be ready.
      firestore.cache.set(PATH, { date: DAY, weightG: 90_000, updatedAt: SERVER_TIME });
      const { log, store, ready } = setup({ ready: false });
      void log.save({ date: DAY, weightG: 80_000 });
      await settle();
      expect(firestore.setDoc).not.toHaveBeenCalled();
      expect(store.items()).toEqual([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);

      ready();
      await expect(log.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledOnce();
      expect(firestore.setDoc.mock.calls[0]?.[1]).toEqual({
        date: DAY,
        weightG: 80_000,
        updatedAt: SERVER_TIME,
      });
      expect(store.items()).toEqual([]);
    });

    // The cache may be stale: another device may have changed the day since (T2b, R4).
    it("sends a held day even when the cache holds the same values", async () => {
      firestore.cache.set(PATH, { date: DAY, weightG: 80_000, updatedAt: SERVER_TIME });
      const { log, store, ready } = setup({ ready: false });
      store.save([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
      ready();
      await expect(log.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc.mock.calls.map(([ref, data]) => [ref, data])).toEqual([
        [
          { path: PATH, id: DAY },
          { date: DAY, weightG: 80_000, updatedAt: SERVER_TIME },
        ],
      ]);
      expect(store.items()).toEqual([]);
    });

    it("sends a held day when the cache holds other values", async () => {
      firestore.cache.set(PATH, { date: DAY, weightG: 90_000, updatedAt: SERVER_TIME });
      const { log, store, ready } = setup({ ready: false });
      store.save([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
      ready();
      await expect(log.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc.mock.calls.map(([, data]) => data)).toEqual([
        { date: DAY, weightG: 80_000, updatedAt: SERVER_TIME },
      ]);
      expect(store.items()).toEqual([]);
    });

    it("sends a day saved again with the same values as its last save", async () => {
      const { log } = setup();
      await log.save({ date: DAY, weightG: 80_000 });
      await log.save({ date: DAY, weightG: 80_000 });
      expect(firestore.setDoc).toHaveBeenCalledTimes(2);
    });

    describe("when the cache cannot be read after the write", () => {
      let errors: ReturnType<typeof vi.spyOn>;
      beforeEach(() => {
        errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      });
      afterEach(() => {
        errors.mockRestore();
      });

      it("counts a day the cache reports `unavailable` as not stored yet, and keeps it held", async () => {
        // Offline: the server never answers, so only the cache can tell the write is stored.
        cachingWrites(neverAnswered);
        firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
        const { log, store, ready } = setup({ ready: false });
        store.save([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
        ready();
        await expect(log.flushNow()).resolves.toBe(1);
        // Each try sends it again, which is harmless: the day is replaced whole.
        const sent = firestore.setDoc.mock.calls.length;
        expect(sent).toBeGreaterThan(0);
        expect(errors).not.toHaveBeenCalled();
        expect(store.items()).toEqual([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);

        // Once the cache answers, the write sent above counts as stored.
        firestore.cacheFailure = null;
        await expect(log.flushNow()).resolves.toBe(0);
        expect(firestore.setDoc).toHaveBeenCalledTimes(sent);
        expect(store.items()).toEqual([]);
      });

      it("passes on any other cache failure, keeping the day held", async () => {
        const failure = new FirebaseError("internal", "the cache is broken");
        cachingWrites(neverAnswered);
        firestore.cacheFailure = failure;
        const { log, store, ready } = setup({ ready: false });
        store.save([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
        ready();
        await expect(log.flushNow()).resolves.toBe(1);
        expect(firestore.setDoc).toHaveBeenCalledOnce();
        expect(errors).toHaveBeenCalledWith("A pending write could not be stored", failure);
        expect(store.items()).toEqual([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
      });
    });

    it("refuses an entry with no valid value or a date that is not a real day, writing and holding nothing (T2b)", async () => {
      const { log, store } = setup({ guard: recordingGuard() });
      for (const entry of [
        { date: DAY },
        { date: DAY, weightG: 1 },
        { date: "2025-02-30", weightG: 80_000 },
        { date: "2025-13-01", weightG: 80_000 },
      ]) {
        await expect(log.save(entry)).rejects.toThrow(INVALID_BODY_ENTRY);
      }
      await log.flushNow();
      expect(firestore.setDoc).not.toHaveBeenCalled();
      expect(firestore.calls).toEqual([]);
      expect(store.items()).toEqual([]);
    });

    it("saving a day twice before it is sent holds and sends only the latest version", async () => {
      const { log, store, ready } = setup({ ready: false });
      const first = log.save({ date: DAY, weightG: 80_000, waistMm: 850 });
      const second = log.save({ date: DAY, chestMm: 1_000 });
      await settle();
      expect(store.items()).toEqual([{ id: DAY, draft: { date: DAY, chestMm: 1_000 } }]);

      ready();
      await expect(log.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc.mock.calls.map(([, data]) => data)).toEqual([
        { date: DAY, chestMm: 1_000, updatedAt: SERVER_TIME },
      ]);
      // Both settle once the server has the latest version.
      await expect(first).resolves.toBeUndefined();
      await expect(second).resolves.toBeUndefined();
    });

    it("saves while holding the account's lock, until Firestore's cache has it, not the server's answer", async () => {
      cachingWrites(neverAnswered);
      const { log, store } = setup({ guard: recordingGuard() });
      void log.save({ date: DAY, weightG: 80_000 });
      await settle();
      const unlock = firestore.calls.indexOf("unlock");
      expect(firestore.calls[0]).toBe("lock");
      expect(unlock).toBeGreaterThan(firestore.calls.indexOf(`setDoc ${PATH}`));
      expect(firestore.calls.lastIndexOf(`cacheRead ${PATH}`)).toBeLessThan(unlock);
      expect(store.items()).toEqual([]);
    });

    // T5b (L15, R4-acked-day-resent-over-newer-remote): acknowledged = done.
    it("never sends again a version the server acknowledged, even once the cache holds another device's values", async () => {
      // The cache cannot confirm the write, so only the server's answer tells it is stored.
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const { log, store } = setup();
      const { seen, stop } = watch(log);
      serverSends([]);
      await log.save({ date: DAY, weightG: 80_000 });
      await settle();
      expect(firestore.setDoc).toHaveBeenCalledOnce();
      expect(store.items()).toEqual([]);

      // Another device saves the day later, and this device's cache now holds its values.
      firestore.cacheFailure = null;
      const other = { date: DAY, weightG: 70_000, updatedAt: SERVER_TIME };
      firestore.cache.set(PATH, other);
      serverSends([{ id: DAY, data: other }]);
      await expect(log.flushNow()).resolves.toBe(0);
      await settle();
      expect(firestore.setDoc).toHaveBeenCalledOnce();
      // The later save wins on this page too: nothing held here stands over it.
      expect(seen.at(-1)).toEqual([{ date: DAY, weightG: 70_000 }]);
      stop();
    });

    it("sends a newer version saved while an older one waited for the server, until the server takes it", async () => {
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const answers: (() => void)[] = [];
      cachingWrites(
        () =>
          new Promise<void>((resolve) => {
            answers.push(resolve);
          }),
      );
      const { log, store } = setup();
      const first = log.save({ date: DAY, weightG: 80_000 });
      await settle();
      const second = log.save({ date: DAY, weightG: 81_000 });
      await settle();
      expect(store.items()).toEqual([{ id: DAY, draft: { date: DAY, weightG: 81_000 } }]);

      // The older version's answer does not complete the newer one.
      answers.shift()?.();
      await settle();
      expect(store.items()).toEqual([{ id: DAY, draft: { date: DAY, weightG: 81_000 } }]);

      answers.splice(0).forEach((answer) => {
        answer();
      });
      await settle();
      expect(store.items()).toEqual([]);
      expect(firestore.setDoc.mock.calls.at(-1)?.[1]).toEqual({
        date: DAY,
        weightG: 81_000,
        updatedAt: SERVER_TIME,
      });
      await expect(first).resolves.toBeUndefined();
      await expect(second).resolves.toBeUndefined();
    });

    // T5b (L15, R4-refused-day-retried-forever): refused = removed and reported.
    it("drops a version the server refused, rejects its save, and never sends it again", async () => {
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const refusal = new FirebaseError("permission-denied", "refused");
      cachingWrites(() => Promise.reject(refusal));
      const { log, store } = setup();
      const { seen, stop } = watch(log);
      serverSends([]);
      await expect(log.save({ date: DAY, weightG: 80_000 })).rejects.toBe(refusal);
      await settle();
      expect(store.items()).toEqual([]);
      expect(seen.at(-1)).toEqual([]);
      const sent = firestore.setDoc.mock.calls.length;

      firestore.cacheFailure = null;
      await expect(log.flushNow()).resolves.toBe(0);
      await expect(log.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledTimes(sent);

      // Saved again with the same values, it is a new version, sent and stored.
      cachingWrites();
      await log.save({ date: DAY, weightG: 80_000 });
      expect(firestore.setDoc).toHaveBeenCalledTimes(sent + 1);
      expect(store.items()).toEqual([]);
      stop();
    });

    // T4b's case, now under T5b: a refused day left from an earlier page load leaves the queue.
    it("drops a held day left from an earlier page load once the server refuses it, logging the refusal", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const older = { date: DAY, weightG: 90_000, updatedAt: SERVER_TIME };
      firestore.cache.set(PATH, older);
      const refusal = new Error("permission-denied");
      // Latency compensation: the cache takes the write, then rolls back to the older copy
      // when the server refuses it.
      firestore.setDoc.mockImplementation((ref, data) => {
        firestore.cache.set(ref.path, data);
        firestore.cache.set(ref.path, older);
        return Promise.reject(refusal);
      });
      const { log, store, ready } = setup({ ready: false });
      store.save([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
      ready();
      await log.flushNow();
      await settle();
      const refused = firestore.setDoc.mock.calls.length;
      expect(refused).toBe(1);
      expect(errors).toHaveBeenCalledWith("A pending write was refused", refusal);
      expect(store.items()).toEqual([]);

      cachingWrites();
      await expect(log.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledTimes(refused);
      expect(firestore.cache.get(PATH)).toEqual(older);
      errors.mockRestore();
    });

    it("drops a held day refused after the cache had it, and never sends it again", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const older = { date: DAY, weightG: 90_000, updatedAt: SERVER_TIME };
      firestore.cache.set(PATH, older);
      const refusal = new Error("permission-denied");
      // The cache takes the write but the cache read fails, so the day stays held; then the
      // server refuses it and the cache rolls back to the older copy.
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const refusals: (() => void)[] = [];
      firestore.setDoc.mockImplementation((ref, data) => {
        firestore.cache.set(ref.path, data);
        return new Promise<void>((_resolve, reject) => {
          refusals.push(() => {
            firestore.cache.set(ref.path, older);
            reject(refusal);
          });
        });
      });
      const { log, store, ready } = setup({ ready: false });
      store.save([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
      ready();
      await expect(log.flushNow()).resolves.toBe(1);
      const refused = firestore.setDoc.mock.calls.length;
      expect(refused).toBeGreaterThan(0);
      refusals.forEach((refuse) => {
        refuse();
      });
      await settle();
      expect(errors).toHaveBeenCalledWith("A pending write was refused", refusal);
      expect(store.items()).toEqual([]);
      firestore.cacheFailure = null;
      cachingWrites();

      await expect(log.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc).toHaveBeenCalledTimes(refused);
      expect(firestore.cache.get(PATH)).toEqual(older);
      errors.mockRestore();
    });

    // T5b: offline unchanged.
    it("keeps a version the server has not answered held offline, listed and unreported", async () => {
      cachingWrites(neverAnswered);
      firestore.cacheFailure = new FirebaseError("unavailable", "not in the cache");
      const { log, store } = setup();
      const { seen, stop } = watch(log);
      serverSends([{ id: DAY, data: { date: DAY, weightG: 90_000 } }]);
      let outcome = "waiting";
      log.save({ date: DAY, weightG: 80_000 }).then(
        () => (outcome = "saved"),
        () => (outcome = "failed"),
      );
      await settle();
      await expect(log.flushNow()).resolves.toBe(1);
      await settle();
      expect(outcome).toBe("waiting");
      expect(store.items()).toEqual([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
      expect(seen.at(-1)).toEqual([{ date: DAY, weightG: 80_000 }]);
      stop();
    });

    describe("T5c (L17)", () => {
      let errors: ReturnType<typeof vi.spyOn>;
      beforeEach(() => {
        errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      });
      afterEach(() => {
        errors.mockRestore();
      });

      const watchRefused = (log: ReturnType<typeof setup>["log"]) => {
        const seen: string[][] = [];
        const stop = log.subscribeRefused((dates) => {
          seen.push(dates);
        });
        return { seen, stop };
      };

      // R3-001: a write that fails before Firestore hands back an answer is a refusal too.
      it("handles a write that throws at once like a refusal: its save is rejected, it leaves the queue and is never sent again", async () => {
        const failure = new Error("invalid data");
        firestore.setDoc.mockImplementation(() => {
          throw failure;
        });
        const { log, store } = setup();
        const refused = watchRefused(log);
        let outcome: unknown = "waiting";
        log.save({ date: DAY, weightG: 80_000 }).then(
          () => (outcome = "saved"),
          (error: unknown) => (outcome = error),
        );
        await settle();
        await settle();
        expect(outcome).toBe(failure);
        expect(store.items()).toEqual([]);
        await expect(log.flushNow()).resolves.toBe(0);
        await expect(log.flushNow()).resolves.toBe(0);
        expect(firestore.setDoc).toHaveBeenCalledOnce();
        expect(errors).not.toHaveBeenCalledWith("A pending write could not be stored", failure);
        // Its save was told, so it is not reported a second time.
        expect(refused.seen.at(-1)).toEqual([]);
        refused.stop();
      });

      it("reports a day held from an earlier page load whose write throws at once, and drops it", async () => {
        const failure = new Error("invalid data");
        firestore.setDoc.mockImplementation(() => {
          throw failure;
        });
        const { log, store, ready } = setup({ ready: false });
        const refused = watchRefused(log);
        store.save([{ id: DAY, draft: { date: DAY, weightG: 80_000 } }]);
        ready();
        await log.flushNow();
        await settle();
        expect(store.items()).toEqual([]);
        expect(refused.seen.at(-1)).toEqual([DAY]);
        await expect(log.flushNow()).resolves.toBe(0);
        expect(firestore.setDoc).toHaveBeenCalledOnce();
        refused.stop();
      });

      // R3-002, R4-earlier-load-refusal-dropped-silently.
      it("reports the days held from an earlier page load that the server refused, newest first, to every listener", async () => {
        const refusal = new FirebaseError("permission-denied", "refused");
        cachingWrites(() => Promise.reject(refusal));
        const { log, store, ready } = setup({ ready: false });
        const early = watchRefused(log);
        expect(early.seen).toEqual([[]]);
        store.save([
          { id: "2025-02-01", draft: { date: "2025-02-01", weightG: 80_000 } },
          { id: DAY, draft: { date: DAY, weightG: 81_000 } },
        ]);
        ready();
        await log.flushNow();
        await settle();
        expect(store.items()).toEqual([]);
        expect(early.seen.at(-1)).toEqual([DAY, "2025-02-01"]);
        // Someone listening later still hears it: nobody may have been listening when it came.
        const late = watchRefused(log);
        expect(late.seen).toEqual([[DAY, "2025-02-01"]]);
        early.stop();
        late.stop();
      });

      it("takes a refused day off the report once it is dismissed or saved again, and stops telling a listener that left", async () => {
        const refusal = new FirebaseError("permission-denied", "refused");
        cachingWrites(() => Promise.reject(refusal));
        const { log, store, ready } = setup({ ready: false });
        const refused = watchRefused(log);
        const gone = watchRefused(log);
        gone.stop();
        store.save([
          { id: "2025-02-01", draft: { date: "2025-02-01", weightG: 80_000 } },
          { id: DAY, draft: { date: DAY, weightG: 81_000 } },
        ]);
        ready();
        await log.flushNow();
        await settle();
        expect(refused.seen.at(-1)).toEqual([DAY, "2025-02-01"]);

        log.dismissRefused("2025-02-01");
        expect(refused.seen.at(-1)).toEqual([DAY]);
        cachingWrites();
        await log.save({ date: DAY, weightG: 82_000 });
        expect(refused.seen.at(-1)).toEqual([]);
        expect(gone.seen).toEqual([[]]);
        refused.stop();
      });

      it("does not report a refused day saved on this page, whose save is told instead", async () => {
        const refusal = new FirebaseError("permission-denied", "refused");
        cachingWrites(() => Promise.reject(refusal));
        const { log } = setup();
        const refused = watchRefused(log);
        await expect(log.save({ date: DAY, weightG: 80_000 })).rejects.toBe(refusal);
        await settle();
        expect(refused.seen).toEqual([[]]);
        refused.stop();
      });

      // R4-post-answer-flush-errors-swallowed.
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
        const store = memoryStore();
        const log = createFirestoreBodyLog({} as never, "u1", {
          store,
          whenReady: () => (fail ? Promise.reject(broken) : Promise.resolve(true)),
        });
        void log.save({ date: DAY, weightG: 80_000 });
        await settle();
        expect(store.items()).toHaveLength(1);
        fail = true;
        answers.splice(0).forEach((answer) => {
          answer();
        });
        await settle();
        expect(errors).toHaveBeenCalledWith(
          "Sending held body entries after the server answered failed",
          broken,
        );
      });
    });

    // T5d (L19, R4-refused-notice-lost-on-reload): the refused days outlive the page.
    describe("refused days kept on the device", () => {
      let errors: ReturnType<typeof vi.spyOn>;
      beforeEach(() => {
        localStorage.clear();
        errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      });
      afterEach(() => {
        errors.mockRestore();
        localStorage.clear();
      });

      const onDevice = () => createLocalStorageBodyOutbox("u1").refused;
      /** What a page loaded later reports at once. */
      const reportedAfterReload = () => {
        let seen: string[] | null = null;
        const stop = setup({ refused: onDevice() }).log.subscribeRefused((dates) => {
          seen = dates;
        });
        stop();
        return seen;
      };
      const refuseEarlierLoad = async (dates: string[]) => {
        cachingWrites(() => Promise.reject(new FirebaseError("permission-denied", "refused")));
        const page = setup({ ready: false, refused: onDevice() });
        page.store.save(dates.map((date) => ({ id: date, draft: { date, weightG: 80_000 } })));
        page.ready();
        await page.log.flushNow();
        await settle();
        cachingWrites();
        return page;
      };
      const stored = () => onDevice().load();

      it("still reports a refused day after a reload, before anything is sent again", async () => {
        await refuseEarlierLoad(["2025-02-01", DAY]);
        expect(reportedAfterReload()).toEqual([DAY, "2025-02-01"]);
        expect(firestore.setDoc).toHaveBeenCalledTimes(2);
      });

      it("forgets on the device a day dismissed or saved again", async () => {
        const { log } = await refuseEarlierLoad(["2025-02-01", DAY]);
        log.dismissRefused("2025-02-01");
        expect(reportedAfterReload()).toEqual([DAY]);
        await log.save({ date: DAY, weightG: 82_000 });
        expect(reportedAfterReload()).toEqual([]);
        expect(localStorage.getItem(refusedBodyDaysKey("u1"))).toBeNull();
      });

      it("forgets a day saved again on a later page load", async () => {
        await refuseEarlierLoad([DAY]);
        await setup({ refused: onDevice() }).log.save({ date: DAY, weightG: 82_000 });
        expect(reportedAfterReload()).toEqual([]);
      });

      it("ignores a corrupt record and keeps the next refusal", async () => {
        localStorage.setItem(refusedBodyDaysKey("u1"), "{not json");
        expect(reportedAfterReload()).toEqual([]);
        await refuseEarlierLoad([DAY]);
        expect(reportedAfterReload()).toEqual([DAY]);
      });

      it("still reports a refusal on this page when the device's storage is blocked", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
          throw new Error("blocked");
        });
        const { log } = await refuseEarlierLoad([DAY]);
        const seen: string[][] = [];
        log.subscribeRefused((dates) => {
          seen.push(dates);
        })();
        expect(seen).toEqual([[DAY]]);
        setItem.mockRestore();
        warn.mockRestore();
        expect(reportedAfterReload()).toEqual([]);
      });

      // T5e (L21, R3-001 + R4-refused-days-last-writer-wins-across-tabs): each change is applied
      // to the list stored now, never by writing this page's whole copy. Two logs on one storage
      // stand for two tabs.
      describe("two tabs and a forced discard (T5e)", () => {
        const X = "2025-02-01";
        const Y = "2025-01-01";
        const Z = "2025-01-15";

        it("keeps a refusal another tab recorded after this one loaded when this one dismisses a day", async () => {
          onDevice().save([Y]);
          const tabB = setup({ refused: onDevice() });
          const seenB: string[][] = [];
          const stop = tabB.log.subscribeRefused((dates) => {
            seenB.push(dates);
          });
          expect(seenB).toEqual([[Y]]);

          await refuseEarlierLoad([X]);
          expect(stored()).toEqual([X, Y]);

          tabB.log.dismissRefused(Y);
          expect(stored()).toEqual([X]);
          // This tab's listeners hear the stored list, the other tab's refusal included.
          expect(seenB.at(-1)).toEqual([X]);
          stop();
        });

        it("does not write back a day another tab dismissed when this one records a refusal", async () => {
          const tabA = await refuseEarlierLoad([X]);
          const tabB = setup({ ready: false, refused: onDevice() });
          tabB.store.save([{ id: Z, draft: { date: Z, weightG: 80_000 } }]);

          tabA.log.dismissRefused(X);
          expect(stored()).toEqual([]);

          cachingWrites(() => Promise.reject(new FirebaseError("permission-denied", "refused")));
          tabB.ready();
          await tabB.log.flushNow();
          await settle();
          expect(stored()).toEqual([Z]);
        });

        it("forgets a day saved again in a tab that never saw it refused", async () => {
          const tabB = setup({ refused: onDevice() });
          await refuseEarlierLoad([X]);
          expect(stored()).toEqual([X]);

          await tabB.log.save({ date: X, weightG: 82_000 });
          expect(stored()).toEqual([]);
          expect(localStorage.getItem(refusedBodyDaysKey("u1"))).toBeNull();
        });

        it("does not write back discarded days when a page still running dismisses a day", async () => {
          const { log } = await refuseEarlierLoad([X, Y]);
          expect(stored()).toEqual([X, Y]);

          createLocalStorageBodyOutbox("u1").discard();
          log.dismissRefused(Y);
          expect(stored()).toEqual([]);
          expect(localStorage.getItem(refusedBodyDaysKey("u1"))).toBeNull();
        });

        it("does not write back discarded days when a page still running records a refusal", async () => {
          const page = await refuseEarlierLoad([X]);
          createLocalStorageBodyOutbox("u1").discard();

          page.store.save([{ id: Z, draft: { date: Z, weightG: 80_000 } }]);
          cachingWrites(() => Promise.reject(new FirebaseError("permission-denied", "refused")));
          await page.log.flushNow();
          await settle();
          expect(stored()).toEqual([Z]);
        });
      });
    });

    it("passes the server's refusal on", async () => {
      const refusal = new Error("permission-denied");
      cachingWrites(() => Promise.reject(refusal));
      const { log } = setup();
      await expect(log.save({ date: DAY, weightG: 80_000 })).rejects.toBe(refusal);
    });
  });

  describe("removing a day", () => {
    it("deletes the day's document under the lock, until Firestore's cache has the change", async () => {
      cachingWrites(neverAnswered);
      const { log } = setup({ guard: recordingGuard() });
      void log.remove(DAY);
      await settle();
      expect(firestore.calls).toEqual(["lock", `deleteDoc ${PATH}`, `cacheRead ${PATH}`, "unlock"]);
    });

    it("drops a save of that day still held here, so it is never sent", async () => {
      const { log, store, ready } = setup({ ready: false });
      const saved = log.save({ date: DAY, weightG: 80_000 });
      await settle();
      await log.remove(DAY);
      expect(store.items()).toEqual([]);
      ready();
      await expect(saved).resolves.toBeUndefined();
      await log.flushNow();
      expect(firestore.setDoc).not.toHaveBeenCalled();
      expect(firestore.deleteDoc).toHaveBeenCalledWith({ path: PATH, id: DAY });
    });
  });

  it("writes and removes nothing when the lock refuses, and passes the refusal on", async () => {
    const refusal = new Error("signed out in another tab");
    const { log, store } = setup({ guard: () => Promise.reject(refusal) });
    await expect(log.save({ date: DAY, weightG: 80_000 })).rejects.toBe(refusal);
    await expect(log.remove(DAY)).rejects.toBe(refusal);
    expect(firestore.setDoc).not.toHaveBeenCalled();
    expect(firestore.deleteDoc).not.toHaveBeenCalled();
    expect(store.items()).toEqual([]);
  });

  describe("the live list", () => {
    it("listens to every day of the account, newest first by date", () => {
      const { log } = setup();
      const { stop } = watch(log);
      expect(firestore.listened.map(({ query }) => query)).toEqual([
        { path: "users/u1/bodyLog", constraints: [{ orderBy: ["date", "desc"] }] },
      ]);
      stop();
    });

    it("lists valid days newest first, dropping invalid ones and any whose date is not its id", () => {
      const { log } = setup();
      const { seen, stop } = watch(log);
      serverSends([
        { id: "2025-04-01", data: { date: "2025-04-01", weightG: 79_000, updatedAt: {} } },
        { id: "2025-03-15", data: { date: "2025-03-14", weightG: 79_500 } },
        { id: "2025-03-10", data: { date: "2025-03-10", weightG: 1 } },
        { id: "2025-03-01", data: { date: "2025-03-01", waistMm: 850, extra: "x" } },
      ]);
      expect(seen.at(-1)).toEqual([
        { date: "2025-04-01", weightG: 79_000 },
        { date: "2025-03-01", waistMm: 850 },
      ]);
      stop();
    });

    it("shows a day held here, in its held version, over the one Firestore has", async () => {
      const { log } = setup({ ready: false });
      const { seen, stop } = watch(log);
      serverSends([
        { id: "2025-04-01", data: { date: "2025-04-01", weightG: 79_000 } },
        { id: DAY, data: { date: DAY, weightG: 90_000, waistMm: 850 } },
      ]);
      void log.save({ date: DAY, weightG: 80_000 });
      void log.save({ date: "2025-05-01", armMm: 350 });
      await settle();
      expect(seen.at(-1)).toEqual([
        { date: "2025-05-01", armMm: 350 },
        { date: "2025-04-01", weightG: 79_000 },
        { date: DAY, weightG: 80_000 },
      ]);
      stop();
    });
  });

  describe("listing every day for an export (S9)", () => {
    it("reads every day from the server in pages, newest first, skipping invalid ones", async () => {
      const total = 1_201;
      const days: string[] = [];
      for (let index = 0; index < total; index++) {
        const date = new Date(Date.UTC(2025, 0, 1) - index * 86_400_000).toISOString().slice(0, 10);
        days.push(date);
        firestore.server.push({ id: date, data: { date, weightG: 80_000 } });
      }
      firestore.server.splice(5, 0, { id: "2030-01-01", data: { date: "2030-01-02", weightG: 1 } });
      const { log } = setup();
      const listed = await log.listAll();

      expect(listed.map(({ date }) => date)).toEqual(days);
      expect(firestore.serverQueries.length).toBeGreaterThan(1);
      firestore.serverQueries.forEach((q, index) => {
        expect(q.path).toBe("users/u1/bodyLog");
        expect(q.constraints).toContainEqual({ orderBy: ["date", "desc"] });
        expect(q.constraints.some((item) => "limit" in item)).toBe(true);
        expect(q.constraints.some((item) => "startAfter" in item)).toBe(index > 0);
      });
    });

    it("adds the days still held here, their held version winning, newest first", async () => {
      firestore.server.push(
        { id: "2025-04-01", data: { date: "2025-04-01", weightG: 79_000 } },
        { id: DAY, data: { date: DAY, weightG: 90_000 } },
        { id: "2025-02-01", data: { date: "2025-02-01", weightG: 81_000 } },
      );
      const { log, store } = setup({ ready: false });
      store.save([
        { id: DAY, draft: { date: DAY, weightG: 80_000 } },
        { id: "2025-03-15", draft: { date: "2025-03-15", hipsMm: 950 } },
        { id: "2025-03-20", draft: { date: "2025-03-21", hipsMm: 950 } },
      ]);
      await expect(log.listAll()).resolves.toEqual([
        { date: "2025-04-01", weightG: 79_000 },
        { date: "2025-03-15", hipsMm: 950 },
        { date: DAY, weightG: 80_000 },
        { date: "2025-02-01", weightG: 81_000 },
      ]);
    });

    it("fails when the server cannot be reached", async () => {
      firestore.offline = true;
      const { log } = setup();
      await expect(log.listAll()).rejects.toThrow("Failed to get documents from server");
    });
  });
});
