import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import type { User } from "../domain/user";
import { createFakeAuthGateway } from "./fakeAuthGateway";

const CREATED_AT_KEY = "sportime.fakeAuthCreatedAt";

/** The user the fake gateway signs in with as soon as it is subscribed to. */
function signedInUser(): User | null {
  let user: User | null = null;
  const unsubscribe = createFakeAuthGateway().subscribe((next) => {
    user = next;
  });
  unsubscribe();
  return user;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

it("gives the test account the creation time a test set (feature-help D7)", () => {
  localStorage.setItem(CREATED_AT_KEY, "1767225600000");
  expect(signedInUser()?.createdAt).toBe(1767225600000);
});

it("leaves the creation time unknown when no test set one", () => {
  const user = signedInUser();
  expect(user?.id).toBe("e2e-user");
  expect(user).not.toHaveProperty("createdAt");
});

it("reads an empty, blank or broken value as unknown, never as 1970 (R3-002)", () => {
  for (const value of ["", "   ", "\n", "soon", "NaN", "Infinity"]) {
    localStorage.setItem(CREATED_AT_KEY, value);
    const user = signedInUser();
    expect(user?.id, JSON.stringify(value)).toBe("e2e-user");
    expect(user, JSON.stringify(value)).not.toHaveProperty("createdAt");
  }
});
