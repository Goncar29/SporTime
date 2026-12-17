import { createFakeStoredList } from "../../shared/infrastructure/fakeStoredList";
import { HISTORY_WINDOW, type HistoryLog } from "../application/ports";
import { isRoutineSession, type HistoryDraft, type HistoryEntry } from "../domain/historyEntry";

export function createFakeHistoryLog(userId: string): HistoryLog {
  const key = `sportime.fakeHistory.${userId}`;
  const newestFirst = (a: HistoryEntry, b: HistoryEntry) => b.finishedAt - a.finishedAt;
  const list = createFakeStoredList<HistoryDraft, HistoryEntry>(key, newestFirst);
  const stored = () => JSON.parse(localStorage.getItem(key) ?? "[]") as HistoryEntry[];
  return {
    // Only the newest, like the Firestore query.
    subscribe: (onData, onError) => list.subscribe(onData, onError, HISTORY_WINDOW),
    add: list.add,
    remove: list.remove,
    update(entry) {
      // Only a routine session, over a routine session, as the Firestore rules allow.
      const current = stored().find(({ id }) => id === entry.id);
      if (!isRoutineSession(entry) || (current && !isRoutineSession(current))) {
        return Promise.reject(new Error(`Only routine sessions can be edited: ${entry.id}`));
      }
      return list.update(entry);
    },
    countFinishedBetween(from, to) {
      return Promise.resolve(
        stored().filter(({ finishedAt }) => finishedAt >= from && finishedAt < to).length,
      );
    },
    // Every session, not only the newest; the fake has no server to be offline from.
    listAll: () => Promise.resolve(stored().sort(newestFirst)),
  };
}
