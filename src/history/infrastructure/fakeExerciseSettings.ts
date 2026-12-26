import { createFakeStoredList } from "../../shared/infrastructure/fakeStoredList";
import type { ExerciseSetting, ExerciseSettings, SettingsSource } from "../application/ports";

/** Where a test says how the settings kept under `storageKey` are read (muscle-map D12): see below. */
export const fakeReadKey = (storageKey: string) => `${storageKey}.read`;

/**
 * Tests only: stands in for Firestore, which end-to-end tests cannot reach. Never part of a
 * production build. The server answers at once, unless the read key holds "loading" (nothing
 * answers yet), "cached" (only this device's copy does) or "failed" (each new read fails). A
 * "storage" event for that key, or for the settings' own, makes a live read look again. `name`
 * says the settings in plain words, and `storable` throws for one the real store refuses.
 */
export function createFakeExerciseSettings<Setting extends ExerciseSetting>(
  storageKey: string,
  name: string,
  storable: (setting: Setting) => Setting,
): ExerciseSettings<Setting> {
  type Stored = Setting & { id: string };
  const byKey = (a: Stored, b: Stored) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const withoutId = ({ id: _id, ...setting }: Stored) => setting as unknown as Setting;
  const readKey = fakeReadKey(storageKey);
  const list = createFakeStoredList<Setting, Stored>(storageKey, byKey);
  const stored = () =>
    (JSON.parse(localStorage.getItem(storageKey) ?? "[]") as Stored[]).sort(byKey);
  const storedFor = (key: string) => stored().find((setting) => setting.key === key);
  return {
    subscribe(onData, onError) {
      let stopped = false;
      const tell = () => {
        if (stopped) return;
        const read = localStorage.getItem(readKey);
        if (read === "failed") {
          stop();
          onError(new Error(`The fake ${name} cannot be read`));
          return;
        }
        const source: SettingsSource =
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
    // One setting per exercise: saving it again replaces it whole (D8).
    save(given) {
      let setting: Setting;
      try {
        setting = storable(given);
      } catch (error) {
        return Promise.reject(error as Error);
      }
      const current = storedFor(setting.key);
      return current ? list.update({ ...setting, id: current.id }) : list.add(setting);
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
