import type { MuscleCorrection } from "../domain/muscles/corrections";
import {
  createLocalStorageExerciseSettingOutbox,
  refusedKeysKey,
  type ExerciseSettingOutbox,
} from "./exerciseSettingOutboxStores";

/** Changes to muscle corrections waiting to be sent (muscle-map D8), each under its exercise's key. */
export const muscleCorrectionOutboxKey = (userId: string) =>
  `sportime.outbox.exerciseMuscles.${userId}`;

/** The exercises whose last change to their muscles the server refused. */
export const refusedMuscleCorrectionsKey = (userId: string) =>
  refusedKeysKey(muscleCorrectionOutboxKey(userId));

/** `endedElsewhere` tells whether the account signed out or was deleted in another tab. */
export const createLocalStorageMuscleCorrectionOutbox = (
  userId: string,
  endedElsewhere?: () => boolean,
): ExerciseSettingOutbox<MuscleCorrection> =>
  createLocalStorageExerciseSettingOutbox(
    muscleCorrectionOutboxKey(userId),
    "muscle corrections",
    endedElsewhere,
  );
