import { createFakeStoredList } from "../../shared/infrastructure/fakeStoredList";
import { HISTORY_WINDOW, type HistoryLog } from "../application/ports";
import type { HistoryDraft, HistoryEntry } from "../domain/historyEntry";

export function createFakeHistoryLog(userId: string): HistoryLog {
  const key = `sportime.fakeHistory.${userId}`;
  const list = createFakeStoredList<HistoryDraft, HistoryEntry>(
    key,
    (a, b) => b.finishedAt - a.finishedAt,
  );
  return {
    // Only the newest, like the Firestore query.
    subscribe: (onData, onError) => list.subscribe(onData, onError, HISTORY_WINDOW),
    add: list.add,
    remove: list.remove,
    countFinishedBetween(from, to) {
      const stored = JSON.parse(localStorage.getItem(key) ?? "[]") as HistoryEntry[];
      return Promise.resolve(
        stored.filter(({ finishedAt }) => finishedAt >= from && finishedAt < to).length,
      );
    },
  };
}
