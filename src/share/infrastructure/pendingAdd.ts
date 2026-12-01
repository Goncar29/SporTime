import type { PendingAdd } from "../application/ports";
import { readAddLink } from "../domain/addLink";

const KEY = "sportime.pendingAdd";

/**
 * Run at start, before signing in: keeps an add link's email for this tab, where it outlives a
 * sign-in that leaves the page, and takes it off the address, so a reload or a bookmark does not
 * offer it again.
 */
export function capturePendingAdd(): void {
  const link = readAddLink(window.location.href);
  if (!link) return;
  if (link.email !== null) {
    try {
      sessionStorage.setItem(KEY, link.email);
    } catch {
      // Storage refused: the link is still read below, but cannot wait for a sign-in.
    }
  }
  window.history.replaceState(window.history.state, "", link.cleaned);
}

/** The add link kept by `capturePendingAdd`. */
export function sessionPendingAdd(): PendingAdd {
  return {
    read() {
      try {
        return sessionStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    clear() {
      try {
        sessionStorage.removeItem(KEY);
      } catch {
        // Nothing kept to forget.
      }
    },
  };
}
