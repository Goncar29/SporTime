/**
 * What a list told is when it is no answer to its read, so others may be missing. Whoever passes
 * a list on passes this on too.
 *
 * - "unread": the read failed, and until a new one answers these are only the items last known
 *   here with those this device holds. Nobody shows it as the whole list.
 * - "beforeAnswer": the read has not answered yet, and these are only the items this device holds.
 *   It is shown as the list, as one told without news is, but it cannot be counted on to be whole.
 *   Only the history says it (silent-data-loss T2b); the other lists tell the same without news.
 */
export type ListNews = "unread" | "beforeAnswer";

/**
 * What a list tells. `more` says that a read which asks only for the newest items left older ones
 * out, though fewer than it asked for are told: some it read are being removed here, and are not
 * told (durable-removals S3). Never said otherwise, as then their number tells.
 */
export type OnListData<T> = (items: T[], news?: ListNews, more?: true) => void;

/** Reports the current items right away when known, then every change. Returns the unsubscribe function. */
export type SubscribeToList<T> = (
  onData: OnListData<T>,
  onError: (error: Error) => void,
) => () => void;

/**
 * A list read newest first that can be read only in part (T38): given `newest`, it reports at
 * most that many of the stored items, plus any this device holds that are not stored yet; without
 * it, every item, as a SubscribeToList does.
 */
export type SubscribeToNewest<T> = (
  onData: OnListData<T>,
  onError: (error: Error) => void,
  newest?: number,
) => () => void;
