import {
  parseHelpState,
  withNewsSeen,
  withTipDismissed,
  type HelpState,
} from "../domain/helpState";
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
