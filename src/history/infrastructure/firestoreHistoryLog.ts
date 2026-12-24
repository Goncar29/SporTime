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
import { withOutbox, type HeldWrites, type OutboxStore } from "../../shared/application/outbox";
import { storeFailureCode } from "../../shared/domain/storeFailure";
import { isInLocalCache } from "../../shared/firebase/localCache";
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
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
}

/** Sessions read per request when listing them all; the reads billed are one per session anyway. */
const LIST_PAGE = 500;

const newestFirst = (a: HistoryEntry, b: HistoryEntry) => b.finishedAt - a.finishedAt;

const runAtOnce = <T>(write: () => Promise<T>) => write();

/** The server's answer, kept apart so the guard does not wait for it. */
function answerLater(answer: Promise<void>): { answer: Promise<void> } {
  // Read after the guard ends; until then a refusal must not count as unhandled.
  answer.catch(() => undefined);
  return { answer };
}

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
  return Object.assign(new Error("The session no longer exists"), {
    code: "not-found",
    cause: error,
  });
}

export function createFirestoreHistoryLog(
  db: Firestore,
  userId: string,
  { store, routineStore, whenReady, guard = runAtOnce }: Durability,
): HistoryLog & HeldWrites {
  const history = collection(db, "users", userId, "history");

  // One outbox over both stores: it lists, sends and counts every held session, whatever its kind.
  const held = routineStore ? routeHistoryDrafts({ store, routineStore }) : store;
  const outbox = withOutbox<HistoryEntry, HistoryDraft>({
    store: held,
    whenReady,
    parse: parseHistoryEntry,
    newestFirst,
    // A training must not take the sessions held here for the whole history (T2b).
    saysBeforeAnswer: true,
    collection: {
      subscribe(onData, onError) {
        return onSnapshot(
          query(history, orderBy("finishedAt", "desc"), limit(HISTORY_WINDOW)),
          (snapshot) => {
            onData(snapshot.docs.flatMap((item) => parseHistoryEntry(item.id, item.data()) ?? []));
          },
          onError,
        );
      },
      newId: () => doc(history).id,
      async put(id, draft) {
        await setDoc(
          doc(history, id),
          isRoutineSession(draft)
            ? toStoredRoutineSession(draft)
            : { ...draft, config: toStoredConfig(draft.config) },
        );
      },
      has: (id) => isInLocalCache(() => getDocFromCache(doc(history, id))),
    },
  });

  return {
    subscribe: outbox.subscribe,
    flushNow: outbox.flushNow,
    async add(draft) {
      const { answer } = await guard(async () => {
        const added = answerLater(outbox.add(draft));
        // Handed to Firestore's cache now, where a sign-out in another tab waits for the server.
        await outbox.flushNow();
        return added;
      });
      await answer;
    },
    async remove(id) {
      const ref = doc(history, id);
      const { answer } = await guard(async () => {
        outbox.cancel(id);
        // Also covers a write that was already on its way when it was cancelled.
        const removed = answerLater(deleteDoc(ref));
        // Firestore answers in order, so once this read answers, the removal is in the cache.
        await getDocFromCache(ref).catch(() => undefined);
        return removed;
      });
      await answer;
    },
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
      const ref = doc(history, id);
      const updateStored = async () => {
        // Every field of the stored session, so it replaces the whole session (D3). An update,
        // unlike setDoc, fails for a session deleted elsewhere instead of bringing it back.
        const updated = answerLater(updateDoc(ref, { ...toStoredRoutineSession(draft) }));
        // Firestore answers in order, so once this read answers, the edit is in the cache.
        await getDocFromCache(ref).catch(() => undefined);
        return updated;
      };
      let sent = await guard(async () => {
        // Revised first, so a session still waiting in the outbox sends this version and never
        // the old one (S9).
        const heldHere = outbox.revise(id, draft);
        // Asked before any wait. Null when it was saved on this page: that save hears the answer.
        const following = heldHere ? outbox.follow(id) : null;
        // Once the outbox has handed it to Firestore, or it was never here, Firestore updates it.
        if (heldHere && !(await isInLocalCache(() => getDocFromCache(ref)))) return { following };
        return updateStored();
      });
      if ("following" in sent) {
        // The outbox sends this version, and a refusal is of a save: nothing was deleted elsewhere.
        if (!sent.following || (await sent.following)) return;
        // Another tab handed Firestore the version before this one, so Firestore updates it.
        sent = await guard(updateStored);
      }
      try {
        await sent.answer;
      } catch (error) {
        throw await explainRefusal(ref, error);
      }
    },
    async countFinishedBetween(from, to) {
      // A range on one field, so no composite index; one read per 1,000 counted.
      const snapshot = await getCountFromServer(
        query(history, where("finishedAt", ">=", from), where("finishedAt", "<", to)),
      );
      return snapshot.data().count;
    },
    async listAll() {
      // Read before and after the server: a session handed to Firestore meanwhile is still listed.
      const heldBefore = held.load();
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
      const ids = new Set(read.map(({ id }) => id));
      const pending = [...heldBefore, ...held.load()].flatMap(({ id, draft }) => {
        const entry = ids.has(id) ? null : parseHistoryEntry(id, draft);
        if (!entry) return [];
        ids.add(id);
        return [entry];
      });
      return [...pending, ...read].sort(newestFirst);
    },
  };
}
