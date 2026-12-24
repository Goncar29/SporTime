import {
  createLocalStorageCreatedOutbox,
  type RemovableOutbox,
  type SessionEnds,
} from "../../shared/infrastructure/localStorageRemovals";
import type { SavedWorkoutDraft } from "../domain/savedWorkout";

/** Saved workouts waiting to be sent, under the key every app version reads. */
export const workoutOutboxKey = (userId: string) => `sportime.outbox.workouts.${userId}`;

/** Saved workouts removed here and not yet handed to Firestore (durable-removals D2). */
export const workoutRemovalsKey = (userId: string) => `sportime.outbox.workoutRemovals.${userId}`;

export const createLocalStorageWorkoutOutbox = (
  userId: string,
  ends?: SessionEnds,
): RemovableOutbox<SavedWorkoutDraft> =>
  createLocalStorageCreatedOutbox(workoutOutboxKey(userId), workoutRemovalsKey(userId), ends);
