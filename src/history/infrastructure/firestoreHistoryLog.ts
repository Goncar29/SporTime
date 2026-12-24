import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDocFromCache,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type DocumentReference,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { createCreatedItems } from "../../shared/application/createdItems";
import { isRemoval, type HeldRemovals } from "../../shared/application/heldRemovals";
import type { HeldWrites, OutboxStore } from "../../shared/application/outbox";
import { storeFailureCode } from "../../shared/domain/storeFailure";
import { isInLocalCache } from "../../shared/firebase/localCache";
import {
  browserConnectivity,
  waitFor,
  type Connectivity,
} from "../../shared/infrastructure/browserConnectivity";
import { HISTORY_WINDOW, type HistoryLog } from "../application/ports";
import {
  isRoutineSession,
  parseHistoryEntry,
  type HistoryDraft,
  type HistoryEntry,
} from "../domain/historyEntry";
import { isEditedAt, toStoredRoutineSession } from "../domain/routineSession";
import { toStoredConfig } from "../../workouts/domain/workout";
import { routeHistoryDrafts } from "./historyOutboxStores";

interface Durability {
  /** Timer sessions held on this device, under the key older app versions also read. */
  store: OutboxStore<HistoryDraft>;
  /**
   * Routine sessions held on this device (T12, S14), apart: an older version's tab reading `store`
   * would drop them, since it cannot parse them. Without one (scripts and tests with an in-memory
   * store, which no other tab reads), both kinds share `store`.
   */
  routineStore?: OutboxStore<HistoryDraft>;
  /** Sessions removed on this device and not yet handed to Firestore, kept across page loads. */
  removals?: HeldRemovals;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
  /** How long to wait before asking the server again about a removal that waited; tests skip it. */
  wait?: (ms: number) => Promise<void>;
  /** Whether the browser knows it is offline: then it asks again only once back online. */
  connectivity?: Connectivity;
}

/** Sessions read per request when listing them all; the reads billed are one per session anyway. */
const LIST_PAGE = 500;

const newestFirst = (a: HistoryEntry, b: HistoryEntry) => b.finishedAt - a.finishedAt;

const noLongerExists = (cause?: unknown) =>
  Object.assign(new Error("The session no longer exists"), { code: "not-found", cause });

const asStored = (draft: HistoryDraft) =>
  isRoutineSession(draft)
    ? { ...toStoredRoutineSession(draft) }
    : { ...draft, config: toStoredConfig(draft.config) };

/**
 * The server checks the rules before it checks that the document exists, and the update rule
 * reads the stored session, so editing one deleted elsewhere comes back as permission-denied.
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
 * A removal is held on this device until Firestore has it, like a session (durable-removals S3),
 * and until then its session is neither listed, counted nor exported.
 */
export function createFirestoreHistoryLog(
  db: Firestore,
  userId: string,
  {
    store,
    routineStore,
    removals,
    whenReady,
    guard,
    wait = waitFor,
    connectivity = browserConnectivity,
  }: Durability,
): HistoryLog & HeldWrites {
  const history = collection(db, "users", userId, "history");

  const items = createCreatedItems<HistoryEntry, HistoryDraft>({
    // One outbox over both stores: it lists, sends and counts every held session, whatever its kind.
    store: routineStore ? routeHistoryDrafts({ store, routineStore }) : store,
    removals,
    whenReady,
    guard,
    retry: { wait, connectivity },
    parse: parseHistoryEntry,
    newestFirst,
    // A training must not take the sessions held here for the whole history (T2b).
    saysBeforeAnswer: true,
    gone: noLongerExists,
    explainRefusal: (id, error) => explainRefusal(doc(history, id), error),
    what: "finished sessions",
    collection: {
      subscribe(onData, onError, newest = HISTORY_WINDOW) {
        return onSnapshot(
          query(history, orderBy("finishedAt", "desc"), limit(newest)),
          (snapshot) => {
            onData(snapshot.docs.flatMap((item) => parseHistoryEntry(item.id, item.data()) ?? []));
          },
          onError,
        );
      },
      newId: () => doc(history).id,
      asStored,
      async set(id, draft) {
        await setDoc(doc(history, id), asStored(draft));
      },
      // Every field of the stored session, so it replaces the whole session (D3).
      update: (id, draft) => updateDoc(doc(history, id), asStored(draft)),
      remove: (id) => deleteDoc(doc(history, id)),
      isCached: (id) => isInLocalCache(() => getDocFromCache(doc(history, id))),
      stored: async (id) => (await getDocFromServer(doc(history, id))).data(),
    },
  });

  return {
    subscribe: (onData, onError) => items.subscribe(onData, onError, HISTORY_WINDOW),
    flushNow: items.flushNow,
    add: items.add,
    remove: items.remove,
    async update(entry) {
      // Timer sessions never change (history-session-edit S2); the rules refuse it too.
      if (!isRoutineSession(entry)) {
        throw new Error(`Only routine sessions can be edited: ${entry.id}`);
      }
      // An edit says when it was made (S7, D3). Without it, updateDoc would keep the stored mark;
      // refused before the outbox is revised, so nothing changes.
      if (!isEditedAt(entry.editedAt, entry.finishedAt)) {
        throw new Error(`An edited session needs a valid editedAt: ${entry.id}`);
      }
      const { id, ...draft } = entry;
      await items.update(id, draft);
    },
    async countFinishedBetween(from, to) {
      // A range on one field, so no composite index; one read per 1,000 counted.
      const snapshot = await getCountFromServer(
        query(history, where("finishedAt", ">=", from), where("finishedAt", "<", to)),
      );
      const { count } = snapshot.data();
      // Sessions being removed here that the server still has are not counted, at one read each.
      const removed = items
        .removing()
        .filter(({ versions }) =>
          versions.some(({ finishedAt }) => finishedAt >= from && finishedAt < to),
        );
      if (count === 0 || removed.length === 0) return count;
      const counted = await Promise.all(removed.map(({ isStored }) => isStored()));
      return Math.max(0, count - counted.filter(Boolean).length);
    },
    async listAll() {
      // Read before and after the server: a session handed to Firestore meanwhile is still listed.
      const heldBefore = items.held();
      const read: HistoryEntry[] = [];
      let last: QueryDocumentSnapshot | undefined;
      for (;;) {
        // Only from the server, so it fails offline instead of exporting a partial cache.
        const page = await getDocsFromServer(
          query(
            history,
            orderBy("finishedAt", "desc"),
            ...(last ? [startAfter(last)] : []),
            limit(LIST_PAGE),
          ),
        );
        // Invalid documents are skipped, as the live list does.
        read.push(...page.docs.flatMap((item) => parseHistoryEntry(item.id, item.data()) ?? []));
        if (page.docs.length < LIST_PAGE) break;
        last = page.docs.at(-1);
      }
      // Like the live list: what the server has wins over the same session still held here.
      const held = [...heldBefore, ...items.held()];
      const removedIds = new Set(
        held.flatMap(({ id, draft }) => (isRemoval(id, draft) ? [id] : [])),
      );
      const kept = read.filter(({ id }) => !removedIds.has(id));
      const ids = new Set([...removedIds, ...kept.map(({ id }) => id)]);
      const pending = held.flatMap(({ id, draft }) => {
        const entry = ids.has(id) ? null : parseHistoryEntry(id, draft);
        if (!entry) return [];
        ids.add(id);
        return [entry];
      });
      return [...pending, ...kept].sort(newestFirst);
    },
  };
}
