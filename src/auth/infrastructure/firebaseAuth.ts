import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
  type PopupRedirectResolver,
} from "firebase/auth";
import { firebaseApp } from "../../shared/firebase/firebaseApp";

/** Set by the app just before it leaves for a redirect sign-in, and cleared once its result is read. */
const REDIRECT_SIGN_IN_KEY = "sportime.redirectSignIn";
/** Firebase's own mark, a private detail kept as a second signal (it also covers re-confirmations). */
const FIREBASE_PENDING_REDIRECT_PREFIX = "firebase:pendingRedirect:";

export function markRedirectSignIn(pending: boolean) {
  try {
    if (pending) sessionStorage.setItem(REDIRECT_SIGN_IN_KEY, "true");
    else sessionStorage.removeItem(REDIRECT_SIGN_IN_KEY);
  } catch {
    // Without storage Firebase cannot redirect either.
  }
}

/** True when this page load is coming back from a redirect sign-in that Firebase still has to finish. */
export function firebaseRedirectPending(): boolean {
  try {
    return (
      sessionStorage.getItem(REDIRECT_SIGN_IN_KEY) !== null ||
      Object.keys(sessionStorage).some((key) => key.startsWith(FIREBASE_PENDING_REDIRECT_PREFIX))
    );
  } catch {
    return false;
  }
}

/**
 * Google's popup and redirect sign-in, set up only on first use. On phones and Safari the SDK's
 * own resolver loads Google's frame (/__/auth/iframe.js) as soon as Auth starts, which blocks the
 * landing page; this one reports `_shouldInitProactively` false (the SDK's private start-up flag),
 * so the frame loads when a popup, a redirect or a pending redirect's result needs it, as the SDK
 * already does on desktop Chrome. Auth always gets it: a redirect stores the user through it
 * (a re-confirmation by redirect fails without it). The SDK keeps one instance per class, so the
 * calls that pass it explicitly use that same instance.
 *
 * Outside the browser build (Node, tests) the SDK exports a stub instead of a class; it is kept.
 */
export const googleSignIn: PopupRedirectResolver = withFrameOnFirstUse(
  browserPopupRedirectResolver,
);

function withFrameOnFirstUse(resolver: PopupRedirectResolver): PopupRedirectResolver {
  if (typeof resolver !== "function") return resolver;
  const SdkResolver = resolver as unknown as new () => object;
  class GoogleSignInOnFirstUse extends SdkResolver {
    get _shouldInitProactively() {
      return false;
    }
  }
  return GoogleSignInOnFirstUse as unknown as PopupRedirectResolver;
}

let auth: Auth | undefined;
let redirectPendingAtStart = false;

/**
 * Whether a redirect was on its way back when Auth started. Read once, before Firebase's own
 * start-up removes its mark (a re-confirmation sets no mark of the app's own).
 */
export function redirectWasPendingAtStart(): boolean {
  firebaseAuth();
  return redirectPendingAtStart;
}

/**
 * The one Auth for the page, with the same persistence as getAuth and Google's sign-in set up
 * on first use (see googleSignIn).
 */
export function firebaseAuth(): Auth {
  if (auth) return auth;
  const app = firebaseApp();
  redirectPendingAtStart = firebaseRedirectPending();
  try {
    auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
      popupRedirectResolver: googleSignIn,
    });
  } catch {
    // Already set up elsewhere (the emulator connection): use that one.
    auth = getAuth(app);
  }
  return auth;
}
