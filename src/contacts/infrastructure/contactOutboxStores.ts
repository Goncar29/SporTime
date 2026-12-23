import {
  createLocalStorageRemovableOutbox,
  type RemovableOutbox,
  type SessionEnds,
} from "../../shared/infrastructure/localStorageRemovals";
import type { Contact } from "../domain/contact";

/** Contacts waiting to be sent, each under its uid. */
export const contactOutboxKey = (userId: string) => `sportime.outbox.contacts.${userId}`;

/** Contacts removed here and not yet handed to Firestore. */
export const contactRemovalsKey = (userId: string) => `sportime.outbox.contactRemovals.${userId}`;

export const createLocalStorageContactOutbox = (
  userId: string,
  ends?: SessionEnds,
): RemovableOutbox<Contact> =>
  createLocalStorageRemovableOutbox(contactOutboxKey(userId), contactRemovalsKey(userId), ends);
