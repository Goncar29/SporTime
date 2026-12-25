import {
  createLocalStorageCreatedOutbox,
  type CreatedOutbox,
  type SessionEnds,
} from "../../shared/infrastructure/localStorageRemovals";
import type { RoutineDraft } from "../domain/routine";

/** Routines waiting to be sent, under the key every app version reads. */
export const routineOutboxKey = (userId: string) => `sportime.outbox.routines.${userId}`;

/** Routines removed here and not yet handed to Firestore (durable-removals D2). */
export const routineRemovalsKey = (userId: string) => `sportime.outbox.routineRemovals.${userId}`;

/** Routines edited here, until Firestore's cache has each edit (durable-edits D2). */
export const routineEditsKey = (userId: string) => `sportime.outbox.routineEdits.${userId}`;

/** The edits of those that could not be made, until the user is told (durable-edits S4). */
export const unmadeRoutineEditsKey = (userId: string) =>
  `sportime.outbox.unmadeRoutineEdits.${userId}`;

export const createLocalStorageRoutineOutbox = (
  userId: string,
  ends?: SessionEnds,
): CreatedOutbox<RoutineDraft> =>
  createLocalStorageCreatedOutbox(
    {
      saves: routineOutboxKey(userId),
      removals: routineRemovalsKey(userId),
      edits: routineEditsKey(userId),
      unmade: unmadeRoutineEditsKey(userId),
    },
    ends,
  );
