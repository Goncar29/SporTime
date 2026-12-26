import type { Firestore } from "firebase/firestore";
import type { HeldWrites } from "../../shared/application/outbox";
import type { MuscleCorrections } from "../application/ports";
import {
  parseStoredMuscleCorrection,
  storableMuscleCorrection,
  type MuscleCorrection,
} from "../domain/muscles/corrections";
import {
  createFirestoreExerciseSettings,
  type Durability,
  type RefusedKeysStore,
  type SettingChange,
  type SettingKind,
} from "./firestoreExerciseSettings";

/** A change to an exercise's correction, as this device holds it until Firestore has it. */
export type CorrectionChange = SettingChange<MuscleCorrection>;

/** The keys whose last change the server refused, kept across page loads. */
export type RefusedCorrectionsStore = RefusedKeysStore;

const MUSCLE_CORRECTIONS: SettingKind<MuscleCorrection> = {
  collection: "exerciseMuscles",
  name: "muscle corrections",
  parse: parseStoredMuscleCorrection,
  storable: storableMuscleCorrection,
  toFields: (correction) => ({
    primary: correction?.primary ?? [],
    secondary: correction?.secondary ?? [],
  }),
};

/** The muscles set for each exercise, at `users/{uid}/exerciseMuscles/{muscleKey}` (muscle-map D8). */
export const createFirestoreMuscleCorrections = (
  db: Firestore,
  userId: string,
  durability: Durability<MuscleCorrection>,
): MuscleCorrections & HeldWrites =>
  createFirestoreExerciseSettings(db, userId, durability, MUSCLE_CORRECTIONS);
