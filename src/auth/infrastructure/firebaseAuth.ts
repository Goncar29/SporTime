import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from "firebase/auth";
import { firebaseApp } from "../../shared/firebase/firebaseApp";
import { localStorageSessionStore } from "./localStorageSessionStore";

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

/** Google's popup and redirect sign-in; each call that needs it passes it explicitly. */
export const googleSignIn = browserPopupRedirectResolver;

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
 * The one Auth for the page. On phones and Safari, Auth set up with Google's sign-in loads
 * Google's frame (/__/auth/iframe.js) at once, which blocks the landing page. So a signed-out
 * page leaves it out and loads it only when the user taps sign in. A page coming back from a
 * redirect, or with someone signed in, keeps it as before: Firebase may need it to restore the
 * session (a re-confirmation left half done marks the stored user for it).
 */
export function firebaseAuth(): Auth {
  if (auth) return auth;
  const app = firebaseApp();
  redirectPendingAtStart = firebaseRedirectPending();
  const needsGoogleNow = redirectPendingAtStart || localStorageSessionStore.get() !== null;
  try {
    auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
      ...(needsGoogleNow ? { popupRedirectResolver: googleSignIn } : {}),
    });
  } catch {
    // Already set up elsewhere (the emulator connection): use that one.
    auth = getAuth(app);
  }
  return auth;
}
