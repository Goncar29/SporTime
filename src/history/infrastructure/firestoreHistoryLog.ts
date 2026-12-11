import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDocFromCache,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  startAfter,
  where,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { withOutbox, type HeldWrites, type OutboxStore } from "../../shared/application/outbox";
import { isInLocalCache } from "../../shared/firebase/localCache";
import { HISTORY_WINDOW, type HistoryLog } from "../application/ports";
import {
  isRoutineSession,
  parseHistoryEntry,
  type HistoryDraft,
  type HistoryEntry,
} from "../domain/historyEntry";
import { toStoredRoutineSession } from "../domain/routineSession";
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
