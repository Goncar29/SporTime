import {
  createLocalStorageRemovableOutbox,
  type RemovableOutbox,
  type SessionEnds,
} from "../../shared/infrastructure/localStorageRemovals";
import type { BlockedSender } from "../domain/blockedSender";
import { blockedOutboxKey } from "./blockedOutboxKey";

/** People unblocked here whose unblock Firestore does not have yet. */
export const blockedRemovalsKey = (userId: string) => `sportime.outbox.blockedRemovals.${userId}`;

export const createLocalStorageBlockedOutbox = (
  userId: string,
  ends?: SessionEnds,
): RemovableOutbox<BlockedSender> =>
  createLocalStorageRemovableOutbox(blockedOutboxKey(userId), blockedRemovalsKey(userId), ends);
