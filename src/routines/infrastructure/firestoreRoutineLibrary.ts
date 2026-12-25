import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocFromCache,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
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
import type { ReceivedRoutines, RoutineLibrary } from "../application/ports";
import { parseRoutine, toStoredRoutine, type Routine, type RoutineDraft } from "../domain/routine";

interface Durability extends EditsDurability {
  store: OutboxStore<RoutineDraft>;
  /** Routines removed on this device and not yet handed to Firestore, kept across page loads. */
  removals?: HeldRemovals;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
  /** Waits before asking the server again; tests replace it. */
  wait?: (ms: number) => Promise<void>;
  /** Whether the browser says it is online; tests replace it. */
  connectivity?: Connectivity;
}

/** How long to wait before asking an unreachable server again: doubling, at most 30 s. */
const FIRST_RETRY_MS = 1_000;
const LAST_RETRY_MS = 30_000;

const runAtOnce = <T>(write: () => Promise<T>) => write();

const never = () => new Promise<never>(() => undefined);

/**
 * Why a received routine's transaction is tried again, for as long as it takes: the server could
 * not be reached or its answer was lost.
 */
const UNREACHED = new Set(["unavailable", "deadline-exceeded"]);

/**
 * Why it is tried again a few times only: another write changed the routine between the read and
 * the commit, or the server refused the commit's precondition. Each try is a read, so a conflict
 * that does not clear stops after this many such failures (T36, L99); the copy then stays in the
 * inbox to be received on the next page load.
 */
const CONFLICTS = new Set(["aborted", "failed-precondition", "already-exists"]);
const MOST_CONFLICTS = 5;

const noLongerExists = (cause?: unknown) =>
  Object.assign(new Error("The routine no longer exists"), { code: "not-found", cause });

/**
 * The server checks the rules before it checks that the document exists, and the update rule
 * reads the stored routine, so editing one deleted elsewhere comes back as permission-denied.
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
 * A removal is held on this device until Firestore has it, like a save (durable-removals S3), and
 * until then its routine is neither listed nor received again (D5). So is an edit (durable-edits
 * S3), and until then its routine is listed as edited.
 */
