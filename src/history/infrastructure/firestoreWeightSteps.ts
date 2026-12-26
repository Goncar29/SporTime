import type { Firestore } from "firebase/firestore";
import type { HeldWrites } from "../../shared/application/outbox";
import type { WeightSteps } from "../application/ports";
import {
  INVALID_WEIGHT_STEP,
  editableKey,
  parseStoredWeightStep,
  storableWeightStep,
  type WeightStep,
} from "../domain/weightStep";
import {
  createFirestoreExerciseSettings,
  type Durability,
  type SettingChange,
  type SettingKind,
} from "./firestoreExerciseSettings";

/** A change to an exercise's step, as this device holds it until Firestore has it. */
export type WeightStepChange = SettingChange<WeightStep>;

const WEIGHT_STEPS: SettingKind<WeightStep> = {
  collection: "weightSteps",
  name: "weight steps",
  parse: parseStoredWeightStep,
  storable: storableWeightStep,
  toFields(step) {
    // Nothing stands for one that cannot be read: it is refused here, and told like any refusal.
    if (step === undefined) throw new Error(INVALID_WEIGHT_STEP);
    return { step: step.step, unit: step.unit };
  },
};

/**
 * The step of each exercise, at `users/{uid}/weightSteps/{muscleKey}` (next-weight D7), held and
 * sent like the muscle corrections (D8). Going back to the default removes the document.
 */
export function createFirestoreWeightSteps(
  db: Firestore,
  userId: string,
  durability: Durability<WeightStep>,
): WeightSteps & HeldWrites {
  const steps = createFirestoreExerciseSettings(db, userId, durability, WEIGHT_STEPS);
  return {
    ...steps,
    async remove(key) {
      await steps.remove(editableKey(key));
    },
  };
}
