import { useEffect, useMemo, useRef, useState } from "react";
import type { SubscribeToList } from "../../../shared/application/liveList";
import type { StoreFailureKind } from "../../../shared/domain/storeFailure";
import { reportStoreFailure } from "../../../shared/ui/storeFailure";
import { useLiveList } from "../../../shared/ui/useLiveList";
import type { MuscleCorrections } from "../../application/ports";
import type { MuscleCorrection } from "../../domain/muscles/corrections";
import type { ExerciseMuscles } from "../../domain/muscles/muscleGroups";
import { muscleKey } from "../../domain/muscles/normalize";

/** A change to an exercise's muscles that was not saved, by the exercise's key. */
export interface UnsavedCorrection {
  key: string;
  /** Why; unknown for one refused on an earlier visit. */
  kind?: StoreFailureKind;
}

/** The corrections as the screens use them: read, changed without waiting, and what failed. */
export interface ExerciseCorrections {
  /** None until they are read, and none when they cannot be: then the guesses apply (D9). */
  list: readonly MuscleCorrection[];
  /** The changes that were not saved, until dismissed or changed again. */
  unsaved: readonly UnsavedCorrection[];
  /** Sets an exercise's muscles, by its name. Never waited for: a refusal shows in `unsaved`. */
  save: (name: string, muscles: ExerciseMuscles) => void;
  /** Goes back to the app's guess for an exercise, by its name. Never waited for either. */
  restoreDetected: (name: string) => void;
  dismiss: (key: string) => void;
}

/** Stands in for missing corrections: it never answers, and nothing reads it. */
const noCorrections: SubscribeToList<MuscleCorrection> = () => () => undefined;
const NONE: readonly MuscleCorrection[] = [];

const without = (changes: readonly UnsavedCorrection[], exercise: string) =>
  changes.filter(({ key }) => key !== exercise);

/**
 * The one subscription to the user's corrections (muscle-map D9), for the App to share between
 * screens; undefined without a store. The changes refused are kept here, so one refused after its
 * session was left is still told. After a failed read they are read again each time `shown`
 * becomes true, as the store's listener stops for good after an error.
 */
export function useExerciseCorrections(
  store: MuscleCorrections | undefined,
  shown: boolean,
): ExerciseCorrections | undefined {
  const live = useLiveList(store?.subscribe ?? noCorrections, "Loading the muscle corrections");
  const [failures, setFailures] = useState<readonly UnsavedCorrection[]>([]);
  /** The keys saved on an earlier visit that the server refused. */
  const [refused, setRefused] = useState<readonly string[]>([]);
  /** Each exercise's latest change, by key, so only that one's refusal is told. */
  const latest = useRef(new Map<string, number>());

  useEffect(() => store?.subscribeRefused(setRefused), [store]);

  const { retry } = live;
  useEffect(() => {
    if (shown) retry();
  }, [shown, retry]);

  const list = live.failed ? NONE : (live.items ?? NONE);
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
    };
    const told = new Set(failures.map(({ key }) => key));
    return {
      list,
      unsaved: [...failures, ...refused.filter((key) => !told.has(key)).map((key) => ({ key }))],
      save(name, { primary, secondary }) {
        const key = muscleKey(name);
        follow(key, "Saving an exercise's muscles", store.save({ key, primary, secondary }));
      },
      restoreDetected(name) {
        const key = muscleKey(name);
        // Unlike saving it again, removing it does not make the store forget it was refused.
        store.dismissRefused(key);
        follow(key, "Removing an exercise's muscles", store.remove(key));
      },
      dismiss(key) {
        setFailures((previous) => without(previous, key));
        if (refused.includes(key)) store.dismissRefused(key);
      },
    };
  }, [store, list, failures, refused]);
}
