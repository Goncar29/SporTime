import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OutboxStore } from "../../shared/application/outbox";
import { HISTORY_WINDOW } from "../application/ports";
import { defaultConfig, toStoredConfig } from "../../workouts/domain/workout";
import type { HistoryDraft, HistoryEntry } from "../domain/historyEntry";
import type { RoutineSession, RoutineSessionDraft } from "../domain/routineSession";
import { createFirestoreHistoryLog } from "./firestoreHistoryLog";
import { createLocalStorageHistoryOutboxes } from "./historyOutboxStores";

const firestore = vi.hoisted(() => ({
  /** Paths whose document this device's cache holds. */
  cached: new Set<string>(),
  /** What happened, in order, including cache reads. */
  calls: [] as string[],
  setDoc: vi.fn((_ref: { path: string }, _data?: unknown) => Promise.resolve()),
  deleteDoc: vi.fn((_ref: { path: string }) => Promise.resolve()),
  updateDoc: vi.fn((_ref: { path: string }, _data?: unknown) => Promise.resolve()),
  /** Paths the server holds, as getDocFromServer reads them; null when it cannot be reached. */
  onServer: new Set<string>() as Set<string> | null,
  getCountFromServer: vi.fn((_query: unknown) => Promise.resolve({ data: () => ({ count: 3 }) })),
  /** The ids new documents get, in order; then "new-id". */
  ids: [] as string[],
  /** What the server holds under users/u1/history, newest first, as getDocsFromServer reads it. */
  server: [] as { id: string; data: unknown }[],
  /** The queries getDocsFromServer was asked, in order. */
  serverQueries: [] as { path: string; constraints: Record<string, unknown>[] }[],
  /** The queries onSnapshot listens to. */
  listened: [] as unknown[],
  offline: false,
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
  getDocFromServer: (ref: { path: string }) => {
    firestore.calls.push(`serverRead ${ref.path}`);
    const onServer = firestore.onServer;
    if (!onServer) return Promise.reject(new Error("offline"));
    return Promise.resolve({ exists: () => onServer.has(ref.path) });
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
  onSnapshot: (q: unknown) => {
    firestore.listened.push(q);
    return () => undefined;
  },
  orderBy: (field: string, direction: string) => ({ orderBy: [field, direction] }),
  startAfter: (cursor: unknown) => ({ startAfter: cursor }),
  query: (ref: { path: string }, ...constraints: unknown[]) => ({ path: ref.path, constraints }),
  where: (field: string, op: string, value: unknown) => ({ where: [field, op, value] }),
  getCountFromServer: firestore.getCountFromServer,
  setDoc: firestore.setDoc,
  deleteDoc: firestore.deleteDoc,
  updateDoc: firestore.updateDoc,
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

/** Without `ready`, the account never gets ready, so nothing held is sent meanwhile. */
function setup(guard?: Guard, ready = true) {
  let items: { id: string; draft: HistoryDraft }[] = [];
  const store: OutboxStore<HistoryDraft> = {
    load: () => items,
    save(next) {
      items = next;
    },
  };
  const routineStore = memoryStore();
  const log = createFirestoreHistoryLog({} as never, "u1", {
    store,
    routineStore,
    whenReady: () => (ready ? Promise.resolve(true) : new Promise<boolean>(() => undefined)),
    guard,
  });
  return { log, store, routineStore };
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

  describe("a session added under a known id (gym-mode D3)", () => {
    const RUN = "users/u1/history/run-1";

    it("is told as held as soon as this device keeps it, before the account is ready", async () => {
      const { log, store } = setup(undefined, false);
      const onHeld = vi.fn(() => {
        expect(store.load()).toEqual([{ id: "run-1", draft }]);
      });
      void log.add(draft, { id: "run-1", onHeld });
      await settle();
      expect(onHeld).toHaveBeenCalledOnce();
      expect(firestore.setDoc).not.toHaveBeenCalled();
    });

    it("is not told as held when the lock refuses it", async () => {
      const { log, store } = setup(() => Promise.reject(new Error("signed out in another tab")));
      const onHeld = vi.fn();
      await expect(log.add(draft, { id: "run-1", onHeld })).rejects.toThrow("signed out");
      expect(onHeld).not.toHaveBeenCalled();
      expect(store.load()).toEqual([]);
    });

    it("added again, while held or once stored, is written once", async () => {
      firestore.setDoc.mockImplementation((ref) => {
        firestore.cached.add(ref.path);
        return Promise.resolve();
      });
      const { log, store } = setup();
      const under = { id: "run-1", onHeld: vi.fn() };
      void log.add(draft, under);
      await expect(log.add(draft, under)).resolves.toBeUndefined();
      // Again after closing the app: Firestore's cache has it.
      await expect(log.add(draft, under)).resolves.toBeUndefined();
      await settle();
      expect(firestore.setDoc.mock.calls.map(([ref]) => ref.path)).toEqual([RUN]);
      expect(under.onHeld).toHaveBeenCalledTimes(3);
      expect(store.load()).toEqual([]);
    });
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

  describe("listing every session for an export (T2, S4, D5)", () => {
    const stored = (finishedAt: number) => ({
      config: toStoredConfig(defaultConfig("stopwatch")),
      finishedAt,
      activeMs: 60_000,
      marks: 0,
    });

    beforeEach(() => {
      localStorage.clear();
      firestore.server.length = 0;
      firestore.serverQueries.length = 0;
      firestore.listened.length = 0;
      firestore.offline = false;
    });

    it("reads every session from the server in pages, newest first, skipping invalid ones", async () => {
      const total = 1_201;
      for (let index = 0; index < total; index++) {
        firestore.server.push({ id: `s${index}`, data: stored(10_000 - index) });
      }
      firestore.server.splice(5, 0, { id: "broken", data: { finishedAt: "yesterday" } });
      const { log } = setup();
      const listed = await log.listAll();

      expect(listed).toHaveLength(total);
      expect(listed[0]).toMatchObject({ id: "s0", finishedAt: 10_000 });
      expect(listed.at(-1)).toMatchObject({ id: `s${total - 1}`, finishedAt: 10_000 - total + 1 });
      expect(new Set(listed.map(({ id }) => id)).size).toBe(total);
      expect(listed.some(({ id }) => id === "broken")).toBe(false);
      // Several pages, each ordered by finishedAt desc with a limit, each after the last one read.
      expect(firestore.serverQueries.length).toBeGreaterThan(1);
      firestore.serverQueries.forEach((q, index) => {
        expect(q.path).toBe("users/u1/history");
        expect(q.constraints).toContainEqual({ orderBy: ["finishedAt", "desc"] });
        expect(q.constraints.some((item) => "limit" in item)).toBe(true);
        expect(q.constraints.some((item) => "startAfter" in item)).toBe(index > 0);
      });
    });

    it("adds the sessions still held on this device, without duplicates, newest first", async () => {
      firestore.server.push(
        { id: "s2", data: stored(300) },
        { id: "both", data: stored(200) },
        { id: "s1", data: stored(100) },
      );
      const { log, store } = setup();
      store.save([
        { id: "held", draft: { ...draft, finishedAt: 250 } },
        { id: "both", draft: { ...draft, finishedAt: 200 } },
        { id: "bad", draft: { finishedAt: 1 } as unknown as HistoryDraft },
      ]);
      const listed = await log.listAll();
      expect(listed.map(({ id }) => id)).toEqual(["s2", "held", "both", "s1"]);
    });

    it("adds held routine sessions too", async () => {
      firestore.server.push({ id: "s1", data: stored(100) });
      const outboxes = createLocalStorageHistoryOutboxes("u1");
      outboxes.routineStore.put?.({
        id: "r1",
        draft: {
          routine: "Día A",
          exercises: [{ name: "Press banca", sets: [{ reps: 10, weight: 60, weightUnit: "kg" }] }],
          finishedAt: 500,
          activeMs: 1,
        },
      });
      const log = createFirestoreHistoryLog({} as never, "u1", {
        store: outboxes.store,
        routineStore: outboxes.routineStore,
        whenReady: () => new Promise<boolean>(() => undefined),
      });
      const listed = await log.listAll();
      expect(listed.map(({ id }) => id)).toEqual(["r1", "s1"]);
    });

    it("fails when the server cannot be reached", async () => {
      firestore.offline = true;
      const { log } = setup();
      await expect(log.listAll()).rejects.toThrow("Failed to get documents from server");
    });

    it("still listens only to the newest HISTORY_WINDOW sessions", () => {
      const { log } = setup();
      const stop = log.subscribe(
        () => undefined,
        () => undefined,
      );
      expect(firestore.listened).toEqual([
        {
          path: "users/u1/history",
          constraints: [{ orderBy: ["finishedAt", "desc"] }, { limit: HISTORY_WINDOW }],
        },
      ]);
      stop();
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

  describe("editing a routine session (history-session-edit T2, S1, S2, S7, S9, D3)", () => {
    const PATH = "users/u1/history/r1";
    const edited: RoutineSession = {
      id: "r1",
      routine: "Día A",
      exercises: [
        { name: "Press banca", sets: [{ reps: 10, weight: 60, weightUnit: "kg" }, { reps: 8 }] },
      ],
      finishedAt: 1_700_000_000_000,
      activeMs: 1_800_000,
      editedAt: 1_700_000_100_000,
    };
    const { id: _id, ...editedDraft } = edited;
    const storedEdit = {
      routine: "Día A",
      exercises: "Press banca\t10x60kg 8",
      finishedAt: 1_700_000_000_000,
      activeMs: 1_800_000,
      editedAt: 1_700_000_100_000,
    };
    const refusal = () => Object.assign(new Error("denied"), { code: "permission-denied" });

    beforeEach(() => {
      firestore.updateDoc.mockReset();
      firestore.onServer = new Set();
    });

    it("writes the whole edited session, with editedAt, settling when the server answers", async () => {
      firestore.updateDoc.mockResolvedValue(undefined);
      const { log } = setup();
      await expect(log.update(edited)).resolves.toBeUndefined();
      expect(firestore.updateDoc).toHaveBeenCalledExactlyOnceWith(
        { path: PATH, id: "r1" },
        storedEdit,
      );
      expect(firestore.setDoc).not.toHaveBeenCalled();
    });

    it("updates while holding the lock, until Firestore's cache has it, but not the server's answer", async () => {
      firestore.updateDoc.mockImplementation((ref) => {
        firestore.calls.push(`updateDoc ${ref.path}`);
        return neverAnswered();
      });
      const { log } = setup(recordingGuard());
      void log.update(edited);
      await settle();
      expect(firestore.calls).toEqual(["lock", `updateDoc ${PATH}`, `cacheRead ${PATH}`, "unlock"]);
    });

    it("revises a session still held on this device, so only the edited version is ever sent (S9)", async () => {
      const { log, routineStore } = setup(undefined, false);
      const { editedAt: _editedAt, ...original } = editedDraft;
      routineStore.save([{ id: "r1", draft: { ...original, exercises: [{ sets: [{}] }] } }]);
      let listed: HistoryEntry[] = [];
      const stop = log.subscribe(
        (items) => {
          listed = items;
        },
        () => undefined,
      );
      expect(listed).toEqual([{ id: "r1", ...original, exercises: [{ sets: [{}] }] }]);
      const ended = vi.fn();
      log.update(edited).then(ended, ended);
      await settle();
      // Not confirmed: nothing was sent yet (silent-data-loss T2b).
      expect(ended).not.toHaveBeenCalled();
      expect(routineStore.load()).toEqual([{ id: "r1", draft: editedDraft }]);
      // Still held, and listed as the edited version.
      expect(listed).toEqual([edited]);
      expect(firestore.updateDoc).not.toHaveBeenCalled();
      expect(firestore.setDoc).not.toHaveBeenCalled();
      stop();
    });

    it("sends every stored key, so a removed weight, set or exercise is gone (T2b)", async () => {
      firestore.updateDoc.mockResolvedValue(undefined);
      const { log } = setup();
      // Against `edited` ("Press banca\t10x60kg 8"), this drops the first set's weight and the second set.
      const trimmed: RoutineSession = {
        ...edited,
        exercises: [{ name: "Press banca", sets: [{ reps: 10 }] }],
      };
      await log.update(trimmed);
      const [, sent] = firestore.updateDoc.mock.calls[0] ?? [];
      expect(sent).toEqual({ ...storedEdit, exercises: "Press banca\t10" });
      expect(Object.keys(sent as object).sort()).toEqual(
        ["activeMs", "editedAt", "exercises", "finishedAt", "routine"].sort(),
      );
    });

    it("refuses an entry without a valid editedAt before revising the outbox or writing (T2b, R4-001)", async () => {
      const { log, routineStore } = setup(undefined, false);
      firestore.cached.add(PATH);
      const held = [{ id: "r1", draft: { ...editedDraft, activeMs: 1 } }];
      routineStore.save(held);
      const { editedAt: _editedAt, ...withoutEditedAt } = edited;
      for (const entry of [
        withoutEditedAt,
        { ...edited, editedAt: 1.5 },
        { ...edited, editedAt: "later" as unknown as number },
        { ...edited, editedAt: edited.finishedAt - 1 },
        { ...edited, editedAt: -1 },
      ]) {
        await expect(log.update(entry)).rejects.toThrow();
      }
      expect(routineStore.load()).toEqual(held);
      expect(firestore.updateDoc).not.toHaveBeenCalled();
      expect(firestore.setDoc).not.toHaveBeenCalled();
    });

    it("also updates it in Firestore when the held session was already handed to its cache", async () => {
      firestore.updateDoc.mockResolvedValue(undefined);
      firestore.cached.add(PATH);
      const { log, routineStore } = setup(undefined, false);
      routineStore.save([{ id: "r1", draft: { ...editedDraft, activeMs: 1 } }]);
      await log.update(edited);
      expect(routineStore.load()).toEqual([{ id: "r1", draft: editedDraft }]);
      expect(firestore.updateDoc).toHaveBeenCalledExactlyOnceWith(
        { path: PATH, id: "r1" },
        storedEdit,
      );
    });

    it("refuses a timer session without writing anything (S2)", async () => {
      const { log, store, routineStore } = setup(undefined, false);
      store.save([{ id: "t1", draft }]);
      await expect(log.update({ id: "t1", ...draft })).rejects.toThrow();
      expect(firestore.updateDoc).not.toHaveBeenCalled();
      expect(firestore.setDoc).not.toHaveBeenCalled();
      expect(store.load()).toEqual([{ id: "t1", draft }]);
      expect(routineStore.load()).toEqual([]);
    });

    it("writes nothing when the lock refuses, and passes the refusal on", async () => {
      const lockRefusal = new Error("signed out in another tab");
      const { log } = setup(() => Promise.reject(lockRefusal));
      await expect(log.update(edited)).rejects.toBe(lockRefusal);
      expect(firestore.updateDoc).not.toHaveBeenCalled();
    });

    it("says not-found when the server refused because the session was deleted elsewhere", async () => {
      firestore.updateDoc.mockRejectedValue(refusal());
      const { log } = setup();
      await expect(log.update(edited)).rejects.toMatchObject({ code: "not-found" });
      expect(firestore.setDoc).not.toHaveBeenCalled();
    });

    it("passes the refusal on when the session is still there, or the server cannot be asked", async () => {
      firestore.updateDoc.mockRejectedValue(refusal());
      firestore.onServer = new Set([PATH]);
      const { log } = setup();
      await expect(log.update(edited)).rejects.toMatchObject({ code: "permission-denied" });
      firestore.onServer = null;
      await expect(log.update(edited)).rejects.toMatchObject({ code: "permission-denied" });
    });
  });
});
