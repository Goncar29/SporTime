import type { OutboxStore } from "../../shared/application/outbox";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import type { MuscleCorrection } from "../domain/muscles/corrections";
import { muscleKey } from "../domain/muscles/normalize";
import type { RefusedCorrectionsStore } from "./firestoreMuscleCorrections";

/** Muscle corrections waiting to be sent (muscle-map D8), each under its exercise's key. */
export const muscleCorrectionOutboxKey = (userId: string) =>
  `sportime.outbox.exerciseMuscles.${userId}`;

/**
 * Corrections held from an earlier page load that the server refused, next to the outbox: under a
 * key the outbox never reads.
 */
export const refusedMuscleCorrectionsKey = (userId: string) =>
  `${muscleCorrectionOutboxKey(userId)}.refused`;

const isExerciseKey = (value: unknown): value is string =>
  typeof value === "string" && value !== "" && muscleKey(value) === value;

/** The refused keys on this device, which can also be replaced whole, as a discard does. */
export interface LocalRefusedCorrections extends RefusedCorrectionsStore {
  save(keys: string[]): void;
}

const sameKeys = (a: string[], b: string[]) =>
  a.length === b.length && a.every((key, index) => key === b[index]);

/**
 * Blocked storage or a record it cannot read is ignored: the page still keeps the keys in memory,
 * so only surviving a reload is lost. A corrupt record counts as none and is replaced.
 */
function createLocalStorageRefusedCorrections(storageKey: string): LocalRefusedCorrections {
  /** Throws only when the storage itself is blocked. */
  const read = (): string[] => {
    const text = localStorage.getItem(storageKey);
    let raw: unknown;
    try {
      raw = JSON.parse(text ?? "[]");
    } catch {
      return [];
    }
    return Array.isArray(raw) ? raw.filter(isExerciseKey) : [];
  };
  const write = (keys: string[]) => {
    if (keys.length === 0) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify(keys));
  };
  const warn = (error: unknown) => {
    console.warn("Could not keep the refused muscle corrections on this device:", error);
  };
  return {
    load() {
      try {
        return read();
      } catch {
        return [];
      }
    },
    save(keys) {
      try {
        write(keys);
      } catch (error) {
        warn(error);
      }
    },
    // Read and written at once, so another tab's change or a discard since this page loaded stays.
    update(change) {
      try {
        const current = read();
        const next = change(current);
        if (!sameKeys(current, next)) write(next);
        return next;
      } catch (error) {
        warn(error);
        return null;
      }
    },
  };
}

export interface MuscleCorrectionOutbox {
  store: OutboxStore<MuscleCorrection>;
  refused: LocalRefusedCorrections;
  /** Discards both, as a sign-out or the account's deletion does. */
  discard: () => void;
}

export function createLocalStorageMuscleCorrectionOutbox(userId: string): MuscleCorrectionOutbox {
  const store = createLocalStorageOutboxStore<MuscleCorrection>(muscleCorrectionOutboxKey(userId));
  const refused = createLocalStorageRefusedCorrections(refusedMuscleCorrectionsKey(userId));
  return {
    store,
    refused,
    discard() {
      store.save([]);
      refused.save([]);
    },
  };
}
