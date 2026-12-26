import type { OutboxStore } from "../../shared/application/outbox";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import { isExerciseKey } from "../domain/muscles/normalize";
import type { RefusedKeysStore, SettingChange } from "./firestoreExerciseSettings";

/** The exercises whose last change the server refused, next to the outbox: under a key it never reads. */
export const refusedKeysKey = (outboxKey: string) => `${outboxKey}.refused`;

/** The refused keys on this device, which can also be replaced whole, as a discard does. */
export interface LocalRefusedKeys extends RefusedKeysStore {
  save(keys: string[]): void;
}

const sameKeys = (a: string[], b: string[]) =>
  a.length === b.length && a.every((key, index) => key === b[index]);

/**
 * Blocked storage or a record it cannot read is ignored: the page still keeps the keys in memory,
 * so only surviving a reload is lost. A corrupt record counts as none and is replaced.
 */
function createLocalStorageRefusedKeys(
  storageKey: string,
  name: string,
  isDiscarded: () => boolean,
): LocalRefusedKeys {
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
    console.warn(`Could not keep the refused ${name} on this device:`, error);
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

export interface ExerciseSettingOutbox<Setting> {
  store: OutboxStore<SettingChange<Setting>>;
  refused: LocalRefusedKeys;
  /**
   * Discards both, as a sign-out or the account's deletion does. A change made before, which the
   * server refuses only now, then writes nothing here (D12 d); one held later, as after a deletion
   * that failed, is kept as ever.
   */
  discard: () => void;
}

/**
 * The changes to one kind of exercise setting held on this device, each under its exercise's key,
 * and the refused ones. `name` says the settings in plain words, for what is logged;
 * `endedElsewhere` tells whether the account signed out or was deleted in another tab.
 */
export function createLocalStorageExerciseSettingOutbox<Setting>(
  outboxKey: string,
  name: string,
  endedElsewhere: () => boolean = () => false,
): ExerciseSettingOutbox<Setting> {
  let discarded = false;
  const held = createLocalStorageOutboxStore<SettingChange<Setting>>(outboxKey);
  const refused = createLocalStorageRefusedKeys(
    refusedKeysKey(outboxKey),
    name,
    () => discarded || endedElsewhere(),
  );
  const store: OutboxStore<SettingChange<Setting>> = {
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
