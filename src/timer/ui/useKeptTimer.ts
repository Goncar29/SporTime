import { useCallback, useEffect, useState } from "react";
import type { TimerInProgressStore } from "../application/ports";
import type { KeptTimer } from "../domain/keptTimer";

/**
 * One that finished since the app started is left to the page that ran it, which is recording it:
 * this one may read it a moment late, when the history has it already. Only one found finished at
 * the start was left behind by a page that closed (D3).
 */
const goingOn = (kept: KeptTimer | null | undefined) =>
  kept && kept.finishedAt === undefined ? kept : null;

/**
 * The timer kept on the device that no page runs (gym-mode S4, D6): from before the app started, or
 * from a tab that closed since.
 */
export function useKeptTimer(store: TimerInProgressStore | undefined) {
  const [kept, setKept] = useState(() => store?.load() ?? null);
  /** No page runs it, as far as can be known. */
  const [free, setFree] = useState(false);

  const read = useCallback(() => {
    setFree(false);
    setKept(goingOn(store?.load()));
  }, [store]);

  useEffect(() => store?.subscribe(read), [store, read]);

  useEffect(() => {
    if (!store || kept === null || free) return undefined;
    return store.whenFree(kept.id, () => {
      // Read again after the wait: the page that ran it may have finished it, or gone on to another.
      const stored = store.load();
      const now = kept.finishedAt === undefined ? goingOn(stored) : stored;
      setKept(now);
      setFree(now?.id === kept.id);
    });
  }, [store, kept, free]);

  return {
    /** The timer to offer or, once finished, to record; null while another page may run it. */
    timer: free ? kept : null,
    /** One is kept, though maybe running elsewhere. */
    waits: kept !== null,
    /** Reads what is kept now. */
    read,
    /** Nothing is offered any more. */
    clear: useCallback(() => {
      setKept(null);
      setFree(false);
    }, []),
    /** Whether it is still as it was offered: another tab may have taken it meanwhile. */
    isStill: (offered: KeptTimer) => {
      const now = store?.load();
      return now?.id === offered.id && now.page === offered.page && now.finishedAt === undefined;
    },
  };
}
