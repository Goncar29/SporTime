import type { OutboxStore } from "../../shared/application/outbox";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import { muscleKey } from "../domain/muscles/normalize";
import type { CorrectionChange, RefusedCorrectionsStore } from "./firestoreMuscleCorrections";

/** Changes to muscle corrections waiting to be sent (muscle-map D8), each under its exercise's key. */
export const muscleCorrectionOutboxKey = (userId: string) =>
  `sportime.outbox.exerciseMuscles.${userId}`;

/** The exercises whose last change the server refused, next to the outbox: under a key it never reads. */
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
function createLocalStorageRefusedCorrections(
  storageKey: string,
  isDiscarded: () => boolean,
): LocalRefusedCorrections {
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
      if (isDiscarded()) return [];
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
  store: OutboxStore<CorrectionChange>;
  refused: LocalRefusedCorrections;
  /**
   * Discards both, as a sign-out or the account's deletion does. A change made before, which the
   * server refuses only now, then writes nothing here (D12 d); one held later, as after a deletion
   * that failed, is kept as ever.
   */
  discard: () => void;
}

/** `endedElsewhere` tells whether the account signed out or was deleted in another tab. */
export function createLocalStorageMuscleCorrectionOutbox(
  userId: string,
  endedElsewhere: () => boolean = () => false,
): MuscleCorrectionOutbox {
  let discarded = false;
  const held = createLocalStorageOutboxStore<CorrectionChange>(muscleCorrectionOutboxKey(userId));
  const refused = createLocalStorageRefusedCorrections(
    refusedMuscleCorrectionsKey(userId),
    () => discarded || endedElsewhere(),
  );
  const store: OutboxStore<CorrectionChange> = {
    ...held,
    put(item) {
      discarded = false;
      held.put?.(item);
    },
  };
  return {
    store,
    refused,
    discard() {
      discarded = true;
      store.save([]);
      refused.save([]);
    },
  };
}
