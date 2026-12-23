/**
 * What a list told is when it is no answer to its read: the read failed, and until a new one
 * answers these are only the items last known here with those this device holds, so others may be
 * missing. Whoever passes a list on passes this on too, and nobody shows it as the whole list.
 */
export type ListNews = "unread";

/** Reports the current items right away when known, then every change. Returns the unsubscribe function. */
export type SubscribeToList<T> = (
  onData: (items: T[], news?: ListNews) => void,
  onError: (error: Error) => void,
) => () => void;

/**
 * A list read newest first that can be read only in part (T38): given `newest`, it reports at
 * most that many of the stored items, plus any this device holds that are not stored yet; without
 * it, every item, as a SubscribeToList does.
 */
export type SubscribeToNewest<T> = (
  onData: (items: T[], news?: ListNews) => void,
  onError: (error: Error) => void,
  newest?: number,
) => () => void;
