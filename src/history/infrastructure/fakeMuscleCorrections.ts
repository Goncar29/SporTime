import { createFakeStoredList } from "../../shared/infrastructure/fakeStoredList";
import type { CorrectionsSource, MuscleCorrections } from "../application/ports";
import { storableMuscleCorrection, type MuscleCorrection } from "../domain/muscles/corrections";

type StoredCorrection = MuscleCorrection & { id: string };

const byKey = (a: StoredCorrection, b: StoredCorrection) =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

const withoutId = ({ id: _id, ...correction }: StoredCorrection): MuscleCorrection => correction;

/** Where a test says how the corrections are read (muscle-map D12): see below. */
export const fakeCorrectionsReadKey = (userId: string) =>
  `sportime.fakeExerciseMuscles.${userId}.read`;

/**
 * Tests only: stands in for Firestore, which end-to-end tests cannot reach. Never part of a
 * production build. The server answers at once, unless the read key holds "loading" (nothing
 * answers yet), "cached" (only this device's copy does) or "failed" (each new read fails). A
 * "storage" event for that key, or for the corrections' own, makes a live read look again.
 */
export function createFakeMuscleCorrections(userId: string): MuscleCorrections {
  const storageKey = `sportime.fakeExerciseMuscles.${userId}`;
  const readKey = fakeCorrectionsReadKey(userId);
  const list = createFakeStoredList<MuscleCorrection, StoredCorrection>(storageKey, byKey);
  const stored = () =>
    (JSON.parse(localStorage.getItem(storageKey) ?? "[]") as StoredCorrection[]).sort(byKey);
  const storedFor = (key: string) => stored().find((correction) => correction.key === key);
  return {
    subscribe(onData, onError) {
      let stopped = false;
      const tell = () => {
        if (stopped) return;
        const read = localStorage.getItem(readKey);
        if (read === "failed") {
          stop();
          onError(new Error("The fake corrections cannot be read"));
          return;
        }
        const source: CorrectionsSource =
          read === "loading" ? "device" : read === "cached" ? "cache" : "server";
        onData(source === "device" ? [] : stored().map(withoutId), source);
      };
      const onStorage = ({ key }: StorageEvent) => {
        if (key === readKey || key === storageKey) tell();
      };
      let stopList: () => void = () => undefined;
      const stop = () => {
        stopped = true;
        window.removeEventListener("storage", onStorage);
        stopList();
      };
      window.addEventListener("storage", onStorage);
      stopList = list.subscribe(tell, onError);
      return stop;
    },
    // One correction per exercise: saving it again replaces it whole (D8).
    save(given) {
      let correction: MuscleCorrection;
      try {
        correction = storableMuscleCorrection(given);
      } catch (error) {
        return Promise.reject(error as Error);
      }
      const current = storedFor(correction.key);
      return current ? list.update({ ...correction, id: current.id }) : list.add(correction);
    },
    remove(key) {
      const current = storedFor(key);
      return current ? list.remove(current.id) : Promise.resolve();
    },
    // Nothing is ever refused here.
    subscribeRefused(onRefused) {
      onRefused([]);
      return () => undefined;
    },
    dismissRefused: () => undefined,
  };
}
