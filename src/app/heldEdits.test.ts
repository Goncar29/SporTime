import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { signOut } from "../account/application/signOut";
import { createAccountLock, type Locks } from "../account/infrastructure/accountLock";
import { createFakeLockManager } from "../account/infrastructure/fakeLockManager";
import { createLocalAccountData } from "../account/infrastructure/localAccountData";
import { createOtherTabs, type OtherTabs } from "../account/infrastructure/otherTabs";
import {
  createSignOutSignal,
  createSigningOutSignal,
} from "../account/infrastructure/signOutSignal";
import { createFirestoreHistoryLog } from "../history/infrastructure/firestoreHistoryLog";
import {
  createLocalStorageHistoryOutboxes,
  routineSessionOutboxKey,
} from "../history/infrastructure/historyOutboxStores";
import { device } from "../history/infrastructure/testing/deviceFirestore";
import { createFirestoreRoutineLibrary } from "../routines/infrastructure/firestoreRoutineLibrary";
import type { RoutineDraft } from "../routines/domain/routine";
import type { HeldWrites } from "../shared/application/outbox";
import { createLocalStorageOutboxStore } from "../shared/infrastructure/localStorageOutboxStore";
import type { SavedWorkoutDraft } from "../workouts/domain/savedWorkout";
import { defaultConfig } from "../workouts/domain/workout";
import { createFirestoreWorkoutLibrary } from "../workouts/infrastructure/firestoreWorkoutLibrary";

/**
 * An edit of a workout, routine or session still held from an earlier visit is followed until the
 * server answers it (silent-data-loss T2b): the real adapters on localStorage with the account's
 * other tabs, wired as main.tsx does, over a Firestore in memory.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("../history/infrastructure/testing/deviceFirestore")).firestoreModule,
);

const settle = async () => {
  for (let round = 0; round < 12; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

interface Wiring {
  whenReady: () => Promise<boolean>;
  guard: OtherTabs["guard"];
}
interface Opened extends HeldWrites {
  /** Saves a new item under this name. */
  add: (name: string) => Promise<void>;
  /** Edits the item held, or one saved on this page, to have this name. */
  edit: (name: string, id?: string) => Promise<void>;
  discard: () => void;
}
interface Feature {
  path: string;
  key: string;
  /** The item as this device holds it, with this name. */
  draft: (name: string) => object;
  /** The item as the server has it, with this name. */
  stored: (name: string) => Record<string, unknown>;
  open: (wiring: Wiring) => Opened;
}

const workout = (name: string) => ({ name, config: defaultConfig("tabata"), createdAt: 1_000 });
const routine = (name: string) => ({
  name,
  stages: [{ exercises: [{ name: "Squat", repsMin: 5 }] }],
  createdAt: 1_000,
});
const session = (name: string) => ({
  routine: name,
  exercises: [{ name: "Squat", sets: [{ reps: 5 }] }],
  finishedAt: 1_700_000_000_000,
  activeMs: 60_000,
});
const features: Record<string, Feature> = {
  workouts: {
    path: "users/u1/workouts/held",
    key: "sportime.outbox.workouts.u1",
    draft: workout,
    stored: workout,
    open(wiring) {
      const store = createLocalStorageOutboxStore<SavedWorkoutDraft>(this.key);
      const library = createFirestoreWorkoutLibrary({} as never, "u1", { store, ...wiring });
      return {
        flushNow: library.flushNow,
        add: (name) => library.save(workout(name)),
        edit: (name, id = "held") => library.update({ id, ...workout(name) }),
        discard: () => {
          store.save([]);
        },
      };
    },
  },
  routines: {
    path: "users/u1/routines/held",
    key: "sportime.outbox.routines.u1",
    draft: routine,
    stored: (name) => ({ ...routine(name), stages: [{ exercises: "Squat\t5" }] }),
    open(wiring) {
      const store = createLocalStorageOutboxStore<RoutineDraft>(this.key);
      const library = createFirestoreRoutineLibrary({} as never, "u1", { store, ...wiring });
      return {
        flushNow: library.flushNow,
        add: (name) => library.save(routine(name)),
        edit: (name, id = "held") => library.update({ id, ...routine(name) }),
        discard: () => {
          store.save([]);
        },
      };
    },
  },
  history: {
    path: "users/u1/history/held",
    key: routineSessionOutboxKey("u1"),
    draft: session,
    stored: (name) => ({ ...session(name), exercises: "Squat\t5" }),
    open(wiring) {
      const outboxes = createLocalStorageHistoryOutboxes("u1");
      const log = createFirestoreHistoryLog({} as never, "u1", { ...outboxes, ...wiring });
      return {
        flushNow: log.flushNow,
        add: (name) => log.add(session(name)),
        edit: (name, id = "held") =>
          log.update({ id, ...session(name), editedAt: 1_700_000_100_000 }),
        discard: outboxes.discard,
      };
    },
  },
};

