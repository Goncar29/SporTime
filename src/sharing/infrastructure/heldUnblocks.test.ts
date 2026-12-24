import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { device } from "../../history/infrastructure/testing/deviceFirestore";
import { createInboxReceiver } from "../application/receiveInbox";
import type { InboxCopy } from "../application/ports";
import type { BlockedSender } from "../domain/blockedSender";
import { createLocalStorageBlockedOutbox } from "./blockedOutboxStores";
import { createFirestoreBlockedSenders } from "./firestoreBlockedSenders";

/**
 * An unblock that waited on this device never undoes a newer block, as far as the device can tell,
 * and in doubt the person stays blocked (silent-data-loss D4). What is common to every held
 * removal is in src/app/heldRemovals.test.ts.
 */
vi.mock(
  "firebase/firestore",
  async () =>
    (await import("../../history/infrastructure/testing/deviceFirestore")).firestoreModule,
);

const PATH = "users/u1/blocked/bob";
const REMOVAL = "sportime.outbox.blockedRemovals#bob.u1";
const BOB: BlockedSender = { uid: "bob", name: "Bob", email: "bob@example.com" };
const stored = { name: "Bob", email: "bob@example.com" };
const renamed = { name: "Bobby", email: "bob@example.com" };

const settle = async () => {
  for (let round = 0; round < 12; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

/** A tab of the app: what the Blocked screen lists, and who the inbox's reader takes as blocked. */
function openTab(whenReady: () => Promise<boolean> = device.whenStarted) {
  const outbox = createLocalStorageBlockedOutbox("u1");
  const blocked = createFirestoreBlockedSenders({} as never, "u1", {
    ...outbox,
    whenReady,
    // Or a page closed here would ask the server again by itself, in a later test.
    wait: () => new Promise(() => undefined),
  });
  let list: string[] | null = null;
  let received: string[] | null = null;
  const names = (items: BlockedSender[]) => items.map(({ name }) => name);
  const fail = () => undefined;
  blocked.subscribe((items) => {
    list = names(items);
  }, fail);
  blocked.subscribeAnswered((items) => {
    received = names(items);
  }, fail);
  return { blocked, outbox, list: () => list, received: () => received };
}
const held = () =>
  Object.keys(localStorage).filter((name) => name.startsWith("sportime.outbox.blocked"));
function gate() {
  let open: () => void = () => undefined;
  const ready = new Promise<boolean>((resolve) => {
    open = () => {
      resolve(true);
    };
  });
  return { whenReady: () => ready, open };
}

/** Bob is blocked, and is unblocked on a page closed before Firestore could take it. */
async function unblockedAndClosed({ knownHere = true } = {}) {
  device.serverSets(PATH, stored);
  const { whenReady } = gate();
  if (!knownHere) device.reload({ stalled: true });
  const tab = openTab(whenReady);
  await settle();
  void tab.blocked.unblock("bob");
  await settle();
  expect(device.taken()).toEqual([]);
  expect(held()).toEqual([REMOVAL]);
}
const reopen = (whenReady?: () => Promise<boolean>) => {
  device.reload();
  return openTab(whenReady);
};

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  device.reset();
  errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("an unblock held since before Firestore could take it", () => {
  it("undoes the block it was made for, known here or not", async () => {
    for (const knownHere of [true, false]) {
      device.reset();
      await unblockedAndClosed({ knownHere });
      const { list } = reopen();
      await settle();
      expect(device.taken()).toEqual([`-${PATH}`]);
      expect(list()).toEqual([]);
      expect(held()).toEqual([]);
    }
  });

  it("leaves a newer block made on another device, told by its name, and shows it", async () => {
    await unblockedAndClosed();
    device.serverSets(PATH, null);
    device.serverSets(PATH, renamed);
    const { list, received } = reopen();
    await settle();
    expect(device.taken()).toEqual([]);
    expect(device.stored(PATH)).toEqual(renamed);
    expect(list()).toEqual(["Bobby"]);
    expect(received()).toEqual(["Bobby"]);
    expect(held()).toEqual([]);
  });

  it("is not sent when another device already unblocked them, so it undoes no later block", async () => {
    await unblockedAndClosed();
    device.serverSets(PATH, null);
    const { list } = reopen();
    await settle();
    expect(device.taken()).toEqual([]);
    expect(list()).toEqual([]);
    expect(held()).toEqual([]);
    device.serverSets(PATH, stored);
    await settle();
    expect(list()).toEqual(["Bob"]);
    expect(device.stored(PATH)).toEqual(stored);
  });

  it("is checked too when it waited on the page still open", async () => {
    device.serverSets(PATH, stored);
    const { whenReady, open } = gate();
    const { blocked, list } = openTab(whenReady);
    await settle();
    void blocked.unblock("bob");
    device.goOffline();
    device.serverSets(PATH, renamed);
    device.goOnline();
    await settle();
    open();
    await settle();
    expect(device.taken()).toEqual([]);
    expect(list()).toEqual(["Bobby"]);
  });

  it("unblocked twice while held, still undoes only the block it was made for", async () => {
    await unblockedAndClosed();
    const { whenReady } = gate();
    device.reload({ stalled: true });
    void openTab(whenReady).blocked.unblock("bob");
    await settle();
    device.serverSets(PATH, renamed);
    reopen();
    await settle();
    expect(device.stored(PATH)).toEqual(renamed);
  });

  it("waits here while the server cannot be asked, then is made as soon as it answers", async () => {
    await unblockedAndClosed();
    device.goOffline();
    const { blocked, list } = reopen();
    await settle();
    await expect(blocked.flushNow()).resolves.toBe(1);
    expect(list()).toEqual([]);
    expect(held()).toHaveLength(1);
    expect(errors).toHaveBeenCalledWith("A pending write could not be stored", expect.anything());
    device.goOnline();
    await settle();
    expect(device.taken()).toEqual([`-${PATH}`]);
    expect(held()).toEqual([]);
  });

  it("is made once the connection is back though nobody reads the inbox", async () => {
    await unblockedAndClosed();
    device.goOffline();
    device.reload();
    let back: () => void = () => undefined;
    let online = false;
    const blocked = createFirestoreBlockedSenders({} as never, "u1", {
      ...createLocalStorageBlockedOutbox("u1"),
      whenReady: device.whenStarted,
      connectivity: {
        isOnline: () => online,
        whenOnline: () =>
          new Promise<void>((resolve) => {
            back = resolve;
          }),
      },
    });
    await settle();
    await expect(blocked.flushNow()).resolves.toBe(1);
    online = true;
    device.goOnline();
    back();
    await settle();
    expect(device.taken()).toEqual([`-${PATH}`]);
    expect(held()).toEqual([]);
  });

  it("holds up no block made while the server is being asked", async () => {
    await unblockedAndClosed();
    device.holdServerReads();
    const { blocked, list } = reopen();
    await settle();
    await expect(
      blocked.block({ uid: "eve", name: "Eve", email: "eve@example.com" }),
    ).resolves.toBeUndefined();
    await settle();
    expect(device.taken()).toEqual(["users/u1/blocked/eve"]);
    expect(list()).toEqual(["Eve"]);
    expect(held()).toEqual([REMOVAL]);
    expect(device.answerServerReads()).toBe(1);
    await settle();
    expect(device.taken()).toEqual(["users/u1/blocked/eve", `-${PATH}`]);
  });

  it("is asked about again when another unblock took its place, however alike", async () => {
    for (const was of [stored, renamed]) {
      device.reset();
      localStorage.clear();
      await unblockedAndClosed();
      device.holdServerReads();
      let ready: Promise<boolean> | null = null;
      const { blocked, outbox } = reopen(() => ready ?? device.whenStarted());
      await settle();
      let open: (value: boolean) => void = () => undefined;
      ready = new Promise((resolve) => {
        open = resolve;
      });
      // The first answer finds a block (equal unblocks), or is not used yet (one of another block).
      if (was === stored) outbox.removals.remove?.("bob");
      expect(device.answerServerReads()).toBe(1);
      await settle();
      device.serverSets(PATH, { name: "Robert", email: "bob@example.com" });
      outbox.removals.put?.({ id: "bob", draft: { id: "bob", removed: true, was } });
      open(true);
      await blocked.flushNow();
      await settle();
      expect(device.taken()).toEqual([]);
      expect(device.stored(PATH)?.name).toBe("Robert");
      expect(held()).toEqual([]);
    }
  });

  it("gives way to a block made here while it waits", async () => {
    await unblockedAndClosed();
    device.goOffline();
    const { blocked, list } = reopen();
    await settle();
    void blocked.block(BOB);
    await settle();
    device.goOnline();
    await settle();
    expect(device.taken()).toEqual([PATH]);
    expect(device.stored(PATH)).toEqual(stored);
    expect(list()).toEqual(["Bob"]);
    expect(held()).toEqual([]);
  });

  it("gives way to a block made in any tab while the server is being asked, whatever it answers", async () => {
    for (const there of [stored, renamed, null]) {
      for (const elsewhere of [false, true]) {
        device.reset();
        await unblockedAndClosed();
        device.serverSets(PATH, there);
        device.holdServerReads();
        const asking = reopen();
        await settle();
        const blocking = elsewhere ? openTab() : asking;
        void blocking.blocked.block(BOB);
        // The browser tells the other tab that the unblock is no longer held.
        window.dispatchEvent(new StorageEvent("storage", { key: REMOVAL }));
        await settle();
        expect(device.answerServerReads()).toBeGreaterThan(0);
        await settle();
        expect(device.taken()).toEqual(expect.not.arrayContaining([`-${PATH}`]));
        expect(device.stored(PATH)).toEqual(stored);
        expect([asking.list(), blocking.list()]).toEqual([["Bob"], ["Bob"]]);
        expect(held()).toEqual([]);
      }
    }
  });

  it("made with the account ready, goes to Firestore at once, offline too, as ever", async () => {
    device.serverSets(PATH, stored);
    const { blocked, list } = openTab();
    await settle();
    device.goOffline();
    void blocked.unblock("bob");
    await settle();
    expect(held()).toEqual([]);
    expect(list()).toEqual([]);
    device.goOnline();
    await settle();
    expect(device.taken()).toEqual([`-${PATH}`]);
  });
});

describe("what is received from the inbox meanwhile", () => {
  it("nothing from someone whose unblock is only held here, until Firestore has it", async () => {
    device.serverSets(PATH, stored);
    const { whenReady, open } = gate();
    const { blocked, list, received } = openTab(whenReady);
    const copies = (id: string): InboxCopy[] => [
      { id, data: { fromUid: "bob", fromName: "Bob", fromEmail: "bob@example.com" } },
    ];
    let deliver: (items: InboxCopy[]) => void = () => undefined;
    const removed: string[] = [];
    const unopened: string[][] = [];
    createInboxReceiver({
      inbox: {
        subscribe(onCopies) {
          deliver = onCopies;
          return () => undefined;
        },
        remove(id) {
          removed.push(id);
          return Promise.resolve();
        },
      },
      routines: { receive: () => Promise.resolve() },
      blocked,
    }).start((items) => unopened.push(items.map(({ id }) => id)));
    await settle();
    void blocked.unblock("bob");
    await settle();
    expect(list()).toEqual([]);
    expect(received()).toEqual(["Bob"]);
    deliver(copies("while-held"));
    expect(removed).toEqual(["while-held"]);

    open();
    await settle();
    expect(received()).toEqual([]);
    deliver(copies("after"));
    await settle();
    // No longer thrown away: this one cannot be opened, so it is shown with who sent it.
    expect(removed).toEqual(["while-held"]);
    expect(unopened.at(-1)).toEqual(["after"]);
  });
});