export function createFirestoreRoutineLibrary(
  db: Firestore,
  userId: string,
  {
    store,
    removals,
    edits,
    unmade,
    onSaveElsewhere,
    whenReady,
    guard = runAtOnce,
    wait = waitFor,
    connectivity = browserConnectivity,
  }: Durability,
): RoutineLibrary & ReceivedRoutines & HeldWrites {
  const routines = collection(db, "users", userId, "routines");
  const inbox = collection(db, "users", userId, "inbox");
  /**
   * Whether a routine may have been received from a contact: it says so in this device's cache,
   * or the cache does not know it (then it is treated as received, to be safe).
   */
  const mayBeReceived = (ref: DocumentReference) =>
    getDocFromCache(ref).then(
      (snapshot) => !snapshot.exists() || snapshot.data()?.receivedFrom !== undefined,
      () => true,
    );
  /** The last removal given to Firestore, which first reads its cache to know what goes with it. */
  let removing: Promise<unknown> = Promise.resolve();

  const items = createCreatedItems<Routine, RoutineDraft>({
    store,
    removals,
    edits,
    unmade,
    onSaveElsewhere,
    whenReady,
    guard,
    retry: { wait, connectivity },
    parse: parseRoutine,
    newestFirst: (a, b) => b.createdAt - a.createdAt,
    gone: noLongerExists,
    explainRefusal: (id, error) => explainRefusal(doc(routines, id), error),
    describe: ({ name }) => ({ name }),
    what: "routines",
    collection: {
      subscribe(onData, onError, newest) {
        // Asked for a number, it reads only that many (T38): from the server online, and from this
        // device's cache offline, where it never fails for want of a connection. A received
        // routine is dated when it was sent, so a new one is among the newest.
        const newestFirst = orderBy("createdAt", "desc");
        return onSnapshot(
          newest === undefined
            ? query(routines, newestFirst)
            : query(routines, newestFirst, limit(newest)),
          (snapshot) => {
            onData(snapshot.docs.flatMap((item) => parseRoutine(item.id, item.data()) ?? []));
          },
          onError,
        );
      },
      newId: () => doc(routines).id,
      asStored: toStoredRoutine,
      async set(id, draft) {
        await setDoc(doc(routines, id), toStoredRoutine(draft));
      },
      update(id, draft) {
        const stored = toStoredRoutine(draft);
        // It merges top-level fields, so notes or groups the edit cleared must be removed explicitly.
        return updateDoc(doc(routines, id), {
          ...stored,
          notes: stored.notes ?? deleteField(),
          groups: stored.groups ?? deleteField(),
        });
      },
      async remove(id) {
        const ref = doc(routines, id);
        const received = mayBeReceived(ref);
        removing = received;
        if (!(await received)) {
          await deleteDoc(ref);
          return;
        }
        // Its copy may still be in the inbox (a delete that failed, a page closed in between):
        // deleted with it, in one write, so receiving it again cannot bring it back (L64 A1).
        // Deleting a copy that is already gone is fine.
        const batch = writeBatch(db);
        batch.delete(ref);
        batch.delete(doc(inbox, id));
        await batch.commit();
      },
      async isCached(id) {
        await removing;
        return isInLocalCache(() => getDocFromCache(doc(routines, id)));
      },
      async stored(id) {
        const item = await getDocFromServer(doc(routines, id));
        return { data: item.data(), queued: item.metadata.hasPendingWrites };
      },
      // Its copy would be received again, unless it was never a received one.
      leavesSomething: async (id, versions) =>
        (versions.length === 0 || versions.some(({ receivedFrom }) => receivedFrom)) &&
        (await getDocFromServer(doc(inbox, id))).exists(),
    },
  });

  return {
    subscribe: items.subscribe,
    flushNow: items.flushNow,
    save: items.add,
    update: ({ id, ...draft }) => items.update(id, draft),
    async receive({ id, ...draft }) {
      const ref = doc(routines, id);
      const stored = toStoredRoutine(draft);
      // One server transaction that reads the routine and creates it only if it is absent (T29
      // W2). Unlike setDoc through the outbox, it is never held on this device to be sent later:
      // it reaches the server now or fails, so a routine received before and edited elsewhere
      // (L64 A2) can never be overwritten by a write replayed later, and offline nothing is
      // written. If another device creates it between the read and the commit, the server refuses
      // the commit and the next try finds it there. One attempt per try: each try is decided here,
      // after reading the server again, also when a commit's answer was lost.
      const createIfAbsent = () =>
        runTransaction(
          db,
          async (transaction) => {
            if ((await transaction.get(ref)).exists() || items.wasRemoved(id)) return;
            transaction.set(ref, stored);
          },
          { maxAttempts: 1 },
        );
      // While the server cannot be reached, or another write got there first, it tries again
      // later, so it never settles offline; any other failure, such as a refusal after signing
      // out, is passed on. While the browser says it is offline it does not try at all (each try
      // is a read, T36), and tries at once when it is back online. A conflict is tried again at
      // most MOST_CONFLICTS times in all, then passed on too.
      let delay = FIRST_RETRY_MS;
      let conflicts = 0;
      for (;;) {
        try {
          // Under the account's lock, like any change: a sign-out or deletion in another tab waits
          // for it, or refuses it before it runs.
          await guard(createIfAbsent);
          // Removed here, it never comes back from its copy, which goes with it (durable-removals
          // D5): not received is not settled, so nobody deletes the copy before that.
          return items.wasRemoved(id) ? await never() : undefined;
        } catch (error) {
          const code = storeFailureCode(error) ?? "";
          if (CONFLICTS.has(code)) {
            conflicts += 1;
            if (conflicts >= MOST_CONFLICTS) throw error;
          } else if (!UNREACHED.has(code)) {
            throw error;
          }
        }
        if (connectivity.isOnline()) {
          await wait(delay);
          delay = Math.min(delay * 2, LAST_RETRY_MS);
        }
        // Also when it went offline during the wait.
        if (!connectivity.isOnline()) {
          await connectivity.whenOnline();
          delay = FIRST_RETRY_MS;
        }
      }
    },
    remove: items.remove,
    ...(items.unmadeEdits && { unmadeEdits: items.unmadeEdits }),
  };
}
