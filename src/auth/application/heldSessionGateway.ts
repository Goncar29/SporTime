import type { AuthGateway } from "./ports";

/** Whether another tab is ending this account's session here: signing out, deleting it, or a change lost to that. */
export interface EndingElsewhere {
  active: () => boolean;
  /** Calls `listener` when that may have changed. Returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
}

/**
 * The provider tells every tab about a sign-out on its own, apart from the app's signal, and can
 * be first. Showing sign-in then would unmount the app before it explains a change lost to that
 * sign-out, while the app reloads to sign-in by itself anyway. So a sign-out is held while another
 * tab ends the session, and reported if that ends without the reload. Only the local screen
 * waits: cloud data is enforced by security rules.
 */
export function holdWhileEndingElsewhere(inner: AuthGateway, ending: EndingElsewhere): AuthGateway {
  return {
    ...inner,
    subscribe(listener) {
      let held = false;
      const stopEnding = ending.subscribe(() => {
        if (!held || ending.active()) return;
        held = false;
        listener(null);
      });
      const stopInner = inner.subscribe((user) => {
        held = !user && ending.active();
        if (!held) listener(user);
      });
      return () => {
        stopInner();
        stopEnding();
      };
    },
  };
}
