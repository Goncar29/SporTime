import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

interface Dependencies {
  persistence?: unknown[];
  popupRedirectResolver?: unknown;
}

const firebase = vi.hoisted(() => ({
  initializeAuth: vi.fn((_app: unknown, _deps: unknown): object => ({ created: true })),
  getAuth: vi.fn((): object => ({ existing: true })),
  /**
   * The SDK's browser build, the one the app ships. Tests resolve "firebase/auth" to its Node
   * build, where Google's sign-in is a stub rather than the resolver class.
   */
  async browserBuild(): Promise<typeof import("firebase/auth")> {
    const { createRequire } = await import("node:module");
    const { pathToFileURL } = await import("node:url");
    const fromFirebase = createRequire(
      createRequire(import.meta.url).resolve("firebase/package.json"),
    );
    const authPackage = pathToFileURL(fromFirebase.resolve("@firebase/auth/package.json"));
    return import(/* @vite-ignore */ new URL("dist/esm/index.js", authPackage).href);
  },
}));

vi.mock("firebase/auth", async () => ({
  ...(await firebase.browserBuild()),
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

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

/** The SDK reads a resolver's private start-up flag; it builds one instance per class. */
type ResolverClass = new () => { _shouldInitProactively: boolean };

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
    vi.restoreAllMocks();
  });

  it("always gives Auth Google's sign-in, even when nobody is signed in", async () => {
    const { firebaseAuth, googleSignIn } = await fresh();
    firebaseAuth();
    expect(firebase.initializeAuth).toHaveBeenCalledOnce();
    expect(dependencies().popupRedirectResolver).toBe(googleSignIn);
  });

  it("does not load Google's sign-in frame at start on a phone, unlike the SDK's own", async () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(IPHONE);
    const { googleSignIn } = await fresh();
    const real = await import("firebase/auth");
    expect(
      new (real.browserPopupRedirectResolver as unknown as ResolverClass)()._shouldInitProactively,
    ).toBe(true);
    expect(new (googleSignIn as unknown as ResolverClass)()._shouldInitProactively).toBe(false);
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

  it("gives it the same sign-in when the page comes back from a redirect sign-in", async () => {
    sessionStorage.setItem("firebase:pendingRedirect:key:[DEFAULT]", '"true"');
    const { firebaseAuth, googleSignIn } = await fresh();
    firebaseAuth();
    expect(dependencies().popupRedirectResolver).toBe(googleSignIn);
  });

  it("gives it the same sign-in when someone is known to be signed in", async () => {
    localStorage.setItem("sportime.session", JSON.stringify(signedInUser));
    const { firebaseAuth, googleSignIn } = await fresh();
    firebaseAuth();
    expect(dependencies().popupRedirectResolver).toBe(googleSignIn);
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
