import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFakeLockManager } from "../../account/infrastructure/fakeLockManager";
import { defaultConfig } from "../../workouts/domain/workout";
import type { KeptTimer } from "../domain/keptTimer";
import {
  createLocalStorageTimerInProgress,
  timerInProgressKey,
} from "./localStorageTimerInProgress";

const kept: KeptTimer = {
  id: "run-1",
  page: "page-1",
  config: defaultConfig("tabata"),
  session: { status: "running", positionMs: 0, anchorAt: 1_000, skippedMs: 0, marks: [] },
};
const KEY = "sportime.timer.u1";
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("the timer kept on this device (gym-mode D1)", () => {
  it("is kept per account, and another account never sees it", () => {
    const store = createLocalStorageTimerInProgress("u1");
    expect(store.load()).toBeNull();
    store.save(kept);
    expect(createLocalStorageTimerInProgress("u1").load()).toEqual(kept);
    expect(createLocalStorageTimerInProgress("u2").load()).toBeNull();
    expect(timerInProgressKey("u1")).toBe(KEY);
    expect(Object.keys(localStorage)).toEqual([KEY]);
  });

  it("erases its key, leaving everything else; given an id, only that timer", () => {
    localStorage.setItem("sportime.language", "es");
    const store = createLocalStorageTimerInProgress("u1");
    createLocalStorageTimerInProgress("u2").save(kept);
    store.save(kept);
    store.erase("run-0");
    expect(store.load()).toEqual(kept);
    store.erase("run-1");
    expect(localStorage.getItem(KEY)).toBeNull();
    store.save(kept);
    store.erase();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(createLocalStorageTimerInProgress("u2").load()).toEqual(kept);
    expect(localStorage.getItem("sportime.language")).toBe("es");
  });

  it("drops what it cannot read, without an error", () => {
    const errors = vi.spyOn(console, "error");
    const store = createLocalStorageTimerInProgress("u1");
    for (const raw of ["not json", "{}", "null", "[]", JSON.stringify({ ...kept, session: 1 })]) {
      localStorage.setItem(KEY, raw);
      expect(store.load()).toBeNull();
      expect(localStorage.getItem(KEY)).toBeNull();
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it("never throws when the storage is full, and drops what it had, which is no longer so", () => {
    const store = createLocalStorageTimerInProgress("u1");
    store.save(kept);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    store.save({ ...kept, session: { ...kept.session, status: "paused", anchorAt: null } });
    expect(warn).toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("never throws when the storage is blocked", () => {
    const blocked = () => {
      throw new DOMException("Blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const store = createLocalStorageTimerInProgress("u1");
    expect(store.load()).toBeNull();
    store.save(kept);
    store.erase();
    store.erase("run-1");
    expect(warn).toHaveBeenCalled();
  });

  it("keeps nothing once the account's session ended in another tab", () => {
    let ended = false;
    const store = createLocalStorageTimerInProgress("u1", { ended: () => ended });
    store.save(kept);
    store.erase();
    ended = true;
    store.save(kept);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("hears of a change made in another tab, and only to this timer", () => {
    const store = createLocalStorageTimerInProgress("u1");
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    window.dispatchEvent(new StorageEvent("storage", { key: "sportime.timer.u2" }));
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
