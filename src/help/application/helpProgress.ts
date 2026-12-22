import {
  parseHelpState,
  withNewsSeen,
  withTipDismissed,
  type HelpState,
} from "../domain/helpState";
import { newsForAccount, type NewsEntry } from "../domain/news";
import type { HelpStore } from "./ports";

export function readHelpState(store: HelpStore): HelpState {
  return parseHelpState(store.get());
}

export function isTipDismissed(store: HelpStore, id: string): boolean {
  return readHelpState(store).tips.includes(id);
}

/** Dismisses a tip for good on this device (D3); read again first, so nothing else is lost. */
export function dismissTip(store: HelpStore, id: string): HelpState {
  const next = withTipDismissed(readHelpState(store), id);
  store.set(next);
  return next;
}

/** Marks What's new entries as seen on this device (D4). */
export function markNewsSeen(store: HelpStore, ids: readonly string[]): HelpState {
  const next = withNewsSeen(readHelpState(store), ids);
  store.set(next);
  return next;
}

/**
 * The ids of the What's new entries to show now, of `entries`, in their order (D7): those this
 * device has not seen, for an account created before each one shipped; none while the account's
 * creation time is unknown. Showing them does not mark them: closing does, with `markNewsSeen`.
 * A missing or broken value means nothing seen (D6), and closing writes a sound one, so it shows
 * once. Where storage keeps nothing, nothing is shown, so the sheet never comes back at every start.
 */
export function newsToShow(
  store: HelpStore,
  entries: readonly NewsEntry[],
  accountCreatedAt: number | null,
): string[] {
  const state = readHelpState(store);
  const shown = newsForAccount(entries, state.news, accountCreatedAt).map(({ id }) => id);
  if (shown.length === 0) return [];
  // Written back as read (a broken value as nothing seen), to find out whether it is kept.
  store.set(state);
  return store.get() === null ? [] : shown;
}
