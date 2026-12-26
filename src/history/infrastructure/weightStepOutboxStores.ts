import type { WeightStep } from "../domain/weightStep";
import {
  createLocalStorageExerciseSettingOutbox,
  refusedKeysKey,
  type ExerciseSettingOutbox,
} from "./exerciseSettingOutboxStores";

/** Changes to weight steps waiting to be sent (next-weight D8), each under its exercise's key. */
export const weightStepOutboxKey = (userId: string) => `sportime.outbox.weightSteps.${userId}`;

/** The exercises whose last change to their step the server refused. */
export const refusedWeightStepsKey = (userId: string) =>
  refusedKeysKey(weightStepOutboxKey(userId));

/** `endedElsewhere` tells whether the account signed out or was deleted in another tab. */
export const createLocalStorageWeightStepOutbox = (
  userId: string,
  endedElsewhere?: () => boolean,
): ExerciseSettingOutbox<WeightStep> =>
  createLocalStorageExerciseSettingOutbox(
    weightStepOutboxKey(userId),
    "weight steps",
    endedElsewhere,
  );
