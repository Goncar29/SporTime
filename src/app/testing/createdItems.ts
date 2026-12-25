import {
  createSignOutSignal,
  createSigningOutSignal,
} from "../../account/infrastructure/signOutSignal";
import { createAccountLock, type Locks } from "../../account/infrastructure/accountLock";
import { createOtherTabs } from "../../account/infrastructure/otherTabs";
import { createFirestoreHistoryLog } from "../../history/infrastructure/firestoreHistoryLog";
import {
  createLocalStorageHistoryOutboxes,
  historyOutboxKey,
  historyRemovalsKey,
  routineSessionOutboxKey,
} from "../../history/infrastructure/historyOutboxStores";
import { device } from "../../history/infrastructure/testing/deviceFirestore";
import { createFirestoreRoutineLibrary } from "../../routines/infrastructure/firestoreRoutineLibrary";
import {
  createLocalStorageRoutineOutbox,
  routineOutboxKey,
  routineRemovalsKey,
} from "../../routines/infrastructure/routineOutboxStores";
import type { Routine } from "../../routines/domain/routine";
import type { SubscribeToNewest } from "../../shared/application/liveList";
import type { HeldWrites } from "../../shared/application/outbox";
import type { Connectivity } from "../../shared/infrastructure/browserConnectivity";
import type { SessionEnds } from "../../shared/infrastructure/localStorageRemovals";
import { defaultConfig } from "../../workouts/domain/workout";
import { createFirestoreWorkoutLibrary } from "../../workouts/infrastructure/firestoreWorkoutLibrary";
import {
  createLocalStorageWorkoutOutbox,
  workoutOutboxKey,
  workoutRemovalsKey,
} from "../../workouts/infrastructure/workoutOutboxStores";

/**
 * Tests only: saved workouts, routines and history sessions alike, each with its real adapter on
 * localStorage, wired as main.tsx does, over deviceFirestore.ts (durable-removals D7). An item is
 * told by its name; what else it holds never changes.
 */
export interface Named {
  id: string;
  name: string;
}

export interface Wiring {
  whenReady: () => Promise<boolean>;
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
  wait: (ms: number) => Promise<void>;
  connectivity: Connectivity;
  ends: SessionEnds;
  /** Without a place for removals and edits, as every version before them. */
  older: boolean;
}

/** An edit that could not be made, as the user is told of it. */
export interface Told {
  id: string;
  name: string;
  why: string;
}

export interface OpenedItems extends HeldWrites {
  subscribe: SubscribeToNewest<Named>;
  add: (name: string) => Promise<void>;
  edit: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  discard: () => void;
  /** The edits told to the user as not made; none in a version that never told them. */
  unmade: () => Told[];
  dismiss: (id: string) => void;
  history?: ReturnType<typeof createFirestoreHistoryLog>;
  routines?: ReturnType<typeof createFirestoreRoutineLibrary>;
}

export interface CreatedFeature {
  collection: string;
  keys: { saves: string; removals: string; edits: string };
  /** The item as this device holds it, and as the server has it. */
  draft: (name: string) => object;
  stored: (name: string) => Record<string, unknown>;
  /** The same once it was edited here to have this name. */
  storedEdited: (name: string) => Record<string, unknown>;
  nameOf: (stored: Record<string, unknown>) => unknown;
  open: (wiring: Wiring) => OpenedItems;
}

/** Drops what an older version's wiring never passed. */
const placeFor = <T extends object>(outbox: T, older: boolean) =>
  older ? { ...outbox, removals: undefined, edits: undefined, unmade: undefined } : outbox;
/** What the user is told of the edits not made, whenever it is asked. */
const toldBy = ({
  unmadeEdits,
}: {
  unmadeEdits?: {
    subscribe: (listener: (edits: Told[]) => void) => () => void;
    dismiss: (id: string) => void;
  };
}) => ({
  unmade() {
    let told: Told[] = [];
    unmadeEdits?.subscribe((edits) => {
      told = edits.map(({ id, name, why }) => ({ id, name, why }));
    })();
    return told;
  },
  dismiss: (id: string) => unmadeEdits?.dismiss(id),
});
const named =
  <T extends { id: string }>(
    subscribe: SubscribeToNewest<T>,
    nameOf: (item: T) => string,
  ): SubscribeToNewest<Named> =>
  (onData, onError, newest) =>
    subscribe(
      (items, ...news) => {
        onData(
          items.map((item) => ({ id: item.id, name: nameOf(item) })),
          ...news,
        );
      },
      onError,
      newest,
    );

const workout = (name: string) => ({ name, config: defaultConfig("tabata"), createdAt: 1_000 });
const routine = (name: string) => ({
  name,
  stages: [{ exercises: [{ name: "Squat", repsMin: 5 }] }],
  createdAt: 1_000,
});
export const FINISHED_AT = 1_700_000_000_000;
const session = (name: string) => ({
  routine: name,
  exercises: [{ name: "Squat", sets: [{ reps: 5 }] }],
  finishedAt: FINISHED_AT,
  activeMs: 60_000,
});
const EDITED_AT = FINISHED_AT + 1_000;
const storedRoutine = (name: string) => ({
  ...routine(name),
  stages: [{ exercises: "Squat\t5\t\t\t\t" }],
});
const storedSession = (name: string) => ({ ...session(name), exercises: "Squat\t5" });
const timer = (activeMs: number) => ({
  config: defaultConfig("tabata"),
  finishedAt: FINISHED_AT,
  activeMs,
  marks: 0,
});

