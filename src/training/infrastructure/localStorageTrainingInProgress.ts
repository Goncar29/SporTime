import type { TrainingInProgressStore } from "../application/ports";
import { parseRest, parseTraining, type KeptRest } from "../domain/training";

/** Where an account's training in progress is kept on this device. */
export const trainingInProgressKey = (userId: string) => `sportime.training.${userId}`;

/**
 * Where the rest of that training is kept while it goes on (gym-mode D5): apart, so the training is
 * stored as versions that know of no rest read it.
 */
export const restInProgressKey = (userId: string) => `sportime.rest.${userId}`;

/**
 * The training in progress (T11, S13), kept in this browser only: another device does not offer
 * it. Erased with the rest of the account's data on this device when signing out or deleting the
 * account.
 */
export function createLocalStorageTrainingInProgress(
  userId: string,
  /** `ended`: whether the account's session ended in another tab, so nothing is kept any more. */
  { ended = () => false }: { ended?: () => boolean } = {},
): TrainingInProgressStore {
  const key = trainingInProgressKey(userId);
  const restKey = restInProgressKey(userId);
  const eraseRest = () => {
    try {
      localStorage.removeItem(restKey);
    } catch (error) {
      console.warn("Could not erase the rest in progress:", error);
    }
  };
  return {
    load() {
      const raw = localStorage.getItem(key);
      let training = null;
      if (raw !== null) {
        try {
          training = parseTraining(JSON.parse(raw));
        } catch {
          // Not JSON: dropped below, like anything else it cannot read.
        }
        // Never offered half right, nor again.
        if (training === null) localStorage.removeItem(key);
      }
      // A rest without its training is nothing (gym-mode D5).
      if (training === null) eraseRest();
      return training;
    },
    save(training) {
      if (ended()) return;
      try {
        localStorage.setItem(key, JSON.stringify(training));
      } catch (error) {
        // Storage full or blocked: the training goes on, only a reload cannot offer it back.
        console.warn("Could not keep the training in progress:", error);
      }
    },
    erase() {
      localStorage.removeItem(key);
      eraseRest();
    },
    loadRest(training) {
      let rest: KeptRest | null = null;
      try {
        rest = parseRest(JSON.parse(localStorage.getItem(restKey) ?? "null"));
      } catch {
        // Not JSON, or blocked: dropped below.
      }
      if (
        rest !== null &&
        rest.routineId === training.routineId &&
        rest.trainingStartedAt === training.startedAt
      ) {
        return rest;
      }
      eraseRest();
      return null;
    },
    saveRest(rest) {
      if (ended()) return;
      try {
        localStorage.setItem(restKey, JSON.stringify(rest));
      } catch (error) {
        console.warn("Could not keep the rest in progress:", error);
        // The one before it is over.
        eraseRest();
      }
    },
    eraseRest,
  };
}
