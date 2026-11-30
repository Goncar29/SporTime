import { initializeApp } from "firebase/app";
import { connectAuthEmulator, GoogleAuthProvider, signInWithCredential } from "firebase/auth";
import { firebaseAuth } from "../../auth/infrastructure/firebaseAuth";

declare global {
  interface Window {
    signInForTest(name: string): Promise<unknown>;
    currentUidForTest(): string | null;
  }
}

/**
 * Browser tests only: runs the real adapters against the local emulators and a
 * `demo-` project, which cannot reach real data. Never part of a production build.
 */
export function connectToEmulators(): void {
  // Becomes the app's default app, so firebaseApp() hands it out from now on.
  initializeApp({
    apiKey: "demo-key",
    authDomain: "localhost",
    projectId: "demo-sportime",
    appId: "demo-app",
  });
  // The same Auth the app uses, so these tests run its real start-up.
  const auth = firebaseAuth();
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });

  window.signInForTest = (name) =>
    signInWithCredential(
      auth,
      GoogleAuthProvider.credential(
        JSON.stringify({ sub: name, name, email: `${name}@example.com`, email_verified: true }),
      ),
    );
  window.currentUidForTest = () => auth.currentUser?.uid ?? null;
}
