import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OutboxStore } from "../../shared/application/outbox";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryDraft, HistoryEntry } from "../domain/historyEntry";
import type { RoutineSessionDraft } from "../domain/routineSession";
import { createFirestoreHistoryLog } from "./firestoreHistoryLog";
import { createLocalStorageHistoryOutboxes } from "./historyOutboxStores";

const firestore = vi.hoisted(() => ({
  /** Paths whose document this device's cache holds. */
  cached: new Set<string>(),
  /** What happened, in order, including cache reads. */
  calls: [] as string[],
  setDoc: vi.fn((_ref: { path: string }, _data?: unknown) => Promise.resolve()),
  deleteDoc: vi.fn((_ref: { path: string }) => Promise.resolve()),
  getCountFromServer: vi.fn((_query: unknown) => Promise.resolve({ data: () => ({ count: 3 }) })),
  /** The ids new documents get, in order; then "new-id". */
  ids: [] as string[],
}));

vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  doc: (parent: { path: string }, given?: string) => {
    const id = given ?? firestore.ids.shift() ?? "new-id";
    return { path: `${parent.path}/${id}`, id };
  },
  getDocFromCache: (ref: { path: string }) => {
    firestore.calls.push(`cacheRead ${ref.path}`);
    return Promise.resolve({ exists: () => firestore.cached.has(ref.path) });
  },
  limit: () => ({}),
  onSnapshot: () => () => undefined,
  orderBy: () => ({}),
  query: (ref: { path: string }, ...constraints: unknown[]) => ({ path: ref.path, constraints }),
  where: (field: string, op: string, value: unknown) => ({ where: [field, op, value] }),
  getCountFromServer: firestore.getCountFromServer,
  setDoc: firestore.setDoc,
  deleteDoc: firestore.deleteDoc,
}));

const NEW = "users/u1/history/new-id";
const OLD = "users/u1/history/h1";
const draft: HistoryDraft = {
  config: defaultConfig("stopwatch"),
  finishedAt: 1_700_000_000_000,
  activeMs: 60_000,
  marks: 0,
};

type Guard = <T>(write: () => Promise<T>) => Promise<T>;

function setup(guard?: Guard) {
  let items: { id: string; draft: HistoryDraft }[] = [];
  const store: OutboxStore<HistoryDraft> = {
    load: () => items,
    save(next) {
      items = next;
    },
  };
  const log = createFirestoreHistoryLog({} as never, "u1", {
    store,
    routineStore: memoryStore(),
    whenReady: () => Promise.resolve(true),
    guard,
  });
  return { log, store };
}

