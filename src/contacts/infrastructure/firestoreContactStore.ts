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
import { createRemovableItems, type Removal } from "../../shared/application/heldRemovals";
import type { HeldWrites, OutboxStore } from "../../shared/application/outbox";
import { storeFailureKind } from "../../shared/domain/storeFailure";
import { isInLocalCache } from "../../shared/firebase/localCache";
import { findContact, oneAtATime } from "../application/findContact";
import type { ContactStore } from "../application/ports";
import {
  ContactRefused,
  byName,
  parseContact,
  toStoredContact,
  type Contact,
} from "../domain/contact";

interface Durability {
  store: OutboxStore<Contact>;
  /** Contacts removed on this device and not yet handed to Firestore, kept across page loads. */
  removals?: OutboxStore<Removal>;
  whenReady: () => Promise<boolean>;
  /**
   * Runs a change until it is stored on this device, holding off a sign-out in another tab, or
   * refuses it. Without one, changes run at once.
   */
  guard?: <T>(write: () => Promise<T>) => Promise<T>;
}

const runAtOnce = <T>(write: () => Promise<T>) => write();

/** The outbox knows items by `id`, which for a contact is its uid. */
type Held = Contact & { id: string };

const held = (id: string, raw: unknown): Held | null => {
  const contact = parseContact(id, raw);
  return contact && { ...contact, id };
};

const withoutId = (items: Held[]): Contact[] => items.map(({ id: _id, ...contact }) => contact);

/**
 * Contacts are kept like routines, through the outbox, under the contact's uid. Adding one needs
 * the server, which alone can say who chose to be found by an email; the write itself then works
 * like any other. The rules refuse a contact whose directory entry is gone by the time the write
 * arrives; Firestore then drops it, as the outbox already handed it over. A removal is held like an
 * add, and the last of the two is the one sent (silent-data-loss D3, D4).
 */
export function createFirestoreContactStore(
  db: Firestore,
  userId: string,
  { store, removals, whenReady, guard = runAtOnce }: Durability,
): ContactStore & HeldWrites {
  const contacts = collection(db, "users", userId, "contacts");
  const serial = oneAtATime();

  const items = createRemovableItems<Held, Contact>({
    store,
    removals,
    whenReady,
    parse: held,
    newestFirst: byName,
    what: "contacts",
    collection: {
      subscribe(onData, onError) {
        return onSnapshot(
          contacts,
          (snapshot) => {
            onData(snapshot.docs.flatMap((item) => held(item.id, item.data()) ?? []));
          },
          onError,
        );
      },
      set: (id, contact) => setDoc(doc(contacts, id), toStoredContact(contact)),
      remove: (id) => deleteDoc(doc(contacts, id)),
      async shows(id, contact) {
        const there = await isInLocalCache(() => getDocFromCache(doc(contacts, id)));
        return there === (contact !== null);
      },
    },
  });

  const subscribe: ContactStore["subscribe"] = (onData, onError) =>
    items.subscribe((all, news) => {
      onData(withoutId(all), news);
    }, onError);

  /** The list as shown, held writes included, read once. */
  const current = () =>
    new Promise<Contact[]>((resolve, reject) => {
      let done = false;
      let stop: (() => void) | undefined;
      const finish = () => {
        done = true;
        stop?.();
      };
      stop = subscribe(
        (items, news) => {
          // Known without a read, it may miss the very contact looked for.
          if (done || news === "unread") return;
          finish();
          resolve(items);
        },
        (error) => {
          if (done) return;
          finish();
          reject(error);
        },
      );
      // Answered before subscribe returned.
      if (done) stop();
    });

  const entryOf = async (email: string): Promise<unknown> => {
    try {
      const stored = await getDocFromServer(doc(db, "directory", email));
      return stored.exists() ? stored.data() : null;
    } catch (error) {
      if (storeFailureKind(error) === "offline")
        throw new ContactRefused("offline", { cause: error });
      throw error;
    }
  };

  return {
    subscribe,
    flushNow: items.flushNow,
    add: (email) =>
      serial(async () => {
        const contact = await findContact(email, { entryOf, current, ownUid: userId });
        return guard(async () => {
          const { answer } = await items.save(contact.uid, contact);
          return { contact, saved: answer };
        });
      }),
    find: (email) => findContact(email, { entryOf, current, ownUid: userId }),
    async remove(uid) {
      const { answer } = await guard(() => items.remove(uid));
      await answer;
    },
  };
}
