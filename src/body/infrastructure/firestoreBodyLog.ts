import {
  collection,
  deleteDoc,
  doc,
  getDocFromCache,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import {
  createRemovableItems,
  isRemoval,
  type HandedOver,
  type HeldRemovals,
  type Removal,
} from "../../shared/application/heldRemovals";
import type { HeldWrites, OutboxStore, Pending } from "../../shared/application/outbox";
import { isInLocalCache } from "../../shared/firebase/localCache";
import {
  browserConnectivity,
  waitFor,
  type Connectivity,
} from "../../shared/infrastructure/browserConnectivity";
import type { BodyLog } from "../application/ports";
import {
  newestFirst,
  parseStoredBodyEntry,
  storableBodyEntry,
  type BodyEntry,
} from "../domain/bodyEntry";

interface Durability {
  /** Days saved on this device and not yet handed to Firestore. */
  store: OutboxStore<BodyEntry>;
  /** Days removed on this device and not yet handed to Firestore, kept across page loads. */
  removals?: HeldRemovals;
  /**
   * The marks of the days handed to Firestore, for every tab, so an old refusal of a day changed
   * since is not told. Without one, only this page's own changes count.
   */
  handed?: OutboxStore<HandedOver>;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
  /**
   * Where the refused days are kept on this device, so a reload still reports them (T5d).
   * Without one, they live as long as the page.
   */
  refused?: RefusedDaysStore;
  /** How long to wait before asking the server again about a removal that waited; tests skip it. */
  wait?: (ms: number) => Promise<void>;
  /** Whether the browser knows it is offline: then it asks again only once back online. */
  connectivity?: Connectivity;
}

/** The days held from an earlier page load that the server refused, kept across page loads. */
export interface RefusedDaysStore {
  load(): string[];
  /**
   * Applies a change to the days stored now, which other tabs or a discard may have changed since
   * this page read them (T5e), and returns what is stored; `null` when the device cannot keep them.
   * Once the account's data here is discarded it writes nothing and returns none.
   */
  update(change: (dates: string[]) => string[]): string[] | null;
}

const inMemoryOnly: RefusedDaysStore = { load: () => [], update: () => null };

const newestDayFirst = (dates: Iterable<string>) => [...new Set(dates)].sort().reverse();

/** Days read per request when listing them all; the reads billed are one per day anyway. */
const LIST_PAGE = 500;

const runAtOnce = <T>(write: () => Promise<T>) => write();

/** The outbox knows items by `id`, which for an entry is its day (D2). */
type Held = BodyEntry & { id: string };

/** A stored or held day, kept only when valid and filed under its own date. */
const parseDay = (id: string, raw: unknown): Held | null => {
  const entry = parseStoredBodyEntry(raw);
  return entry && entry.date === id ? { ...entry, id } : null;
};

/** When the server took a stored day; before any removal when it does not say. */
const savedAt = ({ updatedAt }: DocumentData): number =>
  updatedAt instanceof Timestamp ? updatedAt.toMillis() : -Infinity;

const withoutId = ({ id: _id, ...entry }: Held): BodyEntry => entry;

/**
 * Days held here are newer than what Firestore has of them: a save replaces the day (S3), so the
 * held version wins, unlike history, where a session never changes. A day removed here is not listed.
 */
function withHeld(items: Held[], held: Pending<BodyEntry | Removal>[]): BodyEntry[] {
  const days = new Map(items.map((item) => [item.id, item]));
  for (const { id, draft } of held) {
    if (isRemoval(id, draft)) {
      days.delete(id);
      continue;
    }
    const entry = parseDay(id, draft);
    if (entry) days.set(id, entry);
  }
  return [...days.values()].map(withoutId).sort(newestFirst);
}

/**
 * One document per day at `users/{uid}/bodyLog/{YYYY-MM-DD}` (D2), through the outbox like
 * history, so a day saved offline or before the account is ready is never lost (S8). A save
 * replaces the whole document, so a value cleared since the last save is gone. A removal is held
 * like a save, and the last of the two is the one sent (silent-data-loss D3). One that waited on
 * this device is made only after asking the server that the day is still the one removed (T2c).
 */
export function createFirestoreBodyLog(
  db: Firestore,
  userId: string,
  {
    store,
    removals,
    handed,
    whenReady,
    guard = runAtOnce,
    refused: refusedStore = inMemoryOnly,
    wait = waitFor,
    connectivity = browserConnectivity,
  }: Durability,
): BodyLog & HeldWrites {
  const days = collection(db, "users", userId, "bodyLog");
  /**
   * Days held from an earlier page load that the server refused (T5c): no save is waiting to hear
   * of them, so they are kept here, and on the device (T5d), until the user is told and dismisses
   * them or saves the day.
   */
  let refused = newestDayFirst(refusedStore.load());
  const refusedListeners = new Set<(dates: string[]) => void>();
  /**
   * Adds or removes one day in the list stored now, never writing this page's copy over another
   * tab's change or a discard (T5e); this page's copy is then what is stored. Only when the device
   * cannot keep them does the change apply to this page's copy alone.
   */
  const changeRefused = (id: string, isRefused: boolean) => {
    const apply = (dates: string[]) =>
      newestDayFirst(isRefused ? [...dates, id] : dates.filter((date) => date !== id));
    const next = newestDayFirst(refusedStore.update(apply) ?? apply(refused));
    if (next.length === refused.length && next.every((date, index) => date === refused[index])) {
      return;
    }
    refused = next;
    refusedListeners.forEach((listener) => {
      listener(next);
    });
  };
  const forgetRefused = (id: string) => {
    changeRefused(id, false);
  };

  /** The days as Firestore last told them, to know which one a removal removes. */
  let known = new Map<string, Held>();

  const items = createRemovableItems<Held, BodyEntry>({
    store,
    removals,
    handed,
    retry: { wait, connectivity },
    whenReady,
    parse: parseDay,
    newestFirst,
    what: "body entries",
    // Held from an earlier page load and not saved since: no save hears of the refusal, however
    // late it comes (silent-data-loss S2.3).
    onEarlierSaveRefused(id) {
      changeRefused(id, true);
    },
    collection: {
      subscribe(onData, onError) {
        return onSnapshot(
          query(days, orderBy("date", "desc")),
          (snapshot) => {
            const stored = snapshot.docs.flatMap((item) => parseDay(item.id, item.data()) ?? []);
            known = new Map(stored.map((day) => [day.id, day]));
            onData(stored);
          },
          onError,
        );
      },
      // No merge: the day is replaced whole.
      set: (id, entry) =>
        setDoc(doc(days, id), { ...parseStoredBodyEntry(entry), updatedAt: serverTimestamp() }),
      remove: (id) => deleteDoc(doc(days, id)),
      async shows(id, entry) {
        let stored: unknown;
        const there = await isInLocalCache(async () => {
          const cached = await getDocFromCache(doc(days, id));
          stored = cached.data();
          return cached;
        });
        if (entry === null || !there) return there === (entry !== null);
        // By its values: a refused save rolls the cache back to an older version of the day.
        const values = (raw: unknown) => JSON.stringify(parseStoredBodyEntry(raw));
        return values(stored) === values(entry);
      },
      // Another device may have saved the day since. Its values tell; the same ones again do not.
      // Without values to compare, the day saved after the removal is another one, by this
      // device's clock: running late, it may keep a day removed; running early, lose one saved
      // since (T2d).
      async outdated(id, { was, at }) {
        const stored = await getDocFromServer(doc(days, id));
        if (!stored.exists()) return true;
        if (was === undefined) return at !== undefined && savedAt(stored.data()) > at;
        const values = (raw: unknown) => JSON.stringify(parseStoredBodyEntry(raw));
        const removed: unknown[] = Array.isArray(was) ? was : [];
        return !removed.some((version) => values(version) === values(stored.data()));
      },
    },
  });

  /**
   * The versions of the day a removal made now removes: the one Firestore told of, and the one held
   * here, which may have got to the server on an earlier visit. Undefined when Firestore told of
   * none, as during its start-up: nobody knows then what the server has.
   */
  const versionsOf = (id: string): unknown => {
    const draft = items.held().find((item) => item.id === id)?.draft;
    if (isRemoval(id, draft)) return draft.was;
    const stored = known.get(id);
    if (!stored) return undefined;
    const heldHere = parseDay(id, draft);
    return [stored, ...(heldHere ? [heldHere] : [])].map(withoutId);
  };

  return {
    subscribe: (onData, onError) =>
      items.subscribe((all, news) => {
        onData(withHeld(all, items.held()), news);
      }, onError),
    flushNow: items.flushNow,
    async save(given) {
      // Before anything is held or written: a broken entry is refused, never queued.
      const entry = storableBodyEntry(given);
      const id = entry.date;
      const { answer } = await guard(() => {
        // Saved again, a refused day is no longer one to tell the user about.
        forgetRefused(id);
        return items.save(id, entry);
      });
      await answer;
    },
    async remove(date) {
      const { answer } = await guard(() => items.remove(date, versionsOf(date)));
      await answer;
    },
    async listAll() {
      // Read before and after the server: a day handed to Firestore meanwhile is still listed.
      const heldBefore = items.held();
      const read: Held[] = [];
      let last: QueryDocumentSnapshot | undefined;
      for (;;) {
        // Only from the server, so it fails offline instead of exporting a partial cache.
        const page = await getDocsFromServer(
          query(
            days,
            orderBy("date", "desc"),
            ...(last ? [startAfter(last)] : []),
            limit(LIST_PAGE),
          ),
        );
        // Invalid documents are skipped, as the live list does.
        read.push(...page.docs.flatMap((item) => parseDay(item.id, item.data()) ?? []));
        if (page.docs.length < LIST_PAGE) break;
        last = page.docs.at(-1);
      }
      return withHeld(read, [...heldBefore, ...items.held()]);
    },
    subscribeRefused(onRefused) {
      refusedListeners.add(onRefused);
      onRefused(refused);
      return () => {
        refusedListeners.delete(onRefused);
      };
    },
    dismissRefused: forgetRefused,
  };
}