const heldHere = () =>
  Object.entries(localStorage)
    .filter(([name]) => name.startsWith("sportime.outbox"))
    .map(([name, value]) => ({ name, ...(JSON.parse(value as string) as { id: string }) }));
/** An account not ready until `open`, as before Auth ends its start-up, with Firestore started. */
function gate() {
  let open: () => void = () => undefined;
  const ready = new Promise<boolean>((resolve) => {
    open = () => {
      resolve(true);
    };
  });
  return { whenReady: () => ready, open };
}
/** How a change ended, once it did. */
function outcomeOf(change: Promise<void>) {
  let outcome: unknown = "waiting";
  change.then(
    () => (outcome = "done"),
    (error: unknown) => (outcome = error),
  );
  return () => outcome;
}

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(Object.entries(features))("an edit of what is held here, in %s", (_name, feature) => {
  const { path, key, draft, stored } = feature;
  /** The name the server has it by. */
  const storedName = () => {
    const data = device.stored(path);
    return data && (data.name ?? data.routine);
  };
  /** A tab of this browser, with its lock and its word of the others, as main.tsx makes it. */
  const openTab = (locks: Locks, whenReady = device.whenStarted) => {
    const reload = vi.fn();
    const otherTabs = createOtherTabs({
      lock: createAccountLock("u1", locks),
      signedOut: createSignOutSignal(),
      signingOut: createSigningOutSignal(),
      reload,
      page: new EventTarget(),
    });
    const tab = feature.open({ whenReady, guard: otherTabs.guard });
    return {
      ...tab,
      reload,
      otherTabs,
      edit: (name: string, id?: string) => otherTabs.confirming(tab.edit(name, id)),
      add: (name: string) => otherTabs.confirming(tab.add(name)),
    };
  };
  /** Another tab signs the account out, dropping what was not sent, as "Sign out anyway" does. */
  const signOutAnyway = async (locks: Locks) => {
    const signedOut = createSignOutSignal();
    const quiet = { subscribe: () => () => undefined };
    const tab = feature.open({
      whenReady: () => Promise.resolve(false),
      guard: (write) => write(),
    });
    const announce = () => {
      signedOut.announce();
      const name = "sportime.signedOut";
      window.dispatchEvent(
        new StorageEvent("storage", { key: name, newValue: localStorage.getItem(name) }),
      );
    };
    const result = signOut(
      {
        auth: {
          signOut: () => {
            announce();
            return Promise.resolve();
          },
        },
        local: createLocalAccountData({
          outboxes: [tab],
          discardPendingWrites: tab.discard,
          serverHasWrites: () => new Promise(() => undefined),
          clearCache: () => Promise.resolve(),
          forget: () => undefined,
        }),
        otherTabs: createOtherTabs({
          lock: createAccountLock("u1", locks),
          signedOut: { ...signedOut, ...quiet },
          signingOut: { ...createSigningOutSignal(), ...quiet },
          reload: () => undefined,
          page: new EventTarget(),
        }),
      },
      { force: true },
    );
    await expect(result).resolves.toBe("signedOut");
    await settle();
  };
  /** What an earlier visit left. */
  const leaveHeld = (name = "before") => {
    createLocalStorageOutboxStore(key).put?.({ id: "held", draft: draft(name) });
  };

  it("is not confirmed until the server has it", async () => {
    leaveHeld();
    device.goOffline();
    const { whenReady, open } = gate();
    const tab = openTab(createFakeLockManager(), whenReady);
    const edited = outcomeOf(tab.edit("after"));
    await settle();
    expect(edited()).toBe("waiting");
    expect(heldHere()).toHaveLength(1);
    open();
    await settle();
    // Firestore has it now, and nobody else.
    expect(heldHere()).toEqual([]);
    expect(edited()).toBe("waiting");
    device.goOnline();
    await settle();
    expect(edited()).toBe("done");
    expect(storedName()).toBe("after");
    expect(device.taken()).toEqual([path]);
  });

  it.each(["still held here", "in Firestore's queue"])(
    "is said to be lost when another tab signs out anyway with it %s",
    async (where) => {
      leaveHeld();
      device.goOffline();
      const { whenReady, open } = gate();
      const locks = createFakeLockManager();
      const tab = openTab(locks, whenReady);
      const edited = outcomeOf(tab.edit("after"));
      if (where !== "still held here") open();
      await settle();
      expect(tab.otherTabs.get()).toBe("idle");
      await signOutAnyway(locks);
      expect(tab.otherTabs.get()).toBe("lostChange");
      // Dropped, it is never said to be saved, nor sent.
      open();
      await settle();
      expect(edited()).toBe("waiting");
      expect(heldHere()).toEqual([]);
      expect(device.taken()).toEqual([]);
    },
  );

  it("is not said to be lost once the server has it", async () => {
    leaveHeld();
    const locks = createFakeLockManager();
    const tab = openTab(locks);
    const edited = outcomeOf(tab.edit("after"));
    await settle();
    expect(edited()).toBe("done");
    await signOutAnyway(locks);
    expect(tab.otherTabs.get()).toBe("idle");
    expect(tab.reload).toHaveBeenCalledOnce();
  });

  it("tells every edit of it of the refusal, as such and not as an item deleted elsewhere", async () => {
    leaveHeld();
    device.refuse(() => true);
    const { whenReady, open } = gate();
    const tab = openTab(createFakeLockManager(), whenReady);
    const first = outcomeOf(tab.edit("after"));
    const second = outcomeOf(tab.edit("later"));
    await settle();
    open();
    await settle();
    expect(first()).toMatchObject({ code: "permission-denied" });
    expect(second()).toMatchObject({ code: "permission-denied" });
    expect(heldHere()).toEqual([]);
    expect(device.stored(path)).toBeUndefined();
    // Whoever edited it is told, so it is not one that nobody waits for.
    expect(console.error).not.toHaveBeenCalled();
  });

  it("reaches the server though another tab handed over the version before it", async () => {
    leaveHeld();
    const { whenReady, open } = gate();
    const tab = openTab(createFakeLockManager(), whenReady);
    const edited = outcomeOf(tab.edit("after"));
    await settle();
    // That tab's write is in the cache the tabs share, and this one still holds the edit.
    device.serverSets(path, stored("before"));
    await settle();
    open();
    await settle();
    expect(storedName()).toBe("after");
    expect(edited()).toBe("done");
    expect(heldHere()).toEqual([]);
  });

  it("of one saved on this page settles at once, as the save hears the answer", async () => {
    device.refuse(() => true);
    const { whenReady, open } = gate();
    const tab = openTab(createFakeLockManager(), whenReady);
    const saved = outcomeOf(tab.add("before"));
    await settle();
    const edited = outcomeOf(tab.edit("after", heldHere()[0]?.id));
    await settle();
    expect([saved(), edited()]).toEqual(["waiting", "done"]);
    open();
    await settle();
    // Said once, by the save.
    expect(saved()).toMatchObject({ code: "permission-denied" });
  });
});
