import { beforeEach, describe, expect, it } from "vite-plus/test";
import { withOutbox } from "../../shared/application/outbox";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryDraft, HistoryEntry, TimerSessionDraft } from "../domain/historyEntry";
import type { RoutineSessionDraft } from "../domain/routineSession";
import {
  createLocalStorageHistoryOutboxes,
  historyOutboxKey,
  historyRemovalsKey,
  routeHistoryDrafts,
  routineSessionOutboxKey,
} from "./historyOutboxStores";

const timer: TimerSessionDraft = {
  config: defaultConfig("stopwatch"),
  finishedAt: 1_000,
  activeMs: 60_000,
  marks: 0,
};
const routine: RoutineSessionDraft = {
  routine: "Día A",
  exercises: [{ name: "Press banca", sets: [{ reps: 10, weight: 60, weightUnit: "kg" }] }],
  finishedAt: 2_000,
  activeMs: 1_800_000,
};

describe("the history's two outboxes (T12, S14, JD-A-006/JD-B-001)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps timer sessions under the old key and routine sessions under a key of their own", () => {
    expect(historyOutboxKey("u1")).toBe("sportime.outbox.history.u1");
    expect(routineSessionOutboxKey("u1")).toBe("sportime.outbox.routineSessions.u1");
    const outboxes = createLocalStorageHistoryOutboxes("u1");
    const store = routeHistoryDrafts(outboxes);
    store.put?.({ id: "t1", draft: timer });
    store.put?.({ id: "r1", draft: routine });

    expect(createLocalStorageOutboxStore("sportime.outbox.history.u1").load()).toEqual([
      { id: "t1", draft: timer },
    ]);
    expect(createLocalStorageOutboxStore("sportime.outbox.routineSessions.u1").load()).toEqual([
      { id: "r1", draft: routine },
    ]);
    expect(store.load()).toEqual([
      { id: "t1", draft: timer },
      { id: "r1", draft: routine },
    ]);
  });

  it("keeps removals of either kind under a key of their own, erased with the rest (durable-removals D2)", () => {
    expect(historyRemovalsKey("u1")).toBe("sportime.outbox.historyRemovals.u1");
    const outboxes = createLocalStorageHistoryOutboxes("u1");
    outboxes.store.put?.({ id: "t1", draft: timer });
    outboxes.removals.put?.({ id: "t2", draft: { id: "t2", removed: true } });
    expect(Object.keys(localStorage)).toContain("sportime.outbox.historyRemovals#t2.u1");
    expect(routeHistoryDrafts(outboxes).load()).toEqual([{ id: "t1", draft: timer }]);
    expect(createLocalStorageHistoryOutboxes("u1").removals.load()).toEqual([
      { id: "t2", draft: { id: "t2", removed: true } },
    ]);
    outboxes.discard();
    expect(localStorage.length).toBe(0);
  });

  it("removes and replaces each write in its own outbox", () => {
    const store = routeHistoryDrafts(createLocalStorageHistoryOutboxes("u1"));
    store.put?.({ id: "t1", draft: timer });
    store.put?.({ id: "r1", draft: routine });
    store.remove?.("r1");
    expect(store.load()).toEqual([{ id: "t1", draft: timer }]);
    store.save([{ id: "r2", draft: routine }]);
    expect(createLocalStorageOutboxStore("sportime.outbox.history.u1").load()).toEqual([]);
    expect(store.load()).toEqual([{ id: "r2", draft: routine }]);
  });

  it("discards both outboxes, and only this account's, as sign-out and account deletion do", () => {
    const store = routeHistoryDrafts(createLocalStorageHistoryOutboxes("u1"));
    store.put?.({ id: "t1", draft: timer });
    store.put?.({ id: "r1", draft: routine });
    routeHistoryDrafts(createLocalStorageHistoryOutboxes("u2")).put?.({ id: "r9", draft: routine });

    createLocalStorageHistoryOutboxes("u1").discard();

    const left = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    expect(left).toEqual(["sportime.outbox.routineSessions#r9.u2"]);
    expect(store.load()).toEqual([]);
  });

  it("moves a routine session found under the old key to its own, never dropping it", () => {
    createLocalStorageOutboxStore<HistoryDraft>("sportime.outbox.history.u1").put?.({
      id: "r1",
      draft: routine,
    });
    const store = routeHistoryDrafts(createLocalStorageHistoryOutboxes("u1"));
    expect(store.load()).toEqual([{ id: "r1", draft: routine }]);
    expect(createLocalStorageOutboxStore("sportime.outbox.history.u1").load()).toEqual([]);
    expect(createLocalStorageOutboxStore("sportime.outbox.routineSessions.u1").load()).toEqual([
      { id: "r1", draft: routine },
    ]);
  });

  it("leaves a routine session to the new version while an older one flushes the old outbox", async () => {
    const store = routeHistoryDrafts(createLocalStorageHistoryOutboxes("u1"));
    store.put?.({ id: "t1", draft: timer });
    store.put?.({ id: "r1", draft: routine });

    // An older version's tab: it reads only the old key and drops what it cannot parse.
    const sent: string[] = [];
    const cached = new Set<string>();
    const olderTab = withOutbox<HistoryEntry, HistoryDraft>({
      store: createLocalStorageOutboxStore<HistoryDraft>("sportime.outbox.history.u1"),
      parse: (id, draft) =>
        typeof draft === "object" && draft !== null && !("routine" in draft)
          ? ({ ...(draft as TimerSessionDraft), id } as HistoryEntry)
          : null,
      newestFirst: (a, b) => b.finishedAt - a.finishedAt,
      whenReady: () => Promise.resolve(true),
      collection: {
        subscribe: () => () => undefined,
        newId: () => "new",
        put(id) {
          sent.push(id);
          cached.add(id);
          return Promise.resolve();
        },
        has: (id) => Promise.resolve(cached.has(id)),
      },
    });
    await expect(olderTab.flushNow()).resolves.toBe(0);

    expect(sent).toEqual(["t1"]);
    expect(store.load()).toEqual([{ id: "r1", draft: routine }]);
  });
});
