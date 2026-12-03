import type { TrainingInProgressStore } from "../application/ports";
import { parseTraining } from "../domain/training";

/** Where an account's training in progress is kept on this device. */
export const trainingInProgressKey = (userId: string) => `sportime.training.${userId}`;

/**
 * The training in progress (T11, S13), kept in this browser only: another device does not offer
 * it. Erased with the rest of the account's data on this device when signing out or deleting the
 * account.
 */
export function createLocalStorageTrainingInProgress(userId: string): TrainingInProgressStore {
  const key = trainingInProgressKey(userId);
  return {
    load() {
      const raw = localStorage.getItem(key);
      if (raw === null) return null;
      let training = null;
      try {
        training = parseTraining(JSON.parse(raw));
      } catch {
        // Not JSON: dropped below, like anything else it cannot read.
      }
      // Never offered half right, nor again.
      if (training === null) localStorage.removeItem(key);
      return training;
    },
    save(training) {
      try {
        localStorage.setItem(key, JSON.stringify(training));
      } catch (error) {
        // Storage full or blocked: the training goes on, only a reload cannot offer it back.
        console.warn("Could not keep the training in progress:", error);
      }
    },
    erase() {
      localStorage.removeItem(key);
    },
  };
}
