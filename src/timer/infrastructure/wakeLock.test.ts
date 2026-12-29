import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createWakeLockScreenAwake } from "./browserTimerAdapters";

interface FakeSentinel {
  released: boolean;
  release: () => Promise<void>;
}

/** A wake lock whose requests resolve only when the test grants them. */
function fakeWakeLock() {
  const sentinels: FakeSentinel[] = [];
  const pending: (() => void)[] = [];
  const request = vi.fn(
    () =>
      new Promise<FakeSentinel>((resolve) => {
        pending.push(() => {
          const sentinel: FakeSentinel = {
            released: false,
            release: () => {
              sentinel.released = true;
              return Promise.resolve();
            },
          };
          sentinels.push(sentinel);
          resolve(sentinel);
        });
      }),
  );
  return {
    wakeLock: { request },
    sentinels,
    async grantAll() {
      pending.splice(0).forEach((grant) => {
        grant();
      });
      // Let the adapter's awaits after each grant run.
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
    held: () => sentinels.filter(({ released }) => !released).length,
  };
}

/** A page that can be hidden and shown again. */
function fakePage() {
  const listeners: (() => void)[] = [];
  return {
    document: {
      visibilityState: "visible",
      addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
    },
    show() {
      listeners.forEach((listener) => {
        listener();
      });
    },
  };
}

describe("createWakeLockScreenAwake", () => {
  let lock: ReturnType<typeof fakeWakeLock>;
  let page: ReturnType<typeof fakePage>;
  beforeEach(() => {
    lock = fakeWakeLock();
    page = fakePage();
    vi.stubGlobal("document", page.document);
    vi.stubGlobal("navigator", { wakeLock: lock.wakeLock });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("holds the screen while acquired and lets it go on release", async () => {
    const screen = createWakeLockScreenAwake();
    screen.acquire();
    await lock.grantAll();
    expect(lock.held()).toBe(1);
    screen.release();
    expect(lock.held()).toBe(0);
  });

  it("lets go of a lock granted after the workout already released it", async () => {
    const screen = createWakeLockScreenAwake();
    screen.acquire();
    screen.release();
    await lock.grantAll();
    expect(lock.sentinels).toHaveLength(1);
    expect(lock.held()).toBe(0);
  });

  it("never leaves the screen awake after a quick pause and resume", async () => {
    const screen = createWakeLockScreenAwake();
    screen.acquire();
    screen.release();
    screen.acquire();
    await lock.grantAll();
    expect(lock.held()).toBe(1);
    screen.release();
    expect(lock.held()).toBe(0);
  });

  it("holds the screen while anyone still wants it: a rest over, in a training that goes on (gym-mode S9)", async () => {
    const screen = createWakeLockScreenAwake();
    // The training, then two rests of it.
    screen.acquire();
    await lock.grantAll();
    for (let rest = 1; rest <= 2; rest += 1) {
      screen.acquire();
      await lock.grantAll();
      screen.release();
      expect(lock.held()).toBe(1);
    }
    screen.release();
    expect(lock.held()).toBe(0);
  });

  it("takes it again on return until the last one lets go (gym-mode S9)", async () => {
    const screen = createWakeLockScreenAwake();
    screen.acquire();
    screen.acquire();
    await lock.grantAll();
    screen.release();
    // The browser drops it when the page is hidden.
    await lock.sentinels[0]!.release();
    page.show();
    await lock.grantAll();
    expect(lock.held()).toBe(1);
    screen.release();
    expect(lock.held()).toBe(0);
    page.show();
    await lock.grantAll();
    expect(lock.held()).toBe(0);
  });

  it("asks again with the next rest when the device took it away, as when the battery is low (gym-mode S9)", async () => {
    const screen = createWakeLockScreenAwake();
    screen.acquire();
    await lock.grantAll();
    await lock.sentinels[0]!.release();
    screen.acquire();
    await lock.grantAll();
    expect(lock.held()).toBe(1);
  });

  it("breaks nothing where it is refused or not supported (gym-mode S9)", async () => {
    const refused = createWakeLockScreenAwake();
    lock.wakeLock.request.mockRejectedValue(new Error("NotAllowedError"));
    refused.acquire();
    refused.acquire();
    refused.release();
    await lock.grantAll();
    refused.release();
    vi.stubGlobal("navigator", {});
    const unsupported = createWakeLockScreenAwake();
    unsupported.acquire();
    page.show();
    await lock.grantAll();
    unsupported.release();
    expect(lock.held()).toBe(0);
  });
});
