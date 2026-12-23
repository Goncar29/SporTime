import {
  collection,
  deleteDoc,
  doc,
  getDocFromCache,
  getDocFromServer,
  onSnapshot,
  setDoc,
  type Firestore,
} from "firebase/firestore";
import {
  createRemovableItems,
  isRemoval,
  type Removal,
} from "../../shared/application/heldRemovals";
import type { HeldWrites, OutboxStore } from "../../shared/application/outbox";
import { isInLocalCache } from "../../shared/firebase/localCache";
import {
  browserConnectivity,
  waitFor,
  type Connectivity,
} from "../../shared/infrastructure/browserConnectivity";
import type { BlockedSenders } from "../application/ports";
import {
  byShownName,
  parseBlockedSender,
  toStoredBlockedSender,
  type BlockedSender,
} from "../domain/blockedSender";

interface Durability {
  store: OutboxStore<BlockedSender>;
  /** Unblocks made on this device and not yet handed to Firestore, kept across page loads. */
  removals?: OutboxStore<Removal>;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
  /** How long to wait before asking the server again about an unblock that waited; tests skip it. */
  wait?: (ms: number) => Promise<void>;
  /** Whether the browser knows it is offline: then it asks again only once back online. */
  connectivity?: Connectivity;
}

const runAtOnce = <T>(write: () => Promise<T>) => write();

/** The outbox knows items by `id`, which for a blocked sender is their uid. */
type Held = BlockedSender & { id: string };

const held = (id: string, raw: unknown): Held | null => {
  const sender = parseBlockedSender(id, raw);
  return sender && { ...sender, id };
};

const withoutId = (items: Held[]): BlockedSender[] => items.map(({ id: _id, ...sender }) => sender);

/**
 * The senders the user blocked (T27), at `users/{userId}/blocked/{sender uid}`, kept like contacts
 * through the outbox: a block is held on this device until Firestore's cache has it, so a page
 * closed during Auth's start-up or a lost connection never loses it, and it counts here at once.
 * An unblock is held too (silent-data-loss D3), but in doubt the person stays blocked (D4): the
 * last change made here wins, and an unblock that waited on this device is made only after asking
 * the server that the block it undoes is still the one stored.
 */
export function createFirestoreBlockedSenders(
  db: Firestore,
  userId: string,
  {
    store,
    removals,
    whenReady,
    guard = runAtOnce,
    wait = waitFor,
    connectivity = browserConnectivity,
  }: Durability,
): BlockedSenders & HeldWrites {
  const blocked = collection(db, "users", userId, "blocked");
  /** The blocks as Firestore last told them, to know which one an unblock undoes. */
  let known = new Map<string, BlockedSender>();

  const items = createRemovableItems<Held, BlockedSender>({
    store,
    removals,
    retry: { wait, connectivity },
    whenReady,
    parse: held,
    newestFirst: byShownName,
    what: "blocked senders",
    collection: {
      subscribe(onData, onError) {
        return onSnapshot(
          blocked,
          (snapshot) => {
            const stored = snapshot.docs.flatMap((item) => held(item.id, item.data()) ?? []);
            known = new Map(stored.map((sender) => [sender.id, sender]));
            onData(stored);
          },
          onError,
        );
      },
      set: (id, sender) => setDoc(doc(blocked, id), toStoredBlockedSender(sender)),
      remove: (id) => deleteDoc(doc(blocked, id)),
      async shows(id, sender) {
        const there = await isInLocalCache(() => getDocFromCache(doc(blocked, id)));
        return there === (sender !== null);
      },
      // A block says nothing of when it was made, so a newer one is told only by its name or email,
      // or by none being there any more. Offline nobody can tell: the unblock waits here.
      async outdated(id, { was }) {
        const stored = await getDocFromServer(doc(blocked, id));
        if (!stored.exists()) return true;
        if (was === undefined) return false;
        const asStored = (raw: unknown) => JSON.stringify(parseBlockedSender(id, raw));
        return asStored(stored.data()) !== asStored(was);
      },
    },
  });
  const isUnblockHeld = () => items.held().some(({ id, draft }) => isRemoval(id, draft));

  /** The block an unblock made now undoes, as far as this device knows it. */
  const blockOf = (uid: string): unknown => {
    const draft = items.held().find(({ id }) => id === uid)?.draft;
    if (isRemoval(uid, draft)) return draft.was;
    const sender = known.get(uid) ?? parseBlockedSender(uid, draft);
    return sender ? toStoredBlockedSender(sender) : undefined;
  };

  return {
    subscribe: (onData, onError) =>
      items.subscribe((all, news) => {
        onData(withoutId(all), news);
      }, onError),
    /**
     * The outbox reports held blocks and cached lists before Firestore answers, which may miss a
     * block made on another device. This waits for a list the server answered, like the inbox
     * reader, and adds this device's list (held blocks and its cache) on top, so a block made here
     * counts at once. An unblock made here counts once Firestore has it: while it is held on this
     * device the server's list still names them, and they stay blocked.
     */
    subscribeAnswered(onData, onError) {
      let answered: BlockedSender[] | null = null;
      let onDevice: BlockedSender[] = [];
      const report = () => {
        if (answered === null) return;
        const byUid = new Map([...answered, ...onDevice].map((sender) => [sender.uid, sender]));
        onData([...byUid.values()].sort(byShownName));
      };
      const stopServer = onSnapshot(
        blocked,
        // So an answer first read from the cache is reported again once the server confirms it.
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.fromCache) return;
          answered = withoutId(snapshot.docs.flatMap((item) => held(item.id, item.data()) ?? []));
          report();
          // The server can be asked now, which an unblock held here may be waiting for: it need
          // not wait for its next try.
          if (isUnblockHeld()) {
            items.flushNow().catch((error: unknown) => {
              console.error("Sending held unblocks failed", error);
            });
          }
        },
        onError,
      );
      const stopDevice = items.subscribe((all) => {
        onDevice = withoutId(all);
        report();
      }, onError);
      return () => {
        stopDevice();
        stopServer();
      };
    },
    flushNow: items.flushNow,
    async block(sender) {
      const { answer } = await guard(() => items.save(sender.uid, sender));
      await answer;
    },
    async unblock(uid) {
      const { answer } = await guard(() => items.remove(uid, blockOf(uid)));
      await answer;
    },
  };
}
