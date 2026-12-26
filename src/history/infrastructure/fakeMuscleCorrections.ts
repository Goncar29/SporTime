import type { MuscleCorrections } from "../application/ports";
import { storableMuscleCorrection } from "../domain/muscles/corrections";
import { createFakeExerciseSettings, fakeReadKey } from "./fakeExerciseSettings";

const storageKey = (userId: string) => `sportime.fakeExerciseMuscles.${userId}`;

/** Where a test says how the corrections are read (muscle-map D12). */
export const fakeCorrectionsReadKey = (userId: string) => fakeReadKey(storageKey(userId));

/** Tests only, as `createFakeExerciseSettings` says. Never part of a production build. */
export const createFakeMuscleCorrections = (userId: string): MuscleCorrections =>
  createFakeExerciseSettings(storageKey(userId), "corrections", storableMuscleCorrection);