function memoryStore(): OutboxStore<HistoryDraft> {
  let items: { id: string; draft: HistoryDraft }[] = [];
  return {
    load: () => items,
    save(next) {
      items = next;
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

const neverAnswered = () => new Promise<void>(() => undefined);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("history writes", () => {
  beforeEach(() => {
    firestore.cached.clear();
    firestore.calls.length = 0;
    firestore.setDoc.mockReset();
    firestore.deleteDoc.mockReset();
  });

  describe("while another tab may be signing out", () => {
    beforeEach(() => {
      firestore.setDoc.mockImplementation((ref) => {
        firestore.calls.push(`setDoc ${ref.path}`);
        firestore.cached.add(ref.path);
        return neverAnswered();
      });
      firestore.deleteDoc.mockImplementation((ref) => {
        firestore.calls.push(`deleteDoc ${ref.path}`);
        return neverAnswered();
      });
    });

    it("adds while holding the account's lock, until Firestore's cache has it, but not the server's answer", async () => {
      const { log, store } = setup(recordingGuard());
      void log.add(draft);
      await settle();
      const unlock = firestore.calls.indexOf("unlock");
      expect(firestore.calls[0]).toBe("lock");
      expect(unlock).toBeGreaterThan(firestore.calls.indexOf(`setDoc ${NEW}`));
      expect(firestore.calls.lastIndexOf(`cacheRead ${NEW}`)).toBeLessThan(unlock);
      expect(store.load()).toEqual([]);
    });

    it("removes while holding the lock, until Firestore's cache has the change", async () => {
      const { log } = setup(recordingGuard());
      void log.remove("h1");
      await settle();
      expect(firestore.calls).toEqual(["lock", `deleteDoc ${OLD}`, `cacheRead ${OLD}`, "unlock"]);
    });

    it("writes nothing when the lock refuses, and passes the refusal on", async () => {
      const refusal = new Error("signed out in another tab");
      const { log, store } = setup(() => Promise.reject(refusal));
      await expect(log.add(draft)).rejects.toBe(refusal);
      await expect(log.remove("h1")).rejects.toBe(refusal);
      expect(firestore.setDoc).not.toHaveBeenCalled();
      expect(firestore.deleteDoc).not.toHaveBeenCalled();
      expect(store.load()).toEqual([]);
    });
  });

  it("without a lock, adds and removes as before, settling when the server answers", async () => {
    firestore.setDoc.mockImplementation((ref) => {
      firestore.cached.add(ref.path);
      return Promise.resolve();
    });
    firestore.deleteDoc.mockResolvedValue(undefined);
    const { log } = setup();
    await expect(log.add(draft)).resolves.toBeUndefined();
    expect(firestore.setDoc).toHaveBeenCalledOnce();
    await expect(log.remove("h1")).resolves.toBeUndefined();
    expect(firestore.deleteDoc).toHaveBeenCalledWith({ path: OLD, id: "h1" });
  });

  describe("routine sessions in an outbox of their own (T12, S14, JD-A-006/JD-B-001)", () => {
    const routine: RoutineSessionDraft = {
      routine: "Día A",
      exercises: [{ name: "Press banca", sets: [{ reps: 10, weight: 60, weightUnit: "kg" }] }],
      finishedAt: draft.finishedAt + 1,
      activeMs: 1_800_000,
    };
    const keys = () =>
      Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? "").sort(
        (a, b) => a.localeCompare(b),
      );

    beforeEach(() => {
      localStorage.clear();
      firestore.ids.length = 0;
      firestore.setDoc.mockImplementation((ref) => {
        firestore.cached.add(ref.path);
        return Promise.resolve();
      });
    });

    function stalled() {
      let ready: (value: boolean) => void = () => undefined;
      const whenReady = new Promise<boolean>((resolve) => {
        ready = resolve;
      });
      const outboxes = createLocalStorageHistoryOutboxes("u1");
      const log = createFirestoreHistoryLog({} as never, "u1", {
        store: outboxes.store,
        routineStore: outboxes.routineStore,
        whenReady: () => whenReady,
      });
      return {
        log,
        outboxes,
        ready: () => {
          ready(true);
        },
      };
    }

    it("holds a routine session under the new key and a timer session under the old one", async () => {
      firestore.ids.push("t1", "r1");
      const { log } = stalled();
      void log.add(draft);
      void log.add(routine);
      await settle();
      expect(keys()).toEqual([
        "sportime.outbox.history#t1.u1",
        "sportime.outbox.routineSessions#r1.u1",
      ]);
      expect(firestore.setDoc).not.toHaveBeenCalled();
    });

    it("lists both kinds held, newest first, sends both, and counts both as held", async () => {
      const { log, outboxes, ready } = stalled();
      outboxes.store.put?.({ id: "t1", draft });
      outboxes.routineStore.put?.({ id: "r1", draft: routine });
      let listed: HistoryEntry[] = [];
      const stop = log.subscribe(
        (items) => {
          listed = items;
        },
        () => undefined,
      );
      expect(listed.map(({ id }) => id)).toEqual(["r1", "t1"]);

      ready();
      await expect(log.flushNow()).resolves.toBe(0);
      expect(firestore.setDoc.mock.calls.map(([ref]) => ref.path).sort()).toEqual([
        "users/u1/history/r1",
        "users/u1/history/t1",
      ]);
      expect(keys()).toEqual([]);
      stop();
    });

    it("counts a routine session still held among the held writes", async () => {
      firestore.setDoc.mockImplementation(() => new Promise<void>(() => undefined));
      const { log, outboxes, ready } = stalled();
      outboxes.routineStore.put?.({ id: "r1", draft: routine });
      ready();
      await expect(log.flushNow()).resolves.toBe(1);
    });

    it("discards both outboxes", () => {
      const { outboxes } = stalled();
      outboxes.store.put?.({ id: "t1", draft });
      outboxes.routineStore.put?.({ id: "r1", draft: routine });
      outboxes.discard();
      expect(keys()).toEqual([]);
    });
  });

  describe("counting sessions beyond the loaded ones (T13, S15)", () => {
    it("asks the server how many finished in [from, to), filtered only by finishedAt", async () => {
      const { log } = setup();
      await expect(log.countFinishedBetween(100, 200)).resolves.toBe(3);
      expect(firestore.getCountFromServer).toHaveBeenCalledWith({
        path: "users/u1/history",
        constraints: [{ where: ["finishedAt", ">=", 100] }, { where: ["finishedAt", "<", 200] }],
      });
    });
  });
});