const DB = {} as never;

export const createdFeatures: Record<string, CreatedFeature> = {
  "saved workouts": {
    collection: "users/u1/workouts",
    keys: {
      saves: workoutOutboxKey("u1"),
      removals: workoutRemovalsKey("u1"),
      edits: "sportime.outbox.workoutEdits.u1",
    },
    draft: workout,
    stored: workout,
    storedEdited: workout,
    nameOf: ({ name }) => name,
    open({ ends, older, ...wiring }) {
      const outbox = createLocalStorageWorkoutOutbox("u1", ends);
      const library = createFirestoreWorkoutLibrary(DB, "u1", {
        ...placeFor(outbox, older),
        ...wiring,
      } as Parameters<typeof createFirestoreWorkoutLibrary>[2]);
      return {
        subscribe: named(library.subscribe, ({ name }) => name),
        flushNow: library.flushNow,
        add: (name) => library.save(workout(name)),
        edit: (id, name) => library.update({ id, ...workout(name) }),
        remove: (id) => library.remove(id),
        discard: outbox.discard,
        ...toldBy(library),
      };
    },
  },
  routines: {
    collection: "users/u1/routines",
    keys: {
      saves: routineOutboxKey("u1"),
      removals: routineRemovalsKey("u1"),
      edits: "sportime.outbox.routineEdits.u1",
    },
    draft: routine,
    stored: storedRoutine,
    storedEdited: storedRoutine,
    nameOf: ({ name }) => name,
    open({ ends, older, ...wiring }) {
      const outbox = createLocalStorageRoutineOutbox("u1", ends);
      const library = createFirestoreRoutineLibrary(DB, "u1", {
        ...placeFor(outbox, older),
        ...wiring,
      } as Parameters<typeof createFirestoreRoutineLibrary>[2]);
      return {
        subscribe: named(library.subscribe, ({ name }) => name),
        flushNow: library.flushNow,
        add: (name) => library.save(routine(name)),
        edit: (id, name) => library.update({ id, ...routine(name) } as Routine),
        remove: (id) => library.remove(id),
        discard: outbox.discard,
        ...toldBy(library),
        routines: library,
      };
    },
  },
  history: {
    collection: "users/u1/history",
    keys: {
      saves: routineSessionOutboxKey("u1"),
      removals: historyRemovalsKey("u1"),
      edits: "sportime.outbox.historyEdits.u1",
    },
    draft: session,
    stored: storedSession,
    storedEdited: (name) => ({ ...storedSession(name), editedAt: EDITED_AT }),
    nameOf: ({ routine: name }) => name,
    open({ ends, older, ...wiring }) {
      const outboxes = createLocalStorageHistoryOutboxes("u1", ends);
      const log = createFirestoreHistoryLog(DB, "u1", {
        ...placeFor(outboxes, older),
        ...wiring,
      } as Parameters<typeof createFirestoreHistoryLog>[2]);
      return {
        subscribe: named(log.subscribe, (entry) =>
          "routine" in entry ? entry.routine : String(entry.activeMs),
        ),
        flushNow: log.flushNow,
        add: (name) => log.add(session(name)),
        edit: (id, name) => log.update({ id, ...session(name), editedAt: EDITED_AT } as never),
        remove: (id) => log.remove(id),
        discard: outboxes.discard,
        ...toldBy(log),
        history: log,
      };
    },
  },
};

/** Timer sessions, which are never edited: named by their length. */
export const timerSessions: CreatedFeature = {
  ...createdFeatures.history!,
  keys: {
    saves: historyOutboxKey("u1"),
    removals: historyRemovalsKey("u1"),
    edits: "sportime.outbox.historyEdits.u1",
  },
  draft: (ms) => timer(Number(ms)),
  stored: (ms) => timer(Number(ms)),
  nameOf: ({ activeMs }) => String(activeMs),
};

/** Where one item's change is held. */
export const heldKey = (key: string, id: string) => `${key.replace(/\.u1$/, "")}#${id}.u1`;
export const onDevice = () =>
  Object.keys(localStorage)
    .filter((name) => name.startsWith("sportime.outbox"))
    .sort((a, b) => (a < b ? -1 : 1));

/** The device's word of the network, as the browser would give it to the pages open. */
export function createNetwork() {
  let online = true;
  let waiting: (() => void)[] = [];
  return {
    connectivity: {
      isOnline: () => online,
      whenOnline: () =>
        online
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              waiting.push(resolve);
            }),
    },
    goOffline() {
      online = false;
      device.goOffline();
    },
    goOnline() {
      online = true;
      device.goOnline();
      waiting.splice(0).forEach((resolve) => {
        resolve();
      });
    },
    /** The pages are gone, and what they waited for with them. */
    forget() {
      waiting = [];
    },
  };
}

/** The account's lock and word of the other tabs, for one tab. */
export function createTabs(locks: Locks, reload: () => void) {
  const signedOut = createSignOutSignal();
  return createOtherTabs({
    lock: createAccountLock("u1", locks),
    signedOut,
    signingOut: createSigningOutSignal(),
    reload,
    page: new EventTarget(),
  });
}
