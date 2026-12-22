import type { AuthGateway } from "../application/ports";
import type { User } from "../domain/user";

const KEY = "sportime.fakeAuth";
/**
 * When the test account was created, in milliseconds (feature-help D7); a test sets it before the
 * app loads. Without it, or with an empty or blank value, the creation time is unknown, so no What's
 * new shows over a test, whatever date its clock is pinned to.
 */
const CREATED_AT_KEY = "sportime.fakeAuthCreatedAt";

const TEST_USER: User = {
  id: "e2e-user",
  name: "Test Athlete",
  email: "athlete@example.com",
  photoUrl: null,
};

/** End-to-end tests only: Google's sign-in page cannot be automated. Never part of a production build. */
export function createFakeAuthGateway(): AuthGateway {
  const listeners = new Set<(user: User | null) => void>();
  // Number("") and Number("  ") are 0, which would be 1970: an empty value is unknown too.
  const stored = localStorage.getItem(CREATED_AT_KEY)?.trim() ?? "";
  const createdAt = stored === "" ? Number.NaN : Number(stored);
  const user: User = Number.isFinite(createdAt) ? { ...TEST_USER, createdAt } : TEST_USER;
  const current = () => (localStorage.getItem(KEY) === "signed-out" ? null : user);
  const update = (state: string) => {
    localStorage.setItem(KEY, state);
    listeners.forEach((listener) => {
      listener(current());
    });
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(current());
      return () => listeners.delete(listener);
    },
    signIn: () => {
      update("signed-in");
      return Promise.resolve();
    },
    signOut: () => {
      update("signed-out");
      return Promise.resolve();
    },
    completePendingSignIn: () => Promise.resolve(),
  };
}
