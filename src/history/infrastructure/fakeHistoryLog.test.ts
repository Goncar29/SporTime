import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryEntry } from "../domain/historyEntry";
import type { RoutineSession } from "../domain/routineSession";
import { createFakeHistoryLog } from "./fakeHistoryLog";

const at = (finishedAt: number) => ({
  config: defaultConfig("stopwatch"),
  finishedAt,
  activeMs: 1,
  marks: 0,
});

describe("createFakeHistoryLog", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("counts the sessions finished from `from` up to, not including, `to` (T13, S15)", async () => {
    const log = createFakeHistoryLog("u1");
    await Promise.all([10, 20, 29, 30].map((time) => log.add(at(time))));
    await expect(log.countFinishedBetween(20, 30)).resolves.toBe(2);
    await expect(log.countFinishedBetween(31, 40)).resolves.toBe(0);
  });

  it("lists only the newest 100, as Firestore does", async () => {
    const log = createFakeHistoryLog("u1");
    for (let time = 1; time <= 101; time++) await log.add(at(time));
    let listed: HistoryEntry[] = [];
    log.subscribe(
      (items) => {
        listed = items;
      },
      () => undefined,
    );
    expect(listed).toHaveLength(100);
    expect(listed[0]?.finishedAt).toBe(101);
    expect(listed.at(-1)?.finishedAt).toBe(2);
    await expect(log.countFinishedBetween(0, 1_000)).resolves.toBe(101);
  });

  it("lists every session, beyond the newest 100, newest first (T2, S4, D5)", async () => {
    const log = createFakeHistoryLog("u1");
    for (let time = 1; time <= 150; time++) await log.add(at(time === 75 ? 150 : time));
    const listed = await log.listAll();
    expect(listed).toHaveLength(150);
    const times = listed.map(({ finishedAt }) => finishedAt);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(listed[0]?.finishedAt).toBe(150);
    expect(listed.at(-1)?.finishedAt).toBe(1);
    expect(new Set(listed.map(({ id }) => id)).size).toBe(150);
  });

  it("adds a session once under the id given, however many times (gym-mode D3)", async () => {
    const log = createFakeHistoryLog("u1");
    const onHeld = vi.fn();
    await log.add(at(10), { id: "run-1", onHeld });
    await log.add(at(10), { id: "run-1", onHeld });
    await log.add(at(20), { id: "run-2", onHeld });
    expect(onHeld).toHaveBeenCalledTimes(3);
    const ids = (await log.listAll()).map(({ id }) => id);
    expect(ids).toEqual(["run-2", "run-1"]);
  });

  it("lists nothing for a user with no sessions", async () => {
    await expect(createFakeHistoryLog("nobody").listAll()).resolves.toEqual([]);
  });

  describe("update (history-session-edit T1, S1, S2)", () => {
    const routine = {
      routine: "Día A",
      exercises: [
        { name: "Press banca", sets: [{ reps: 10, weight: 60, weightUnit: "kg" as const }] },
      ],
      finishedAt: 50,
      activeMs: 1_000,
    };

    async function stored(log: ReturnType<typeof createFakeHistoryLog>) {
      return log.listAll();
    }

    it("replaces a routine session with its edited version", async () => {
      const log = createFakeHistoryLog("u1");
      await log.add(at(10));
      await log.add(routine);
      const [session] = (await stored(log)).filter((entry) => "routine" in entry);
      const edited: RoutineSession = {
        ...(session as RoutineSession),
        exercises: [{ name: "Remo", sets: [{ reps: 12 }, {}] }],
        finishedAt: 40,
        activeMs: 2_000,
        editedAt: 60,
      };
      await log.update(edited);
      const listed = await stored(log);
      expect(listed).toHaveLength(2);
      expect(listed.find(({ id }) => id === edited.id)).toEqual(edited);
    });

    it("refuses to change a timer session, leaving it as it was (S2)", async () => {
      const log = createFakeHistoryLog("u1");
      await log.add(at(10));
      const [timer] = await stored(log);
      await expect(log.update({ ...timer!, finishedAt: 11 })).rejects.toThrow();
      await expect(stored(log)).resolves.toEqual([timer]);
    });

    it("refuses to turn a timer session into a routine session", async () => {
      const log = createFakeHistoryLog("u1");
      await log.add(at(10));
      const [timer] = await stored(log);
      await expect(log.update({ id: timer!.id, ...routine, editedAt: 60 })).rejects.toThrow();
      await expect(stored(log)).resolves.toEqual([timer]);
    });

    it("refuses an edit without a valid editedAt, leaving the session as it was (T2b)", async () => {
      const log = createFakeHistoryLog("u1");
      await log.add(routine);
      const [session] = await stored(log);
      for (const editedAt of [undefined, 1.5, "later" as unknown as number, 49, -1]) {
        await expect(log.update({ ...session!, activeMs: 2_000, editedAt })).rejects.toThrow();
      }
      await expect(stored(log)).resolves.toEqual([session]);
    });

    it("never brings back a session deleted meanwhile", async () => {
      const log = createFakeHistoryLog("u1");
      await log.add(routine);
      const [session] = await stored(log);
      await log.remove(session!.id);
      await expect(log.update({ ...session!, editedAt: 60 })).rejects.toThrow();
      await expect(stored(log)).resolves.toEqual([]);
    });
  });
});
