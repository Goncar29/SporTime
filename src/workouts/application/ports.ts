import type { SubscribeToNewest } from "../../shared/application/liveList";
import type { UnmadeEdits } from "../../shared/application/unmadeEdits";
import type { SavedWorkout, SavedWorkoutDraft } from "../domain/savedWorkout";

/** One user's saved workouts, newest first. Writes apply locally right away and sync when online. */
export interface WorkoutLibrary {
  /** Given `newest`, only that many of the newest stored, plus those not stored yet (T38). */
  subscribe: SubscribeToNewest<SavedWorkout>;
  /** Settles when the server answers, which never happens offline, so callers must not wait for it. */
  save(draft: SavedWorkoutDraft): Promise<void>;
  /**
   * Replaces a saved workout's name and settings; its id and createdAt, and so its place in the
   * list, stay. It shows right away, and is held on this device until sent, like a save. Settles
   * when the server answers, so callers must not wait for it. Refused as `not-found` when it was
   * deleted, or is being removed on this device, and as `changed-elsewhere` when it was changed
   * elsewhere before an edit that waited could be sent: that change stays.
   */
  update(workout: SavedWorkout): Promise<void>;
  /** The edits not made that no caller of `update` heard of; without it, none is ever told. */
  unmadeEdits?: UnmadeEdits;
  /**
   * The workout leaves the list right away, and is held on this device until sent, like a save. One
   * changed elsewhere before that stays. Settles when the server answers, which never happens
   * offline, so callers must not wait for it.
   */
  remove(id: string): Promise<void>;
}
