import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createLocalAccountData } from "../account/infrastructure/localAccountData";
import { createSignOutSignal } from "../account/infrastructure/signOutSignal";
import {
  bodyOutboxKey,
  bodyRemovalsKey,
  createLocalStorageBodyOutbox,
} from "../body/infrastructure/bodyOutboxStores";
import { createFirestoreBodyLog } from "../body/infrastructure/firestoreBodyLog";
import {
  contactOutboxKey,
  contactRemovalsKey,
  createLocalStorageContactOutbox,
} from "../contacts/infrastructure/contactOutboxStores";
import { createFirestoreContactStore } from "../contacts/infrastructure/firestoreContactStore";
import { device } from "../history/infrastructure/testing/deviceFirestore";
import type { SubscribeToList } from "../shared/application/liveList";
import type { HeldWrites } from "../shared/application/outbox";
import { createLocalStorageOutboxStore } from "../shared/infrastructure/localStorageOutboxStore";
import type { RemovableOutbox } from "../shared/infrastructure/localStorageRemovals";
import { blockedOutboxKey } from "../sharing/infrastructure/blockedOutboxKey";
import {
  blockedRemovalsKey,
  createLocalStorageBlockedOutbox,
} from "../sharing/infrastructure/blockedOutboxStores";
import { createFirestoreBlockedSenders } from "../sharing/infrastructure/firestoreBlockedSenders";

/**
 * A contact, a block or a day of My body removed on this device is held like a save until Firestore
 * has it (silent-data-loss S2.2, D3, D4): the real adapters on localStorage, wired as main.tsx does,
 * over a Firestore in memory that keeps nothing of a page whose start-up never ended.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("../history/infrastructure/testing/deviceFirestore")).firestoreModule,
);

const settle = async () => {
  for (let round = 0; round < 12; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

/** Nothing asks the server again by itself, or a page closed here would, in a later test. */
const never = () => new Promise<void>(() => undefined);

/** Another tab is deleting the account, as main.tsx knows from its lock. */
let deleting = false;
const ends = () => ({ ...createSignOutSignal(), beingDeleted: () => deleting });

type WhenReady = () => Promise<boolean>;
interface Opened extends HeldWrites {
  outbox: RemovableOutbox<unknown>;
  remove: () => Promise<void>;
  /** Saves the item again, with values other than the stored ones where it has any. */
  save: () => Promise<void>;
  subscribe: SubscribeToList<object>;
}
interface Feature {
  id: string;
  path: string;
  /** The item as the server has it. */
  stored: Record<string, unknown>;
  /** The item saved again, as this device holds it. */
  held: Record<string, unknown>;
  /** The item saved again, as the server then has it. */
  saved: Record<string, unknown>;
  keys: { saves: string; removals: string };
  open: (whenReady: WhenReady) => Opened;
}

const DAY = "2026-12-09";
const BOB = { uid: "bob", name: "Bob", photo: "", email: "bob@example.com" };
const HEAVIER = { date: DAY, weightG: 81_000 };
const features: Record<string, Feature> = {
  contacts: {
    id: "bob",
    path: "users/u1/contacts/bob",
    stored: BOB,
    held: BOB,
    saved: BOB,
    keys: { saves: contactOutboxKey("u1"), removals: contactRemovalsKey("u1") },
    open(whenReady) {
      const outbox = createLocalStorageContactOutbox("u1", ends());
      const contacts = createFirestoreContactStore({} as never, "u1", { ...outbox, whenReady });
      return {
        ...contacts,
        outbox: outbox as RemovableOutbox<unknown>,
        remove: () => contacts.remove("bob"),
        save: async () => (await contacts.add("bob@example.com")).saved,
      };
    },
  },
  "blocked people": {
    id: "bob",
    path: "users/u1/blocked/bob",
    stored: { name: "Bob", email: "bob@example.com" },
    held: { uid: "bob", name: "Bob", email: "bob@example.com" },
    saved: { name: "Bob", email: "bob@example.com" },
    keys: { saves: blockedOutboxKey("u1"), removals: blockedRemovalsKey("u1") },
    open(whenReady) {
      const outbox = createLocalStorageBlockedOutbox("u1", ends());
      const blocked = createFirestoreBlockedSenders({} as never, "u1", {
        ...outbox,
        whenReady,
        wait: never,
      });
      return {
        ...blocked,
        outbox: outbox as RemovableOutbox<unknown>,
        remove: () => blocked.unblock("bob"),
        save: () => blocked.block({ uid: "bob", name: "Bob", email: "bob@example.com" }),
      };
    },
  },
  "my body": {
    id: DAY,
    path: `users/u1/bodyLog/${DAY}`,
    stored: { date: DAY, weightG: 80_000 },
    held: HEAVIER,
    saved: { ...HEAVIER, updatedAt: "server time" },
    keys: { saves: bodyOutboxKey("u1"), removals: bodyRemovalsKey("u1") },
    open(whenReady) {
      const outbox = createLocalStorageBodyOutbox("u1", ends());
      const log = createFirestoreBodyLog({} as never, "u1", {
        ...outbox,
        whenReady,
        wait: never,
      });
      return {
        ...log,
        outbox: outbox as RemovableOutbox<unknown>,
        remove: () => log.remove(DAY),
        save: () => log.save(HEAVIER),
      };
    },
  },
};

