import {
  createLocalStorageCreatedOutbox,
  type RemovableOutbox,
  type SessionEnds,
} from "../../shared/infrastructure/localStorageRemovals";
import type { RoutineDraft } from "../domain/routine";

/** Routines waiting to be sent, under the key every app version reads. */
export const routineOutboxKey = (userId: string) => `sportime.outbox.routines.${userId}`;

/** Routines removed here and not yet handed to Firestore (durable-removals D2). */
export const routineRemovalsKey = (userId: string) => `sportime.outbox.routineRemovals.${userId}`;

export const createLocalStorageRoutineOutbox = (
  userId: string,
  ends?: SessionEnds,
): RemovableOutbox<RoutineDraft> =>
  createLocalStorageCreatedOutbox(routineOutboxKey(userId), routineRemovalsKey(userId), ends);
