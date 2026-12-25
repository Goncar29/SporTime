import type { HeldRemovals } from "../../shared/application/heldRemovals";
import type { OutboxStore, Pending } from "../../shared/application/outbox";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import {
  createLocalStorageEdits,
  createLocalStorageRemovals,
  onChangeElsewhere,
  type CreatedOutbox,
  type SessionEnds,
} from "../../shared/infrastructure/localStorageRemovals";
import type { HistoryDraft } from "../domain/historyEntry";

/** Timer sessions waiting to be sent, under the key every app version reads. */
export const historyOutboxKey = (userId: string) => `sportime.outbox.history.${userId}`;

/**
 * Routine sessions waiting to be sent (T12, S14): under a key of their own, since a tab still
 * running a version from before them reads the old key, cannot parse them, and would drop them.
 */
export const routineSessionOutboxKey = (userId: string) =>
  `sportime.outbox.routineSessions.${userId}`;

/** Sessions of either kind removed here and not yet handed to Firestore (durable-removals D2). */
export const historyRemovalsKey = (userId: string) => `sportime.outbox.historyRemovals.${userId}`;

/** Routine sessions edited here, until the server answers each edit (durable-edits D2). */
export const historyEditsKey = (userId: string) => `sportime.outbox.historyEdits.${userId}`;

/** The edits of those that could not be made, until the user is told (durable-edits S4). */
export const unmadeHistoryEditsKey = (userId: string) =>
  `sportime.outbox.unmadeHistoryEdits.${userId}`;

export interface HistoryOutboxes extends Pick<
  CreatedOutbox<HistoryDraft>,
  "edits" | "unmade" | "onSaveElsewhere"
> {
  /** Timer sessions, under the old key. */
  store: OutboxStore<HistoryDraft>;
  /** Routine sessions, under their own key. */
  routineStore: OutboxStore<HistoryDraft>;
  /** Removals of either kind, under a key of their own, which older versions never read. */
  removals: HeldRemovals;
  /** Discards everything, as a sign-out or the account's deletion does. */
  discard: () => void;
}

export function createLocalStorageHistoryOutboxes(
  userId: string,
  ends?: SessionEnds,
): HistoryOutboxes {
  const store = createLocalStorageOutboxStore<HistoryDraft>(historyOutboxKey(userId));
  const routineStore = createLocalStorageOutboxStore<HistoryDraft>(routineSessionOutboxKey(userId));
  const removals = createLocalStorageRemovals(historyRemovalsKey(userId), null, ends);
  const { edits, unmade, discard } = createLocalStorageEdits(
    historyEditsKey(userId),
    unmadeHistoryEditsKey(userId),
    ends,
  );
  return {
    store,
    routineStore,
    removals,
    edits,
    unmade,
    // Only routine sessions are edited.
    onSaveElsewhere: (listener) => onChangeElsewhere(routineSessionOutboxKey(userId), listener),
    discard() {
      store.save([]);
      routineStore.save([]);
      removals.save([]);
      discard();
    },
  };
}

const isRoutineDraft = ({ draft }: Pending<unknown>) =>
  typeof draft === "object" && draft !== null && "routine" in draft;

function putIn<Draft>(store: OutboxStore<Draft>, item: Pending<Draft>) {
  if (store.put) store.put(item);
  else store.save([...store.load().filter(({ id }) => id !== item.id), item]);
}

function removeFrom<Draft>(store: OutboxStore<Draft>, id: string) {
  if (store.remove) store.remove(id);
  else if (store.load().some((item) => item.id === id)) {
    store.save(store.load().filter((item) => item.id !== id));
  }
}

/**
 * One outbox over both stores, so the history lists, sends and counts every held session as
 * before: each write goes to the store of its kind. A routine session found under the old key
 * (none was ever released there) is moved to its own before anything reads it.
 */
export function routeHistoryDrafts({
  store,
  routineStore,
}: Pick<HistoryOutboxes, "store" | "routineStore">): OutboxStore<HistoryDraft> {
  const storeOf = (item: Pending<HistoryDraft>) => (isRoutineDraft(item) ? routineStore : store);
  return {
    load() {
      const timers = store.load();
      const strays = timers.filter(isRoutineDraft);
      strays.forEach((item) => {
        putIn(routineStore, item);
        removeFrom(store, item.id);
      });
      const kept = strays.length === 0 ? timers : timers.filter((item) => !isRoutineDraft(item));
      return [...kept, ...routineStore.load()];
    },
    save(items) {
      store.save(items.filter((item) => !isRoutineDraft(item)));
      routineStore.save(items.filter(isRoutineDraft));
    },
    put(item) {
      putIn(storeOf(item), item);
    },
    remove(id) {
      removeFrom(store, id);
      removeFrom(routineStore, id);
    },
  };
}
