import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

interface Dependencies {
  persistence?: unknown[];
  popupRedirectResolver?: unknown;
}

const firebase = vi.hoisted(() => ({
  initializeAuth: vi.fn((_app: unknown, _deps: unknown): object => ({ created: true })),
  getAuth: vi.fn((): object => ({ existing: true })),
}));

vi.mock("firebase/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase/auth")>()),
  initializeAuth: firebase.initializeAuth,
  getAuth: firebase.getAuth,
}));

vi.mock("../../shared/firebase/firebaseApp", () => ({ firebaseApp: () => ({}) }));

/** A fresh module per test, since the instance lives for the whole page load. */
async function fresh() {
  vi.resetModules();
  return import("./firebaseAuth");
}

const dependencies = () => firebase.initializeAuth.mock.calls[0]?.[1] as Dependencies;

const signedInUser = { id: "u1", name: "Ana", email: "ana@example.com", photoUrl: null };

describe("firebaseAuth", () => {
  beforeEach(() => {
    firebase.initializeAuth.mockClear();
    firebase.getAuth.mockClear();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("does not set up Google's sign-in frame when nobody is signed in", async () => {
    const { firebaseAuth } = await fresh();
    firebaseAuth();
    expect(firebase.initializeAuth).toHaveBeenCalledOnce();
    expect(dependencies().popupRedirectResolver).toBeUndefined();
  });

  it("keeps the session on the device as before (IndexedDB, then local, then session storage)", async () => {
    const { firebaseAuth } = await fresh();
    const real = await import("firebase/auth");
    firebaseAuth();
    expect(dependencies().persistence).toEqual([
      real.indexedDBLocalPersistence,
      real.browserLocalPersistence,
      real.browserSessionPersistence,
    ]);
  });

  it("sets it up when the page comes back from a redirect sign-in", async () => {
    sessionStorage.setItem("firebase:pendingRedirect:key:[DEFAULT]", '"true"');
    const { firebaseAuth } = await fresh();
    firebaseAuth();
    expect(dependencies().popupRedirectResolver).toBeDefined();
  });

  it("sets it up when someone is known to be signed in, as before", async () => {
    localStorage.setItem("sportime.session", JSON.stringify(signedInUser));
    const { firebaseAuth } = await fresh();
    firebaseAuth();
    expect(dependencies().popupRedirectResolver).toBeDefined();
  });

  it("creates Auth once for the whole page", async () => {
    const { firebaseAuth } = await fresh();
    expect(firebaseAuth()).toBe(firebaseAuth());
    expect(firebase.initializeAuth).toHaveBeenCalledOnce();
  });

  it("uses the Auth already set up elsewhere instead of failing", async () => {
    firebase.initializeAuth.mockImplementationOnce(() => {
      throw Object.assign(new Error("already"), { code: "auth/already-initialized" });
    });
    const { firebaseAuth } = await fresh();
    expect(firebaseAuth()).toEqual({ existing: true });
  });
});
