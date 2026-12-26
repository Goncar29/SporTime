import { useMemo } from "react";
import type { WeightSteps } from "../application/ports";
import { muscleKey } from "../domain/muscles/normalize";
import type { StepAmount, WeightStep } from "../domain/weightStep";
import {
  useExerciseSettings,
  type LiveSettings,
  type SettingOperations,
  type UseSettingsOptions,
} from "./useExerciseSettings";

/**
 * The weight steps as the screens use them (next-weight D4, D8): read, changed without waiting,
 * and what failed. `weightStepFor` says which one an exercise uses, from `list`; until `state` is
 * "cached" or "confirmed", its own may still be missing there.
 */
export interface ExerciseWeightSteps extends LiveSettings<WeightStep> {
  /**
   * Sets an exercise's step, by its name. Never waited for: a refusal shows in `unsaved`. A name
   * with an empty key cannot be edited (D7), so do not offer it.
   */
  save: (name: string, amount: StepAmount) => void;
  /** Goes back to the default step for an exercise, by its name. Never waited for either. */
  restoreDefault: (name: string) => void;
}

const OPERATIONS: SettingOperations = {
  load: "Loading the weight steps",
  save: "Saving an exercise's weight step",
  remove: "Removing an exercise's weight step",
};

/**
 * The one subscription to the user's weight steps, for the App to share between screens; undefined
 * without a store. How it reads and fails is `useExerciseSettings`'s.
 */
export function useWeightSteps(
  store: WeightSteps | undefined,
  options: UseSettingsOptions,
): ExerciseWeightSteps | undefined {
  const settings = useExerciseSettings(store, options, OPERATIONS);
  return useMemo(() => {
    if (settings === undefined) return undefined;
    const { save, remove, ...live } = settings;
    return {
      ...live,
      save(name, { step, unit }) {
        save({ key: muscleKey(name), step, unit });
      },
      restoreDefault(name) {
        remove(muscleKey(name));
      },
    };
  }, [settings]);
}
