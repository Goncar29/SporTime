import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFakeLockManager } from "../../account/infrastructure/fakeLockManager";
import { defaultConfig } from "../../workouts/domain/workout";
import type { KeptTimer } from "../domain/keptTimer";
import { createLocalStorageTimerInProgress } from "./localStorageTimerInProgress";

const kept: KeptTimer = {
  id: "run-1",
  page: "page-1",
  startedAt: 1_000,
  config: defaultConfig("tabata"),
  session: { status: "running", positionMs: 0, anchorAt: 1_000, skippedMs: 0, marks: [] },
};
const keyOf = (id: string) => `sportime.timer#${id}.u1`;
const KEY = keyOf("run-1");
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("the timers kept on this device (gym-mode D1, D11)", () => {
  const other: KeptTimer = { ...kept, id: "run-0", startedAt: 2_000 };

  it("are kept apart, one key each, and read the oldest first", () => {
    const store = createLocalStorageTimerInProgress("u1");
    expect(store.loadAll()).toEqual([]);
    store.save(other);
    store.save(kept);
    expect(createLocalStorageTimerInProgress("u1").loadAll()).toEqual([kept, other]);
    expect(Object.keys(localStorage).sort()).toEqual([keyOf("run-0"), KEY]);
    // Changing one leaves the other as it was.
    const paused: KeptTimer = {
      ...kept,
      session: { ...kept.session, status: "paused", anchorAt: null },
    };
    store.save(paused);
    expect(store.loadAll()).toEqual([paused, other]);
    store.erase("run-1");
    expect(store.loadAll()).toEqual([other]);
  });

  it("another account never sees nor erases them, though its id ends or starts the same", () => {
    const ids = ["u1", "u", "1", "u1.u1", "x.u1", "u1.x", "u1#x", "x#u1"];
    for (const id of ids)
      createLocalStorageTimerInProgress(id).save({ ...kept, page: `p${ids.indexOf(id)}` });
    localStorage.setItem("sportime.language", "es");
    for (const id of ids) {
      expect(createLocalStorageTimerInProgress(id).loadAll()).toEqual([
        { ...kept, page: `p${ids.indexOf(id)}` },
      ]);
    }
    createLocalStorageTimerInProgress("u1").save(other);
    createLocalStorageTimerInProgress("u1").eraseAll();
    expect(createLocalStorageTimerInProgress("u1").loadAll()).toEqual([]);
    for (const id of ids.slice(1)) {
      expect(createLocalStorageTimerInProgress(id).loadAll()).toHaveLength(1);
    }
    expect(localStorage.getItem("sportime.language")).toBe("es");
  });

  it("drops the ones it cannot read with a warning that tells nothing of them (D12)", () => {
    const errors = vi.spyOn(console, "error");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const store = createLocalStorageTimerInProgress("u1");
    store.save(other);
    for (const raw of [
      "secret words",
      "{}",
      "null",
      "[]",
      JSON.stringify({ ...kept, session: "secret" }),
      // Of another key, so erasing it by its id would leave it.
      JSON.stringify({ ...kept, id: "secret" }),
    ]) {
      warn.mockClear();
      localStorage.setItem(KEY, raw);
      expect(store.loadAll()).toEqual([other]);
      expect(localStorage.getItem(KEY)).toBeNull();
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls.flat().map(String).join(" ")).not.toContain("secret");
    }
    // Nothing of its own left out, even under a key it never writes.
    localStorage.setItem("sportime.timer#a b.u1", "{}");
    store.eraseAll();
    expect(Object.keys(localStorage)).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("when the storage is full drops only its own old copy, which is no longer so", () => {
    const store = createLocalStorageTimerInProgress("u1");
    store.save(kept);
    store.save(other);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    store.save({ ...kept, session: { ...kept.session, status: "paused", anchorAt: null } });
    store.save({ ...kept, id: "run-2" });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(store.loadAll()).toEqual([other]);
  });

  it("never throws when the storage is blocked", () => {
    const blocked = () => {
      throw new DOMException("Blocked", "SecurityError");
    };
    const store = createLocalStorageTimerInProgress("u1");
    store.save(kept);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "key").mockImplementation(blocked);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(store.loadAll()).toEqual([]);
    store.save(kept);
    store.erase("run-1");
    store.eraseAll();
    expect(warn).toHaveBeenCalled();
  });

  it("keeps nothing once the account's session ended in another tab", () => {
    let ended = false;
    const store = createLocalStorageTimerInProgress("u1", { ended: () => ended });
    store.save(kept);
    store.eraseAll();
    ended = true;
    store.save(kept);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("hears of a change made in another tab, and only to this account's", () => {
    const store = createLocalStorageTimerInProgress("u1");
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    for (const key of [
      "sportime.timer#run-1.u2",
      "sportime.timer#run-1.x.u1",
      "sportime.rest.u1",
    ]) {
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }
    expect(listener).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    // A null key is the whole storage cleared.
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("a timer running in another tab (gym-mode D6)", () => {
  it("is not free until that tab lets go of it, and another timer is", async () => {
    const locks = createFakeLockManager();
    const one = createLocalStorageTimerInProgress("u1", { locks });
    const two = createLocalStorageTimerInProgress("u1", { locks });
    const letGo = one.hold("run-1");
    const free = vi.fn();
    const otherFree = vi.fn();
    two.whenFree("run-1", free);
    two.whenFree("run-2", otherFree);
    await settled();
    expect(free).not.toHaveBeenCalled();
    expect(otherFree).toHaveBeenCalledOnce();
    letGo();
    await settled();
    expect(free).toHaveBeenCalledOnce();
  });

  it("tells nobody who stopped waiting", async () => {
    const locks = createFakeLockManager();
    const one = createLocalStorageTimerInProgress("u1", { locks });
    const letGo = one.hold("run-1");
    const free = vi.fn();
    one.whenFree("run-1", free)();
    letGo();
    await settled();
    expect(free).not.toHaveBeenCalled();
  });

  it("is free at once where the browser has no locks, or refuses one", async () => {
    const free = vi.fn();
    const store = createLocalStorageTimerInProgress("u1");
    store.hold("run-1")();
    store.whenFree("run-1", free);
    expect(free).toHaveBeenCalledOnce();

    const refused = vi.fn();
    const locks = { request: () => Promise.reject(new DOMException("No", "SecurityError")) };
    const refusing = createLocalStorageTimerInProgress("u1", { locks });
    refusing.hold("run-1");
    refusing.whenFree("run-1", refused);
    await settled();
    expect(refused).toHaveBeenCalledOnce();
  });
});
