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

/** The refused days on this device, which can also be replaced whole, as a discard does. */
export interface LocalRefusedDays extends RefusedDaysStore {
  save(dates: string[]): void;
}

const sameDays = (a: string[], b: string[]) =>
  a.length === b.length && a.every((date, index) => date === b[index]);

/**
 * Blocked storage or a record it cannot read is ignored: the log still keeps the days in memory,
 * so only surviving a reload is lost. A corrupt record counts as no days and is replaced.
 */
function createLocalStorageRefusedDays(key: string): LocalRefusedDays {
  /** Throws only when the storage itself is blocked. */
  const read = (): string[] => {
    const text = localStorage.getItem(key);
    let raw: unknown;
    try {
      raw = JSON.parse(text ?? "[]");
    } catch {
      return [];
    }
    return Array.isArray(raw) ? raw.filter(isDay) : [];
  };
  const write = (dates: string[]) => {
    if (dates.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(dates));
  };
  const warn = (error: unknown) => {
    console.warn("Could not keep the refused body entries on this device:", error);
  };
  return {
    load() {
      try {
        return read();
      } catch {
        return [];
      }
    },
    save(dates) {
      try {
        write(dates);
      } catch (error) {
        warn(error);
      }
    },
    // Read and written at once, so another tab's change or a discard since this page loaded stays.
    update(change) {
      try {
        const current = read();
        const next = change(current);
        if (!sameDays(current, next)) write(next);
        return next;
      } catch (error) {
        warn(error);
        return null;
      }
    },
  };
}

export interface BodyOutbox {
  store: OutboxStore<BodyEntry>;
  refused: LocalRefusedDays;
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
