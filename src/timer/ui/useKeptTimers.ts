import { useCallback, useEffect, useMemo, useState } from "react";
import type { TimerInProgressStore } from "../application/ports";
import type { KeptTimer } from "../domain/keptTimer";

/** Tells one state of a kept timer from any other: a page that takes it over writes its own. */
const printOf = (kept: KeptTimer) => JSON.stringify(kept);

/**
 * What is kept now, as this page looks at it. One that finished since the app started is left to
 * the page that ran it, which is recording it: this one may read it a moment late, when the history
 * has it already. Only those found finished at the start were left by a page that closed (D3).
 */
function follow(was: readonly KeptTimer[], stored: readonly KeptTimer[]): KeptTimer[] {
  const cutShort = new Set(was.filter(({ finishedAt }) => finishedAt !== undefined).map(printOf));
  return stored.filter((kept) => kept.finishedAt === undefined || cutShort.has(printOf(kept)));
}

/**
 * The timers kept on the device (gym-mode S4, D6, D11), from before the app started or from a tab
 * that closed since: those that no page runs are offered one at a time, the oldest first.
 */
export function useKeptTimers(store: TimerInProgressStore | undefined) {
  const [kept, setKept] = useState<readonly KeptTimer[]>(() => store?.loadAll() ?? []);
  /** Those that no page runs, as far as can be known, each as it was then. */
  const [free, setFree] = useState<ReadonlySet<string>>(new Set());

  const read = useCallback(() => {
    const stored = store?.loadAll() ?? [];
    setKept((was) => follow(was, stored));
  }, [store]);

  useEffect(() => store?.subscribe(read), [store, read]);

  useEffect(() => {
    if (!store) return undefined;
    const stops = kept
      .filter((timer) => !free.has(printOf(timer)))
      .map(({ id }) =>
        store.whenFree(id, () => {
          // Read again after the wait: the page that ran it may have finished it, or gone on.
          const stored = store.loadAll();
          const now = stored.find((timer) => timer.id === id);
          setKept((was) => follow(was, stored));
          if (now) setFree((was) => new Set(was).add(printOf(now)));
        }),
      );
    return () => {
      stops.forEach((stop) => {
        stop();
      });
    };
  }, [store, kept, free]);

  const answerable = useMemo(() => kept.filter((timer) => free.has(printOf(timer))), [kept, free]);

  return {
    /** The one to offer: the oldest that no page runs. */
    offered: answerable.find(({ finishedAt }) => finishedAt === undefined) ?? null,
    /** Those that finished, but were still to be recorded when their page closed. */
    cutShort: useMemo(
      () => answerable.filter(({ finishedAt }) => finishedAt !== undefined),
      [answerable],
    ),
    /** Some are kept, though maybe running elsewhere. */
    waits: kept.length > 0,
    /** Reads what is kept now. */
    read,
    /** Those are being recorded: once is enough, though read again meanwhile, as other objects. */
    recorded: useCallback((timers: readonly KeptTimer[]) => {
      const ids = new Set(timers.map(({ id }) => id));
      setKept((was) => was.filter(({ id }) => !ids.has(id)));
    }, []),
    /** Whether it is still as it was offered: another tab may have taken it meanwhile. */
    isStill: (timer: KeptTimer) =>
      (store?.loadAll() ?? []).some((now) => printOf(now) === printOf(timer)),
  };
}
