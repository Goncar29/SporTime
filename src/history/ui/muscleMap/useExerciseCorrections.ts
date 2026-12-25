import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StoreFailureKind } from "../../../shared/domain/storeFailure";
import { reportStoreFailure } from "../../../shared/ui/storeFailure";
import type { CorrectionsSource, MuscleCorrections } from "../../application/ports";
import type { MuscleCorrection } from "../../domain/muscles/corrections";
import type { ExerciseMuscles } from "../../domain/muscles/muscleGroups";
import { muscleKey } from "../../domain/muscles/normalize";

/** A change to an exercise's muscles that was not saved, by the exercise's key. */
export interface UnsavedCorrection {
  key: string;
  /** Why; unknown for one refused on an earlier visit. */
  kind?: StoreFailureKind;
}

/**
 * How far the corrections are known (muscle-map D12 a): still being read; not readable; only as
 * this device's copy has them, which may miss another device's; or as the server has them. Only
 * the last two can be edited over without hiding a stored one from the user.
 */
export type CorrectionsState = "loading" | "failed" | "cached" | "confirmed";

/** The corrections as the screens use them: read, changed without waiting, and what failed. */
export interface ExerciseCorrections {
  /**
   * While loading, only those this device holds unsent, and none when they cannot be read: the
   * guesses apply to the rest (D9).
   */
  list: readonly MuscleCorrection[];
  state: CorrectionsState;
  /** The account's session is ending, here or in another tab: nothing can be used (D12 f). */
  blocked: boolean;
  /** Reads them again after a failed read; otherwise does nothing. */
  retry: () => void;
  /** The changes that were not saved, until dismissed or changed again. */
  unsaved: readonly UnsavedCorrection[];
  /** Sets an exercise's muscles, by its name. Never waited for: a refusal shows in `unsaved`. */
  save: (name: string, muscles: ExerciseMuscles) => void;
  /** Goes back to the app's guess for an exercise, by its name. Never waited for either. */
  restoreDetected: (name: string) => void;
  dismiss: (key: string) => void;
}

interface Read {
  state: CorrectionsState;
  list: readonly MuscleCorrection[];
}

const LOADING: Read = { state: "loading", list: [] };
const FAILED: Read = { state: "failed", list: [] };
const STATE_OF: Record<CorrectionsSource, CorrectionsState> = {
  device: "loading",
  cache: "cached",
  server: "confirmed",
};

const without = (changes: readonly UnsavedCorrection[], exercise: string) =>
  changes.filter(({ key }) => key !== exercise);

/**
 * The one subscription to the user's corrections (muscle-map D9), for the App to share between
 * screens; undefined without a store. The changes refused are kept here, so one refused after its
 * session was left is still told. The store's listener stops for good after an error, so a failed
 * read stays failed until a new subscription answers (D12 b): one starts each time a screen that
 * shows them opens, when the user asks, and with every change.
 */
export function useExerciseCorrections(
  store: MuscleCorrections | undefined,
  {
    shown,
    blocked = false,
  }: {
    /** Whether a screen that shows them is open; its name, when there are several. */
    shown: boolean | string;
    blocked?: boolean;
  },
): ExerciseCorrections | undefined {
  const [read, setRead] = useState(LOADING);
  const [attempt, setAttempt] = useState(0);
  // Read by retry, which keeps one identity, instead of the state it would otherwise depend on.
  const failed = useRef(false);
  const [failures, setFailures] = useState<readonly UnsavedCorrection[]>([]);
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
        reportStoreFailure("Loading the muscle corrections", error);
        setRead(FAILED);
      },
    );
  }, [store, attempt]);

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
      save(name, { primary, secondary }) {
        const key = muscleKey(name);
        follow(key, "Saving an exercise's muscles", store.save({ key, primary, secondary }));
      },
      restoreDetected(name) {
        const key = muscleKey(name);
        follow(key, "Removing an exercise's muscles", store.remove(key));
      },
      dismiss(key) {
        setFailures((previous) => without(previous, key));
        // One refused on this visit is kept on the device too (D12 e).
        store.dismissRefused(key);
      },
    };
  }, [store, read, blocked, retry, failures, refused]);
}
