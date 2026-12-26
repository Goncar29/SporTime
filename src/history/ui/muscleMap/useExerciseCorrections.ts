import { useMemo } from "react";
import type { MuscleCorrections } from "../../application/ports";
import type { MuscleCorrection } from "../../domain/muscles/corrections";
import type { ExerciseMuscles } from "../../domain/muscles/muscleGroups";
import { muscleKey } from "../../domain/muscles/normalize";
import {
  useExerciseSettings,
  type LiveSettings,
  type SettingOperations,
  type SettingsState,
  type UnsavedSetting,
  type UseSettingsOptions,
} from "../useExerciseSettings";

/** A change to an exercise's muscles that was not saved, by the exercise's key. */
export type UnsavedCorrection = UnsavedSetting;

/** How far the corrections are known (muscle-map D12 a). */
export type CorrectionsState = SettingsState;

/**
 * The corrections as the screens use them: read, changed without waiting, and what failed. The
 * guesses apply to the exercises not in `list` (D9).
 */
export interface ExerciseCorrections extends LiveSettings<MuscleCorrection> {
  /** Sets an exercise's muscles, by its name. Never waited for: a refusal shows in `unsaved`. */
  save: (name: string, muscles: ExerciseMuscles) => void;
  /** Goes back to the app's guess for an exercise, by its name. Never waited for either. */
  restoreDetected: (name: string) => void;
}

const OPERATIONS: SettingOperations = {
  load: "Loading the muscle corrections",
  save: "Saving an exercise's muscles",
  remove: "Removing an exercise's muscles",
};

/**
 * The one subscription to the user's corrections (muscle-map D9), for the App to share between
 * screens; undefined without a store. How it reads and fails is `useExerciseSettings`'s.
 */
export function useExerciseCorrections(
  store: MuscleCorrections | undefined,
  options: UseSettingsOptions,
): ExerciseCorrections | undefined {
  const settings = useExerciseSettings(store, options, OPERATIONS);
  return useMemo(() => {
    if (settings === undefined) return undefined;
    const { save, remove, ...live } = settings;
    return {
      ...live,
      save(name, { primary, secondary }) {
        save({ key: muscleKey(name), primary, secondary });
      },
      restoreDetected(name) {
        remove(muscleKey(name));
      },
    };
  }, [settings]);
}
