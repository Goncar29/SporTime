import {
  createLocalStorageCreatedOutbox,
  type CreatedOutbox,
  type SessionEnds,
} from "../../shared/infrastructure/localStorageRemovals";
import type { SavedWorkoutDraft } from "../domain/savedWorkout";

/** Saved workouts waiting to be sent, under the key every app version reads. */
export const workoutOutboxKey = (userId: string) => `sportime.outbox.workouts.${userId}`;

/** Saved workouts removed here and not yet handed to Firestore (durable-removals D2). */
export const workoutRemovalsKey = (userId: string) => `sportime.outbox.workoutRemovals.${userId}`;

/** Saved workouts edited here, until Firestore's cache has each edit (durable-edits D2). */
export const workoutEditsKey = (userId: string) => `sportime.outbox.workoutEdits.${userId}`;

/** The edits of those that could not be made, until the user is told (durable-edits S4). */
export const unmadeWorkoutEditsKey = (userId: string) =>
  `sportime.outbox.unmadeWorkoutEdits.${userId}`;

export const createLocalStorageWorkoutOutbox = (
  userId: string,
  ends?: SessionEnds,
): CreatedOutbox<SavedWorkoutDraft> =>
  createLocalStorageCreatedOutbox(
    {
      saves: workoutOutboxKey(userId),
      removals: workoutRemovalsKey(userId),
      edits: workoutEditsKey(userId),
      unmade: unmadeWorkoutEditsKey(userId),
    },
    ends,
  );
