import { createFakeStoredList } from "../../shared/infrastructure/fakeStoredList";
import type { MuscleCorrections } from "../application/ports";
import { storableMuscleCorrection, type MuscleCorrection } from "../domain/muscles/corrections";

type StoredCorrection = MuscleCorrection & { id: string };

const byKey = (a: StoredCorrection, b: StoredCorrection) =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

const withoutId = ({ id: _id, ...correction }: StoredCorrection): MuscleCorrection => correction;

/** Tests only: stands in for Firestore, which end-to-end tests cannot reach. Never part of a production build. */
export function createFakeMuscleCorrections(userId: string): MuscleCorrections {
  const storageKey = `sportime.fakeExerciseMuscles.${userId}`;
  const list = createFakeStoredList<MuscleCorrection, StoredCorrection>(storageKey, byKey);
  const storedFor = (key: string) =>
    (JSON.parse(localStorage.getItem(storageKey) ?? "[]") as StoredCorrection[]).find(
      (correction) => correction.key === key,
    );
  return {
    subscribe: (onData, onError) =>
      list.subscribe((items) => {
        onData(items.map(withoutId));
      }, onError),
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
