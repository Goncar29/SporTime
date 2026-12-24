import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SubscribeToList } from "../application/liveList";
import type { StoreFailureKind } from "../domain/storeFailure";
import { reportStoreFailure } from "./storeFailure";

export interface LiveList<T> {
  /** Null until the first answer arrives; after a failure, what is still known, null if nothing. */
  items: T[] | null;
  /** The read failed, until a new one answers: `items` may then miss some. */
  failed: boolean;
  /** Why the last read failed, when it did. */
  failure: StoreFailureKind | null;
}

export interface RetryableLiveList<T> extends LiveList<T> {
  /**
   * Subscribes again. A store's listener stops for good after an error, so a failed read only
   * recovers this way; until the new answer the list is loading, neither failed nor stale.
   * A list that has not failed is left as it is.
   */
  retry: () => void;
  /**
   * The read has answered, and has not failed since: `items` is the whole list. Otherwise it may
   * be only what this device holds or last knew. A store that does not say so counts as answering.
   */
  answered: boolean;
  /** Older items are left though fewer than the read asks for are told (OnListData). */
  more?: true;
}

type State<T> = Omit<RetryableLiveList<T>, "retry">;

/** Nothing read yet. */
const loading = <T>(): State<T> => ({
  items: null,
  failed: false,
  failure: null,
  answered: false,
});

/** `operation` names the read in the developer's log, such as "Loading the history". */
export function useLiveList<T>(
  subscribe: SubscribeToList<T>,
  operation: string,
): RetryableLiveList<T> {
  const [state, setState] = useState<State<T>>(loading);
  const [attempt, setAttempt] = useState(0);
  // Read by retry, which keeps one identity, instead of the state it would otherwise depend on.
  const failed = useRef(false);

  useEffect(() => {
    /** Known without an answer to this read: shown only with a failure, never as the list. */
    let known: T[] | null = null;
    return subscribe(
      (items, news, more) => {
        if (news === "unread") {
          // An empty list nobody read would be a guess.
          const unread = items.length > 0 ? items : null;
          known = unread;
          setState((current) => (current.failed ? { ...current, items: unread } : current));
          return;
        }
        failed.current = false;
        setState({
          items,
          failed: false,
          failure: null,
          answered: news !== "beforeAnswer",
          ...(more && { more }),
        });
      },
      (error: unknown) => {
        const failure = reportStoreFailure(operation, error);
        failed.current = true;
        const unread = known;
        setState((current) => ({
          ...current,
          items: current.items ?? unread,
          failed: true,
          failure,
          answered: false,
        }));
      },
    );
  }, [subscribe, operation, attempt]);

  const retry = useCallback(() => {
    if (!failed.current) return;
    failed.current = false;
    setState(loading());
    setAttempt((current) => current + 1);
  }, []);

  // The same object until the list changes, so callers may depend on it.
  return useMemo(() => ({ ...state, retry }), [state, retry]);
}
