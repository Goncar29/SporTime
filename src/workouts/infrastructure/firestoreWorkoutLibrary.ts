import {
  collection,
  deleteDoc,
  doc,
  getDocFromCache,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import { createCreatedItems, type EditsDurability } from "../../shared/application/createdItems";
import type { HeldRemovals } from "../../shared/application/heldRemovals";
import type { HeldWrites, OutboxStore } from "../../shared/application/outbox";
import { storeFailureCode } from "../../shared/domain/storeFailure";
import { isInLocalCache } from "../../shared/firebase/localCache";
import {
  browserConnectivity,
  waitFor,
  type Connectivity,
} from "../../shared/infrastructure/browserConnectivity";
import type { WorkoutLibrary } from "../application/ports";
import {
  parseSavedWorkout,
  type SavedWorkout,
  type SavedWorkoutDraft,
} from "../domain/savedWorkout";
import { toStoredConfig } from "../domain/workout";

interface Durability extends EditsDurability {
  store: OutboxStore<SavedWorkoutDraft>;
  /** Workouts removed on this device and not yet handed to Firestore, kept across page loads. */
  removals?: HeldRemovals;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
  /** How long to wait before asking the server again about a change that waited; tests skip it. */
  wait?: (ms: number) => Promise<void>;
  /** Whether the browser knows it is offline: then it asks again only once back online. */
  connectivity?: Connectivity;
}

const noLongerExists = (cause?: unknown) =>
  Object.assign(new Error("The saved workout no longer exists"), { code: "not-found", cause });

/**
 * The server checks the rules before it checks that the document exists, and the update rule
 * reads the stored workout, so editing one deleted elsewhere comes back as permission-denied.
 * Asking the server tells the two apart; when it cannot be asked, the refusal stands.
 */
async function explainRefusal(ref: DocumentReference, error: unknown): Promise<unknown> {
  if (storeFailureCode(error) !== "permission-denied") return error;
  try {
    if ((await getDocFromServer(ref)).exists()) return error;
  } catch {
    return error;
  }
  return noLongerExists(error);
}

/**
 * A removal and an edit are held on this device until Firestore has them, like a save
 * (durable-removals S3, durable-edits S3).
 */
export function createFirestoreWorkoutLibrary(
  db: Firestore,
  userId: string,
  {
    store,
    removals,
    edits,
    unmade,
    onSaveElsewhere,
    whenReady,
    guard,
    wait = waitFor,
    connectivity = browserConnectivity,
  }: Durability,
): WorkoutLibrary & HeldWrites {
  const workouts = collection(db, "users", userId, "workouts");
  const asStored = (draft: SavedWorkoutDraft) => ({
    name: draft.name,
    config: toStoredConfig(draft.config),
    createdAt: draft.createdAt,
  });

  const items = createCreatedItems<SavedWorkout, SavedWorkoutDraft>({
    store,
    removals,
    edits,
    unmade,
    onSaveElsewhere,
    whenReady,
    guard,
    retry: { wait, connectivity },
    parse: parseSavedWorkout,
    newestFirst: (a, b) => b.createdAt - a.createdAt,
    gone: noLongerExists,
    explainRefusal: (id, error) => explainRefusal(doc(workouts, id), error),
    describe: ({ name }) => ({ name }),
    what: "saved workouts",
    collection: {
      subscribe(onData, onError, newest) {
        // Asked for a number, it reads only that many (T38): from the server online, and from this
        // device's cache offline, where it never fails for want of a connection.
        const newestFirst = orderBy("createdAt", "desc");
        return onSnapshot(
          newest === undefined
            ? query(workouts, newestFirst)
            : query(workouts, newestFirst, limit(newest)),
          (snapshot) => {
            onData(snapshot.docs.flatMap((item) => parseSavedWorkout(item.id, item.data()) ?? []));
          },
          onError,
        );
      },
      newId: () => doc(workouts).id,
      asStored,
      async set(id, draft) {
        await setDoc(doc(workouts, id), { ...draft, config: toStoredConfig(draft.config) });
      },
      update: (id, draft) => updateDoc(doc(workouts, id), asStored(draft)),
      remove: (id) => deleteDoc(doc(workouts, id)),
      isCached: (id) => isInLocalCache(() => getDocFromCache(doc(workouts, id))),
      async stored(id) {
        const item = await getDocFromServer(doc(workouts, id));
        return { data: item.data(), queued: item.metadata.hasPendingWrites };
      },
    },
  });

  return {
    subscribe: items.subscribe,
    flushNow: items.flushNow,
    save: items.add,
    update: ({ id, ...draft }) => items.update(id, draft),
    remove: items.remove,
    ...(items.unmadeEdits && { unmadeEdits: items.unmadeEdits }),
  };
}
