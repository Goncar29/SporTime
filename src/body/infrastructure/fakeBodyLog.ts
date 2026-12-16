import { createFakeStoredList } from "../../shared/infrastructure/fakeStoredList";
import type { BodyLog } from "../application/ports";
import { newestFirst, storableBodyEntry, type BodyEntry } from "../domain/bodyEntry";

type StoredBodyEntry = BodyEntry & { id: string };

const withoutId = ({ id: _id, ...entry }: StoredBodyEntry): BodyEntry => entry;

/** Tests only: stands in for Firestore, which end-to-end tests cannot reach. Never part of a production build. */
export function createFakeBodyLog(userId: string): BodyLog {
  const key = `sportime.fakeBody.${userId}`;
  const list = createFakeStoredList<BodyEntry, StoredBodyEntry>(key, newestFirst);
  const stored = () => JSON.parse(localStorage.getItem(key) ?? "[]") as StoredBodyEntry[];
  const storedOn = (date: string) => stored().find((entry) => entry.date === date);
  return {
    subscribe: (onData, onError) =>
      list.subscribe((items) => {
        onData(items.map(withoutId));
      }, onError),
    // One entry per day: saving a day again replaces it whole (S3, D2).
    save(entry) {
      try {
        storableBodyEntry(entry);
      } catch (error) {
        return Promise.reject(error as Error);
      }
      const current = storedOn(entry.date);
      return current ? list.update({ ...entry, id: current.id }) : list.add(entry);
    },
    remove(date) {
      const current = storedOn(date);
      return current ? list.remove(current.id) : Promise.resolve();
    },
    // The fake has no server to be offline from.
    listAll: () => Promise.resolve(stored().sort(newestFirst).map(withoutId)),
    // Nothing is ever refused here.
    subscribeRefused(onRefused) {
      onRefused([]);
      return () => undefined;
    },
    dismissRefused: () => undefined,
  };
}