const onDevice = () =>
  Object.keys(localStorage)
    .filter((name) => name.startsWith("sportime.outbox"))
    .sort((a, b) => (a < b ? -1 : 1));
/** The browser tells the other tabs of a storage change; here they are the same page. */
const tellOtherTabs = (key: string) => {
  window.dispatchEvent(new StorageEvent("storage", { key, newValue: localStorage.getItem(key) }));
};
/** An account not ready until `open`, as before Auth ends its start-up, with Firestore started. */
function gate() {
  let open: () => void = () => undefined;
  const ready = new Promise<boolean>((resolve) => {
    open = () => {
      resolve(true);
    };
  });
  return { whenReady: () => ready, open };
}
/** How a change ended, once it did. */
function outcomeOf(change: Promise<void>) {
  let outcome = "waiting";
  change.then(
    () => (outcome = "done"),
    (error: Error) => (outcome = error.message),
  );
  return () => outcome;
}

beforeEach(() => {
  localStorage.clear();
  deleting = false;
  device.reset();
  device.serverSets("directory/bob@example.com", BOB);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(Object.entries(features))("a removal held here, in %s", (_name, feature) => {
  const { id, path, stored, held, saved, keys } = feature;
  const removalKey = `${keys.removals.replace(".u1", "")}#${id}.u1`;
  const saveKey = `${keys.saves.replace(".u1", "")}#${id}.u1`;

  /** A tab, or the page after a reload, with what its list was last told; null before any word. */
  const openTab = (whenReady: WhenReady = device.whenStarted) => {
    const opened = feature.open(whenReady);
    let list: object[] | null = null;
    opened.subscribe(
      (items) => {
        list = items;
      },
      () => undefined,
    );
    return { ...opened, list: () => list };
  };
  const reload = (options?: { stalled?: boolean }) => {
    device.reload(options);
    return openTab();
  };
  /** The server and this device know the item, and the page is loaded again with a stalled start-up. */
  const stalledOver = async () => {
    device.serverSets(path, stored);
    openTab();
    await settle();
    return reload({ stalled: true });
  };

  it("is sent once after the app was closed during a stalled start-up (S2.2)", async () => {
    const tab = await stalledOver();
    const removed = outcomeOf(tab.remove());
    await settle();
    expect(onDevice()).toEqual([removalKey]);
    expect(removed()).toBe("waiting");
    expect(device.taken()).toEqual([]);

    const later = reload();
    await settle();
    expect(device.taken()).toEqual([`-${path}`]);
    expect(device.stored(path)).toBeUndefined();
    expect(later.list()).toEqual([]);
    expect(onDevice()).toEqual([]);
    // Nothing is left to send again, over what another device saves later.
    device.serverSets(path, stored);
    await settle();
    await expect(later.flushNow()).resolves.toBe(0);
    reload();
    await settle();
    expect(device.taken()).toHaveLength(1);
    expect(device.stored(path)).toEqual(stored);
  });

  it("settles once the server has it, when the start-up ends", async () => {
    const tab = await stalledOver();
    const removed = outcomeOf(tab.remove());
    device.start();
    await settle();
    expect(removed()).toBe("done");
    expect(device.taken()).toEqual([`-${path}`]);
    expect(onDevice()).toEqual([]);
  });

  it("is still held, and still hides the item, over reloads without a connection", async () => {
    const tab = await stalledOver();
    void tab.remove();
    await settle();
    device.goOffline();
    let later = reload();
    await settle();
    later = reload();
    await settle();
    expect(later.list()).toEqual([]);
    expect(device.stored(path)).toEqual(stored);
    device.goOnline();
    await settle();
    // Blocked people ask the server first, which the inbox's reader finds is back.
    await later.flushNow();
    await settle();
    expect(device.stored(path)).toBeUndefined();
    expect(device.taken()).toEqual([`-${path}`]);
    expect(onDevice()).toEqual([]);
  });

  it("hides the item, and never tells an empty list as a guess", async () => {
    device.serverSets(path, stored);
    const { whenReady } = gate();
    openTab();
    await settle();
    const before = openTab(whenReady);
    await settle();
    expect(before.list()).toHaveLength(1);
    void before.remove();
    expect(before.list()).toEqual([]);

    device.reload({ stalled: true });
    const after = openTab(whenReady);
    await settle();
    // Nothing has answered: what else there is stays unknown.
    expect(after.list()).toBeNull();
    device.start();
    await settle();
    expect(device.stored(path)).toEqual(stored);
    expect(after.list()).toEqual([]);
  });

  it("hides the item in another tab as soon as the browser tells it", async () => {
    device.serverSets(path, stored);
    const { whenReady } = gate();
    const [here, there] = [openTab(whenReady), openTab(whenReady)];
    await settle();
    expect(there.list()).toHaveLength(1);
    void here.remove();
    tellOtherTabs(removalKey);
    expect(there.list()).toEqual([]);
    // And shows it again when it was only discarded.
    here.outbox.discard();
    tellOtherTabs(removalKey);
    expect(there.list()).toHaveLength(1);
  });

  it("counts as unsent for a sign-out, like a held save", async () => {
    const tab = openTab(() => Promise.resolve(false));
    void tab.remove();
    await expect(tab.flushNow()).resolves.toBe(1);
    const clearCache = vi.fn(() => Promise.resolve());
    const local = createLocalAccountData({
      outboxes: [tab],
      discardPendingWrites: tab.outbox.discard,
      serverHasWrites: () => Promise.resolve(),
      clearCache,
      forget: () => undefined,
    });
    await expect(local.sendPending()).resolves.toBe("unsent");
    expect(onDevice()).toEqual([removalKey]);
    local.discardPending();
    expect(onDevice()).toEqual([]);
    await expect(local.sendPending()).resolves.toBe("sent");
  });

  describe("with a save of the same item (D4)", () => {
    it("the save wins when it came last, before and after a reload", async () => {
      for (const reloaded of [false, true]) {
        device.reset();
        device.serverSets("directory/bob@example.com", BOB);
        device.serverSets(path, stored);
        const { whenReady, open } = gate();
        const tab = openTab(whenReady);
        await settle();
        const removed = outcomeOf(tab.remove());
        const again = outcomeOf(tab.save());
        await settle();
        expect(onDevice()).toEqual([saveKey]);
        expect(tab.list()).toHaveLength(1);
        // Closed, the first page never gets to send it.
        const last = reloaded ? reload() : tab;
        if (!reloaded) open();
        await settle();
        expect(device.taken()).toEqual([path]);
        expect(device.stored(path)).toEqual(saved);
        expect(last.list()).toHaveLength(1);
        expect(onDevice()).toEqual([]);
        const settled = reloaded ? "waiting" : "done";
        expect([removed(), again()]).toEqual([settled, settled]);
      }
    });

    it("the removal wins when it came last, before and after a reload", async () => {
      for (const reloaded of [false, true]) {
        device.reset();
        device.serverSets("directory/bob@example.com", BOB);
        const { whenReady, open } = gate();
        const tab = openTab(whenReady);
        const added = outcomeOf(tab.save());
        await settle();
        // The server got the item meanwhile, so losing the removal would show.
        device.serverSets(path, stored);
        await settle();
        const removed = outcomeOf(tab.remove());
        await settle();
        expect(onDevice()).toEqual([removalKey]);
        expect(tab.list()).toEqual([]);
        // Closed, the first page never gets to send it.
        const last = reloaded ? reload() : tab;
        if (!reloaded) open();
        await settle();
        expect(device.taken()).toEqual([`-${path}`]);
        expect(device.stored(path)).toBeUndefined();
        expect(last.list()).toEqual([]);
        expect(onDevice()).toEqual([]);
        const settled = reloaded ? "waiting" : "done";
        expect([added(), removed()]).toEqual([settled, settled]);
      }
    });

    it("the last one wins once Firestore has the first and the server has not answered", async () => {
      device.serverSets(path, stored);
      const tab = openTab();
      await settle();
      // Held where the server is out of reach; a contact is added with a connection, so directly.
      device.goOffline();
      void tab.remove();
      await settle();
      expect(onDevice()).toEqual([]);
      device.reload();
      const later = openTab();
      later.outbox.store.put?.({ id, draft: held });
      await later.flushNow();
      await settle();
      expect(later.list()).toHaveLength(1);
      device.goOnline();
      await settle();
      expect(device.taken()).toEqual([`-${path}`, path]);
      expect(device.stored(path)).toEqual(saved);
      expect(onDevice()).toEqual([]);
    });

    it("the last one wins whichever tab made it", async () => {
      for (const last of ["save", "remove"] as const) {
        device.reset();
        device.serverSets("directory/bob@example.com", BOB);
        device.serverSets(path, stored);
        const { whenReady, open } = gate();
        const [here, there] = [openTab(whenReady), openTab(whenReady)];
        await settle();
        const outcomes = [];
        if (last === "remove") {
          outcomes.push(outcomeOf(here.remove()));
          outcomes.push(outcomeOf(there.save()));
          await settle();
        }
        outcomes.push(outcomeOf(here.remove()));
        await settle();
        if (last === "save") {
          outcomes.push(outcomeOf(there.save()));
          await settle();
        }
        open();
        await settle();
        const winner = last === "save" ? saved : undefined;
        expect(device.stored(path), last).toEqual(winner);
        const shown = last === "save" ? 1 : 0;
        expect([here.list()?.length, there.list()?.length], last).toEqual([shown, shown]);
        expect(onDevice()).toEqual([]);
        expect(outcomes.map((outcome) => outcome())).toEqual(outcomes.map(() => "done"));
      }
    });

    it("sends a held save even when this device's cache still has the item", async () => {
      device.serverSets(path, stored);
      openTab();
      await settle();
      // Another device removed it, which this one has not heard of.
      device.goOffline();
      device.serverSets(path, null);
      device.reload();
      feature.open(device.whenStarted).outbox.store.put?.({ id, draft: held });
      const tab = openTab();
      await settle();
      device.goOnline();
      await settle();
      expect(device.stored(path)).toEqual(saved);
      expect(tab.list()).toHaveLength(1);
      expect(onDevice()).toEqual([]);
    });
  });

  describe("next to a version from before held removals", () => {
    it("is under a key that version never reads, writes nor lists", async () => {
      const tab = await stalledOver();
      void tab.remove();
      await settle();
      const older = createLocalStorageOutboxStore(keys.saves);
      expect(older.load()).toEqual([]);
      older.remove?.(id);
      older.save([]);
      expect(onDevice()).toEqual([removalKey]);
      reload();
      await settle();
      expect(device.stored(path)).toBeUndefined();
    });

    it("reads and sends the saves that version held, in either of its forms", async () => {
      const item = { id, draft: held };
      for (const [key, value] of [
        [saveKey, item],
        [keys.saves, [item]],
      ] as const) {
        device.reset();
        localStorage.setItem(key, JSON.stringify(value));
        const tab = openTab();
        expect(tab.list()).toHaveLength(1);
        await settle();
        expect(device.taken()).toEqual([path]);
        expect(device.stored(path)).toEqual(saved);
        expect(onDevice()).toEqual([]);

        // Removed while still held in that form, only the removal is left.
        device.reload({ stalled: true });
        localStorage.setItem(key, JSON.stringify(value));
        void openTab().remove();
        await settle();
        expect(onDevice()).toEqual([removalKey]);
        localStorage.clear();
      }
    });

    it("gives way to a save that version made after it, and leaves with it", async () => {
      const tab = await stalledOver();
      void tab.remove();
      await settle();
      createLocalStorageOutboxStore(keys.saves).put?.({ id, draft: held });
      const later = reload();
      expect(later.list()).toHaveLength(1);
      await settle();
      expect(device.taken()).toEqual([path]);
      expect(device.stored(path)).toEqual(saved);
      expect(onDevice()).toEqual([]);
    });

    /** That version saves the item again, sends it and drops it; the browser tells this page after. */
    const savedAndSentByOlder = () => {
      const older = createLocalStorageOutboxStore(keys.saves);
      older.put?.({ id, draft: held });
      const value = localStorage.getItem(saveKey);
      device.serverSets(path, saved);
      older.remove?.(id);
      return () => {
        for (const newValue of [value, null]) {
          window.dispatchEvent(new StorageEvent("storage", { key: saveKey, newValue }));
        }
      };
    };

    it("is erased by a save that version made and sent after it, so it never undoes it (T2c)", async () => {
      const tab = await stalledOver();
      void tab.remove();
      await settle();
      // The browser tells every tab of the removal first.
      tellOtherTabs(removalKey);
      const tellSaves = savedAndSentByOlder();
      expect(onDevice()).toEqual([removalKey]);
      tellSaves();
      expect(onDevice()).toEqual([]);
      const later = reload();
      await settle();
      expect(device.taken()).toEqual([]);
      expect(device.stored(path)).toEqual(saved);
      expect(later.list()).toHaveLength(1);
    });

    it("is erased for good once seen next to a save, though the save leaves by itself (T2c)", async () => {
      const tab = await stalledOver();
      void tab.remove();
      await settle();
      const older = createLocalStorageOutboxStore(keys.saves);
      older.put?.({ id, draft: held });
      const seen = openTab();
      expect(seen.list()).toHaveLength(1);
      older.remove?.(id);
      device.serverSets(path, saved);
      expect(onDevice()).toEqual([]);
      reload();
      await settle();
      expect(device.taken()).toEqual([]);
      expect(device.stored(path)).toEqual(saved);
    });

    /** A tab the browser tells nothing, as one already closed. */
    const openDeaf = (whenReady: WhenReady) => {
      const deaf = vi.spyOn(window, "addEventListener").mockImplementation(() => undefined);
      const tab = openTab(whenReady);
      deaf.mockRestore();
      return tab;
    };

    it("is erased so by any tab that knew of it, made there or not, open before it or after (T2c)", async () => {
      for (const knew of ["told", "when opened"] as const) {
        localStorage.clear();
        const { whenReady } = gate();
        const before = knew === "told" ? openTab(whenReady) : null;
        void openDeaf(whenReady).remove();
        await settle();
        if (before) tellOtherTabs(removalKey);
        else openTab(whenReady);
        savedAndSentByOlder()();
        expect(onDevice(), knew).toEqual([]);
      }
    });

    it("is not erased by a save of another item (T2c)", async () => {
      const { whenReady } = gate();
      const tab = openTab(whenReady);
      void tab.remove();
      await settle();
      const key = saveKey.replace(id, "another");
      const newValue = JSON.stringify({ id: "another", draft: held });
      window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
      expect(onDevice()).toEqual([removalKey]);
    });

    it("is not erased by a tab that hears late of a save made before it (T2c)", async () => {
      const { whenReady } = gate();
      const asleep = openTab(whenReady);
      const tellSaves = savedAndSentByOlder();
      // The tab that removes the item heard of that save before; here, it is not told again.
      void openDeaf(whenReady).remove();
      await settle();
      expect(onDevice()).toEqual([removalKey]);
      tellSaves();
      expect(onDevice()).toEqual([removalKey]);
      expect(asleep.list()).toEqual([]);

      // Nor when it knew of an equal one, which that save had replaced.
      tellOtherTabs(removalKey);
      const tellMore = savedAndSentByOlder();
      openDeaf(whenReady).outbox.removals.remove?.(id);
      void openDeaf(whenReady).remove();
      await settle();
      tellMore();
      expect(onDevice()).toEqual([removalKey]);
    });

    it("survives another tab reading between any two of the writes that make it (T2c)", async () => {
      const { whenReady } = gate();
      const [here, there] = [openTab(whenReady), openTab(whenReady)];
      here.outbox.store.put?.({ id, draft: held });
      let reads = 0;
      const read = () => {
        reads += 1;
        void there.flushNow();
        openTab(whenReady);
      };
      const real = { put: here.outbox.removals.put, drop: here.outbox.store.remove };
      // Between dropping the save it follows and holding it, and right after.
      here.outbox.store.remove = (each) => {
        real.drop?.(each);
        read();
      };
      here.outbox.removals.put = (item) => {
        read();
        real.put?.(item);
        read();
      };
      void here.remove();
      expect(reads).toBe(3);
      expect(onDevice()).toEqual([removalKey]);
    });

    it("survives being made between the two reads of another tab (T2c)", async () => {
      const { whenReady } = gate();
      const [here, there] = [openTab(whenReady), openTab(whenReady)];
      here.outbox.store.put?.({ id, draft: held });
      const { store, removals } = there.outbox;
      let made = false;
      for (const each of [store, removals] as { load: () => unknown[] }[]) {
        const load = each.load;
        each.load = () => {
          const read = load();
          if (!made) {
            made = true;
            void here.remove();
          }
          return read;
        };
      }
      // Any change here makes that tab read what is held.
      tellOtherTabs(saveKey);
      expect(made).toBe(true);
      expect(onDevice()).toEqual([removalKey]);
    });

    it("shows a save held in another tab as soon as the browser tells it (T2c)", async () => {
      const { whenReady } = gate();
      const [here, there] = [openTab(whenReady), openTab(whenReady)];
      await settle();
      here.outbox.store.put?.({ id, draft: held });
      expect(there.list()).toEqual([]);
      tellOtherTabs(saveKey);
      expect(there.list()).toHaveLength(1);
    });

    it("ends with the session, though that version signs out without erasing it", async () => {
      const tab = await stalledOver();
      void tab.remove();
      await settle();
      createLocalStorageOutboxStore(keys.saves).save([]);
      createSignOutSignal().announce();
      expect(onDevice()).toEqual([removalKey]);
      // Signed in again later, on the same device.
      const later = reload();
      expect(onDevice()).toEqual([]);
      await settle();
      expect(device.taken()).toEqual([]);
      expect(later.list()).toHaveLength(1);
      // One made in the new session is held and sent as ever.
      void later.remove();
      await settle();
      expect(device.stored(path)).toBeUndefined();
    });
  });

  describe("no longer held where it was made (T2d)", () => {
    /** One removed in a tab that is not ready yet. */
    const removedHere = async () => {
      device.serverSets(path, stored);
      await settle();
      const { whenReady, open } = gate();
      const tab = openTab(whenReady);
      const removed = outcomeOf(tab.remove());
      await settle();
      expect(removed()).toBe("waiting");
      return { ...tab, removed, open };
    };

    it("settles once another tab sent it, when this one is ready or the browser tells it", async () => {
      for (const how of ["ready", "told"] as const) {
        device.reset();
        const { removed, open } = await removedHere();
        openTab();
        await settle();
        expect(device.stored(path)).toBeUndefined();
        expect(removed()).toBe("waiting");
        if (how === "ready") open();
        else tellOtherTabs(removalKey);
        await settle();
        expect(removed(), how).toBe("done");
      }
    });

    it("waits while it is still held, whatever is flushed or told", async () => {
      device.serverSets(path, stored);
      const tab = openTab(() => Promise.resolve(false));
      const removed = outcomeOf(tab.remove());
      await expect(tab.flushNow()).resolves.toBe(1);
      tellOtherTabs(removalKey);
      await settle();
      expect(removed()).toBe("waiting");
    });

    it("settles, and the save it followed too, once another tab saved the item again", async () => {
      const { whenReady } = gate();
      const [here, there] = [openTab(whenReady), openTab(whenReady)];
      const outcomes = [outcomeOf(here.save())];
      await settle();
      outcomes.push(outcomeOf(here.remove()));
      await settle();
      there.outbox.removals.remove?.(id);
      there.outbox.store.put?.({ id, draft: held });
      tellOtherTabs(saveKey);
      await settle();
      expect(outcomes.map((outcome) => outcome())).toEqual(["done", "done"]);
      // What replaced it is still held.
      expect(onDevice()).toEqual([saveKey]);
    });

    it("waits for the server once this tab sent it, though it is no longer held", async () => {
      device.serverSets(path, stored);
      const tab = openTab();
      await settle();
      device.goOffline();
      const removed = outcomeOf(tab.remove());
      await settle();
      expect(onDevice()).toEqual([]);
      tellOtherTabs(removalKey);
      await tab.flushNow();
      await settle();
      expect(removed()).toBe("waiting");
      device.goOnline();
      await settle();
      expect(removed()).toBe("done");
    });

    it("never settles once the session ended elsewhere or the data was discarded, so it is told as lost", async () => {
      for (const how of ["signed out", "deleting", "discarded here"] as const) {
        device.reset();
        const tab = await removedHere();
        deleting = how === "deleting";
        const other = openTab(gate().whenReady);
        // A sign-out says so before it erases; a deletion erases before it says so.
        if (how === "signed out") createSignOutSignal().announce();
        (how === "discarded here" ? tab : other).outbox.discard();
        tellOtherTabs(removalKey);
        await settle();
        // Nor later, when a deletion failed.
        deleting = false;
        tellOtherTabs(removalKey);
        tab.open();
        await tab.flushNow();
        await settle();
        expect(tab.removed(), how).toBe("waiting");
        expect(device.stored(path)).toEqual(stored);
        localStorage.clear();
      }
    });

    it("settles during a sign-out elsewhere that sent it before signing out", async () => {
      const { removed } = await removedHere();
      const other = openTab();
      await other.flushNow();
      await settle();
      expect(device.stored(path)).toBeUndefined();
      tellOtherTabs(removalKey);
      await settle();
      expect(removed()).toBe("done");
      createSignOutSignal().announce();
    });
  });

  it("never comes from a held value that cannot be read, which is dropped", async () => {
    device.serverSets(path, stored);
    const marker = { id, removed: true, since: "" };
    localStorage.setItem(removalKey, JSON.stringify({ id, draft: { id, removed: true } }));
    // Without its session nobody knows when it was made.
    expect(openTab().outbox.removals.load()).toEqual([]);
    expect(onDevice()).toEqual([]);
    for (const draft of [
      { ...marker, removed: "yes" },
      { ...marker, removed: false },
      { id, since: "" },
      { removed: true, since: "" },
      { ...marker, id: "someone-else" },
      { ...marker, more: 1 },
      { ...marker, at: "yesterday" },
      { ...marker, at: null },
      { ...marker, since: "another session" },
      "removed",
      null,
    ]) {
      for (const key of [removalKey, saveKey]) {
        localStorage.setItem(key, JSON.stringify({ id, draft }));
        const tab = reload();
        await settle();
        const said = `${key} ${JSON.stringify(draft)}`;
        expect(device.taken(), said).toEqual([]);
        expect(tab.list(), said).toHaveLength(1);
        expect(onDevice(), said).toEqual([]);
        await expect(tab.flushNow()).resolves.toBe(0);
      }
    }
    // Not even an item: ignored, and erased with the rest.
    for (const text of ["{not json", JSON.stringify({ id }), "null"]) {
      localStorage.setItem(removalKey, text);
      const tab = reload();
      await settle();
      expect(device.taken(), text).toEqual([]);
      expect(tab.list(), text).toHaveLength(1);
      await expect(tab.flushNow()).resolves.toBe(0);
      tab.outbox.discard();
      expect(onDevice()).toEqual([]);
    }
  });

  it("refused by the server, says so, shows the item again and is not sent again", async () => {
    const tab = await stalledOver();
    const removed = outcomeOf(tab.remove());
    device.refuse(() => true);
    device.start();
    await settle();
    expect(removed()).toBe("refused");
    expect(tab.list()).toHaveLength(1);
    expect(onDevice()).toEqual([]);
    device.refuse(() => false);
    await expect(tab.flushNow()).resolves.toBe(0);
    reload();
    await settle();
    expect(device.taken()).toEqual([]);
    expect(device.stored(path)).toEqual(stored);
  });

  it("is neither sent nor left here once the account's data is discarded, here or in another tab", async () => {
    for (const elsewhere of [false, true]) {
      const { whenReady, open } = gate();
      device.reset();
      device.serverSets(path, stored);
      const tab = openTab(whenReady);
      await settle();
      void tab.remove();
      await settle();
      expect(onDevice()).toEqual([removalKey]);
      (elsewhere ? openTab(whenReady) : tab).outbox.discard();
      open();
      await settle();
      expect(device.taken()).toEqual([]);
      expect(device.stored(path)).toEqual(stored);
      expect(onDevice()).toEqual([]);
    }
  });
});
