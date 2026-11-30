import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SubscribeToNewest } from "../application/liveList";
import { reportStoreFailure } from "./storeFailure";
import type { LiveList } from "./useLiveList";

/** How many items a long list shows at first, and how many more each Show more adds (T38). */
export const PAGE_SIZE = 20;

export interface NewestList<T> extends LiveList<T> {
  /** Whether older items are left to show. */
  hasMore: boolean;
  /**
   * Shows up to a page more. Until the bigger read answers, what is shown stays; pressing it again
   * meanwhile, or when nothing is left, does nothing.
   */
  showMore: () => void;
}

interface Shown<T> extends LiveList<T> {
  hasMore: boolean;
}

/**
 * Whether `item`, missing from `list`, may only have moved past the newest shown, pushed by newer
 * ones, rather than been deleted: older items are left, and it is no newer than the oldest shown.
 */
export function mayBeOlder<T extends { createdAt: number }>(
  list: Pick<NewestList<T>, "items" | "hasMore">,
  item: T,
): boolean {
  const oldest = list.items?.at(-1);
  return list.hasMore && oldest !== undefined && item.createdAt <= oldest.createdAt;
}

const loading = <T>(): Shown<T> => ({ items: null, failed: false, failure: null, hasMore: false });

/** One live read of the newest `count`, and what it last answered (one item more than shown). */
interface Read<T> {
  subscribe: SubscribeToNewest<T>;
  count: number;
  latest: T[] | null;
  /** Called on every answer; repointed when a bigger read takes it over. */
  onAnswer: () => void;
  stop: () => void;
}

const shown = <T>(items: T[], count: number): Shown<T> => ({
  items: items.slice(0, count),
  failed: false,
  failure: null,
  hasMore: items.length > count,
});

/**
 * A list read newest first a page at a time (T38): it reads one item more than it shows, so it
 * knows whether to offer more without another read. Live like useLiveList: changes, deletions that
 * bring older items into view, and writes this device still holds show as they happen.
 * `operation` names the read in the developer's log, such as "Loading saved workouts".
 */
export function useNewestList<T>(
  subscribe: SubscribeToNewest<T>,
  operation: string,
  pageSize = PAGE_SIZE,
): NewestList<T> {
  const [wanted, setWanted] = useState(pageSize);
  const [state, setState] = useState<Shown<T>>(loading);
  // Read by showMore, which keeps one identity: how many the last answer was for, and whether more
  // were left then.
  const answered = useRef({ count: 0, hasMore: false });
  // Show more hands the read for fewer to the bigger one, which keeps it until it catches up (T40):
  // before Firestore answers it, the bigger read may only report the saves this device still holds,
  // which would hide what was shown and the Show more button.
  const growing = useRef(false);
  const handedOver = useRef<Read<T> | null>(null);

  useEffect(() => {
    let earlier = handedOver.current;
    handedOver.current = null;
    if (earlier && earlier.subscribe !== subscribe) {
      earlier.stop();
      earlier = null;
    }
    const read: Read<T> = {
      subscribe,
      count: wanted,
      latest: null,
      onAnswer: () => undefined,
      stop: () => undefined,
    };
    // Shows the bigger read once it has at least as many as the one for fewer; until then, the
    // one for fewer, still live.
    const update = () => {
      if (earlier) {
        if (read.latest === null || read.latest.length < (earlier.latest?.length ?? 0)) {
          if (earlier.latest) setState(shown(earlier.latest, earlier.count));
          return;
        }
        earlier.stop();
        earlier = null;
      }
      if (read.latest === null) return;
      answered.current = { count: wanted, hasMore: read.latest.length > wanted };
      setState(shown(read.latest, wanted));
    };
    read.onAnswer = update;
    if (earlier) earlier.onAnswer = update;
    let stopped = false;
    const stop = subscribe(
      (items) => {
        read.latest = items;
        read.onAnswer();
      },
      (error: unknown) => {
        const failure = reportStoreFailure(operation, error);
        setState((current) => ({ ...current, failed: true, failure }));
      },
      wanted + 1,
    );
    read.stop = () => {
      if (stopped) return;
      stopped = true;
      stop();
    };
    return () => {
      earlier?.stop();
      if (growing.current && read.latest !== null) {
        read.onAnswer = () => undefined;
        handedOver.current = read;
      } else read.stop();
      growing.current = false;
    };
  }, [subscribe, operation, wanted]);

  // Stops a read handed over to a bigger one that never started.
  useEffect(
    () => () => {
      handedOver.current?.stop();
      handedOver.current = null;
    },
    [],
  );

  const showMore = useCallback(() => {
    setWanted((current) => {
      if (answered.current.count !== current || !answered.current.hasMore) return current;
      growing.current = true;
      return current + pageSize;
    });
  }, [pageSize]);

  // The same object until the list changes, so callers may depend on it.
  return useMemo(() => ({ ...state, showMore }), [state, showMore]);
}
