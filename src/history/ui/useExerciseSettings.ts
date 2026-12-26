import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StoreFailureKind } from "../../shared/domain/storeFailure";
import { reportStoreFailure } from "../../shared/ui/storeFailure";
import type { ExerciseSetting, ExerciseSettings, SettingsSource } from "../application/ports";

/** A change to what is set for an exercise that was not saved, by the exercise's key. */
export interface UnsavedSetting {
  key: string;
  /** Why; unknown for one refused on an earlier visit. */
  kind?: StoreFailureKind;
}

/**
 * How far the settings are known (muscle-map D12 a): still being read; not readable; only as
 * this device's copy has them, which may miss another device's; or as the server has them. Only
 * the last two can be edited over without hiding a stored one from the user.
 */
export type SettingsState = "loading" | "failed" | "cached" | "confirmed";

/** What is set for the exercises as the screens use it: read, and what failed. */
export interface LiveSettings<Setting> {
  /** While loading, only those this device holds unsent, and none when they cannot be read. */
  list: readonly Setting[];
  state: SettingsState;
  /** The account's session is ending, here or in another tab: nothing can be used (D12 f). */
  blocked: boolean;
  /** Reads them again after a failed read; otherwise does nothing. */
  retry: () => void;
  /** The changes that were not saved, until dismissed or changed again. */
  unsaved: readonly UnsavedSetting[];
  dismiss: (key: string) => void;
}

/** What each operation is called when its failure is logged. */
export interface SettingOperations {
  load: string;
  save: string;
  remove: string;
}

export interface UseSettingsOptions {
  /** Whether a screen that shows them is open; its name, when there are several. */
  shown: boolean | string;
  blocked?: boolean;
}

/** Changed without waiting: the server never answers offline, and a refusal shows in `unsaved`. */
interface ChangeableSettings<Setting> extends LiveSettings<Setting> {
  save: (setting: Setting) => void;
  remove: (key: string) => void;
}

interface Read<Setting> {
  state: SettingsState;
  list: readonly Setting[];
}

const LOADING: Read<never> = { state: "loading", list: [] };
const FAILED: Read<never> = { state: "failed", list: [] };
const STATE_OF: Record<SettingsSource, SettingsState> = {
  device: "loading",
  cache: "cached",
  server: "confirmed",
};

const without = (changes: readonly UnsavedSetting[], exercise: string) =>
  changes.filter(({ key }) => key !== exercise);

/**
 * The one subscription to a kind of exercise setting (muscle-map D9), for the App to share between
 * screens; undefined without a store. The changes refused are kept here, so one refused after its
 * screen was left is still told. The store's listener stops for good after an error, so a failed
 * read stays failed until a new subscription answers (D12 b): one starts each time a screen that
 * shows them opens, when the user asks, and with every change. `operations` must keep its identity.
 */
export function useExerciseSettings<Setting extends ExerciseSetting>(
  store: ExerciseSettings<Setting> | undefined,
  { shown, blocked = false }: UseSettingsOptions,
  operations: SettingOperations,
): ChangeableSettings<Setting> | undefined {
  const [read, setRead] = useState<Read<Setting>>(LOADING);
  const [attempt, setAttempt] = useState(0);
  // Read by retry, which keeps one identity, instead of the state it would otherwise depend on.
  const failed = useRef(false);
  const [failures, setFailures] = useState<readonly UnsavedSetting[]>([]);
  /** The keys whose last change the server refused, on this visit or an earlier one. */
  const [refused, setRefused] = useState<readonly string[]>([]);
  /** Each exercise's latest change, by key, so only that one's refusal is told. */
  const latest = useRef(new Map<string, number>());

  useEffect(() => {
    if (store === undefined) return undefined;
    let over = false;
    return store.subscribe(
      (list, source) => {
        // What this device holds is still told after an error, and is no answer to the read.
        if (over) return;
        setRead({ state: STATE_OF[source], list });
      },
      (error) => {
        over = true;
        failed.current = true;
        reportStoreFailure(operations.load, error);
        setRead(FAILED);
      },
    );
  }, [store, attempt, operations]);

  const retry = useCallback(() => {
    if (!failed.current) return;
    failed.current = false;
    setRead(LOADING);
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => store?.subscribeRefused(setRefused), [store]);

  useEffect(() => {
    if (shown !== false) retry();
  }, [shown, retry]);

  return useMemo(() => {
    if (store === undefined) return undefined;
    const follow = (key: string, operation: string, change: Promise<void>) => {
      const number = (latest.current.get(key) ?? 0) + 1;
      latest.current.set(key, number);
      setFailures((previous) => without(previous, key));
      // Not awaited: the server never answers offline, and the change already counts here.
      change.catch((error: unknown) => {
        const kind = reportStoreFailure(operation, error);
        if (latest.current.get(key) !== number) return;
        setFailures((previous) => [...without(previous, key), { key, kind }]);
      });
      retry();
    };
    const told = new Set(failures.map(({ key }) => key));
    return {
      list: read.list,
      state: read.state,
      blocked,
      retry,
      unsaved: [...failures, ...refused.filter((key) => !told.has(key)).map((key) => ({ key }))],
      save(setting) {
        follow(setting.key, operations.save, store.save(setting));
      },
      remove(key) {
        follow(key, operations.remove, store.remove(key));
      },
      dismiss(key) {
        setFailures((previous) => without(previous, key));
        // One refused on this visit is kept on the device too (D12 e).
        store.dismissRefused(key);
      },
    };
  }, [store, read, blocked, retry, failures, refused, operations]);
}
