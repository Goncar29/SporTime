import type { WeightSteps } from "../application/ports";
import { editableKey, storableWeightStep } from "../domain/weightStep";
import { createFakeExerciseSettings, fakeReadKey } from "./fakeExerciseSettings";

const storageKey = (userId: string) => `sportime.fakeWeightSteps.${userId}`;

/** Where a test says how the steps are read (muscle-map D12). */
export const fakeWeightStepsReadKey = (userId: string) => fakeReadKey(storageKey(userId));

/** Tests only, as `createFakeExerciseSettings` says. Never part of a production build. */
export function createFakeWeightSteps(userId: string): WeightSteps {
  const steps = createFakeExerciseSettings(storageKey(userId), "weight steps", storableWeightStep);
  return {
    ...steps,
    async remove(key) {
      await steps.remove(editableKey(key));
    },
  };
}
