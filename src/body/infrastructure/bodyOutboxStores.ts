import type { OutboxStore } from "../../shared/application/outbox";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import type { BodyEntry } from "../domain/bodyEntry";
import type { RefusedDaysStore } from "./firestoreBodyLog";

/** Body log days waiting to be sent (T2, S8), each under its date. */
export const bodyOutboxKey = (userId: string) => `sportime.outbox.body.${userId}`;

/**
 * Days held from an earlier page load that the server refused (T5d), next to the outbox: under a
 * key the outbox never reads, so its own format is unchanged.
 */
export const refusedBodyDaysKey = (userId: string) => `${bodyOutboxKey(userId)}.refused`;

const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * Blocked storage or a record it cannot read is ignored: the log still keeps the days in memory,
 * so only surviving a reload is lost.
 */
function createLocalStorageRefusedDays(key: string): RefusedDaysStore {
  return {
    load() {
      try {
        const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
        return Array.isArray(raw) ? raw.filter(isDay) : [];
      } catch {
        return [];
      }
    },
    save(dates) {
      try {
        if (dates.length === 0) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(dates));
      } catch (error) {
        console.warn("Could not keep the refused body entries on this device:", error);
      }
    },
  };
}

export interface BodyOutbox {
  store: OutboxStore<BodyEntry>;
  refused: RefusedDaysStore;
  /** Discards both, as a sign-out or the account's deletion does. */
  discard: () => void;
}

export function createLocalStorageBodyOutbox(userId: string): BodyOutbox {
  const store = createLocalStorageOutboxStore<BodyEntry>(bodyOutboxKey(userId));
  const refused = createLocalStorageRefusedDays(refusedBodyDaysKey(userId));
  return {
    store,
    refused,
    discard() {
      store.save([]);
      refused.save([]);
    },
  };
}
