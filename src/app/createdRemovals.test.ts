import { renderHook, act } from "@testing-library/react";
import { FirebaseError } from "firebase/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { signOut } from "../account/application/signOut";
import { createFakeLockManager } from "../account/infrastructure/fakeLockManager";
import { createLocalAccountData } from "../account/infrastructure/localAccountData";
import { createSignOutSignal } from "../account/infrastructure/signOutSignal";
import { device, firestoreModule } from "../history/infrastructure/testing/deviceFirestore";
import { createLocalStorageOutboxStore } from "../shared/infrastructure/localStorageOutboxStore";
import { useNewestList } from "../shared/ui/useNewestList";
import {
  createdFeatures,
  createNetwork,
  createTabs,
  FINISHED_AT,
  heldKey,
  onDevice,
  timerSessions,
  type CreatedFeature,
  type Named,
  type Wiring,
} from "./testing/createdItems";

/**
 * A saved workout, a routine or a session removed on this device is held until Firestore has it
 * (durable-removals S2, S3, D1-D5): the real adapters, wired as main.tsx does, over a Firestore in
 * memory that keeps nothing of a page whose start-up never ended.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("../history/infrastructure/testing/deviceFirestore")).firestoreModule,
);

const settle = async () => {
  for (let round = 0; round < 25; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

let network = createNetwork();
/** Counts the pages of this browser: those before the last reload are gone, with their timers. */
let pages = 0;
/** Another tab is deleting the account, as main.tsx knows from its lock. */
let deleting = false;

const ends = () => ({ ...createSignOutSignal(), beingDeleted: () => deleting });
const wiring = (given: Partial<Wiring> = {}): Wiring => {
  const page = pages;
  const alive = async (waited: Promise<void>) => {
    await waited;
    if (page !== pages) await new Promise(() => undefined);
  };
  return {
    whenReady: async () => {
      if (page !== pages) await new Promise(() => undefined);
      return device.whenStarted();
    },
    wait: () => alive(new Promise((resolve) => setTimeout(resolve, 0))),
    connectivity: {
      isOnline: network.connectivity.isOnline,
      whenOnline: () => alive(network.connectivity.whenOnline()),
    },
    ends: ends(),
    older: false,
    ...given,
  };
};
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
    (error: Error & { code?: string }) => (outcome = error.code ?? error.message),
  );
  return () => outcome;
}

beforeEach(() => {
  localStorage.clear();
  device.reset();
  network = createNetwork();
  pages += 1;
  deleting = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const every = Object.entries({ ...createdFeatures, "timer sessions": timerSessions });
const editable = Object.entries(createdFeatures);

function forFeature(feature: CreatedFeature) {
  const path = `${feature.collection}/x`;
  const removalKey = heldKey(feature.keys.removals, "x");
  const saveKey = heldKey(feature.keys.saves, "x");

  /** A tab, or the page after a reload, with what its list was last told; null before any word. */
  const openTab = (given?: Partial<Wiring>) => {
    const opened = feature.open(wiring(given));
    let list: Named[] | null = null;
    opened.subscribe(
      (items) => {
        list = items;
      },
      () => undefined,
    );
    return { ...opened, names: () => list && (list as Named[]).map(({ name }) => name) };
  };
  const reload = (options?: { stalled?: boolean }, given?: Partial<Wiring>) => {
    device.reload(options);
    network.forget();
    pages += 1;
    return openTab(given);
  };
  const hold = (name: string, id = "x") => {
    createLocalStorageOutboxStore(feature.keys.saves).put?.({ id, draft: feature.draft(name) });
  };
  const onServer = (id = "x") => {
    const stored = device.stored(`${feature.collection}/${id}`);
    return stored && feature.nameOf(stored);
  };
  /** The server has the item, and a page whose start-up stalls still shows it from its outbox. */
  const stalledOver = (name = "1") => {
    device.serverSets(path, feature.stored(name));
    hold(name);
    return reload({ stalled: true });
  };
  /** The server has the item and Firestore told of it, but the account is not ready. */
  const notReadyOver = async (name = "1") => {
    device.serverSets(path, feature.stored(name));
    const { whenReady, open } = gate();
    const tab = openTab({ whenReady });
    await settle();
    return { ...tab, open, whenReady };
  };
  return {
    path,
    removalKey,
    saveKey,
    openTab,
    reload,
    hold,
    onServer,
    stalledOver,
    notReadyOver,
  };
}

describe.each(every)("a removal held here, in %s", (_name, feature) => {
  const { path, removalKey, saveKey, openTab, reload, hold, onServer, stalledOver, notReadyOver } =
    forFeature(feature);

  it("is sent once after the app was closed during a stalled start-up (S2)", async () => {
    const tab = stalledOver();
    expect(tab.names()).toEqual(["1"]);
    const removed = outcomeOf(tab.remove("x"));
    await settle();
    expect(onDevice()).toEqual([removalKey]);
    expect(removed()).toBe("waiting");
    expect(device.taken()).toEqual([]);

    const later = reload();
    await settle();
    expect(device.taken().filter((each) => each.startsWith("-users/u1"))).toContain(`-${path}`);
    expect(onServer()).toBeUndefined();
    expect(later.names()).toEqual([]);
    expect(onDevice()).toEqual([]);
    const sent = device.taken().length;
    await expect(later.flushNow()).resolves.toBe(0);
    reload();
    await settle();
    expect(device.taken()).toHaveLength(sent);
  });

  it("is sent so for one that another tab handed over meanwhile, which this page only showed (S2)", async () => {
    device.reload({ stalled: true });
    hold("1");
    const tab = openTab();
    expect(tab.names()).toEqual(["1"]);
    // A tab whose start-up ended sent it and dropped it; here Firestore has told nothing yet.
    localStorage.removeItem(saveKey);
    device.serverSets(path, feature.stored("1"));
    void tab.remove("x");
    await settle();
    reload();
    await settle();
    expect(onServer()).toBeUndefined();
    expect(onDevice()).toEqual([]);
  });

  it("settles once the server has it, when the start-up ends", async () => {
    const tab = stalledOver();
    const removed = outcomeOf(tab.remove("x"));
    device.start();
    await settle();
    expect(removed()).toBe("done");
    expect(onServer()).toBeUndefined();
    expect(onDevice()).toEqual([]);
  });

  it("is still held, and still hides the item, over reloads offline, and goes by itself once online (S3)", async () => {
    void stalledOver().remove("x");
    await settle();
    network.goOffline();
    reload();
    await settle();
    const later = reload();
    await settle();
    expect(later.names()).toEqual([]);
    expect(onDevice()).toEqual([removalKey]);
    network.goOnline();
    await settle();
    expect(onServer()).toBeUndefined();
    expect(onDevice()).toEqual([]);
  });

  it("hides the item at once, here and in another tab once told, and never as an empty guess (S3)", async () => {
    const tab = await notReadyOver();
    const other = openTab({ whenReady: tab.whenReady });
    await settle();
    expect(other.names()).toEqual(["1"]);
    void tab.remove("x");
    expect(tab.names()).toEqual([]);
    tellOtherTabs(removalKey);
    expect(other.names()).toEqual([]);

    const later = reload({ stalled: true }, { whenReady: gate().whenReady });
    await settle();
    expect(later.names()).toBeNull();
    device.start();
    await settle();
    expect(later.names()).toEqual([]);
    expect(onServer()).toBe("1");
  });

  it("counts as unsent for a sign-out, like a held save, and a discard leaves nothing (S3, D2)", async () => {
    stalledOver();
    const tab = reload({}, { whenReady: () => Promise.resolve(false) });
    void tab.remove("x");
    await expect(tab.flushNow()).resolves.toBe(1);
    const local = createLocalAccountData({
      outboxes: [tab],
      discardPendingWrites: tab.discard,
      serverHasWrites: () => Promise.resolve(),
      clearCache: () => Promise.resolve(),
      forget: () => undefined,
    });
    await expect(local.sendPending()).resolves.toBe("unsent");
    expect(onDevice()).toEqual([removalKey]);
    local.discardPending();
    expect(onDevice()).toEqual([]);
    await expect(local.sendPending()).resolves.toBe("sent");
  });

  it("made with the account ready goes to Firestore at once, asking nothing, offline too (D3)", async () => {
    device.serverSets(path, feature.stored("1"));
    const tab = openTab();
    await settle();
    device.holdServerReads();
    const removed = outcomeOf(tab.remove("x"));
    await settle();
    expect(onServer()).toBeUndefined();
    expect(removed()).toBe("done");

    device.serverSets(path, feature.stored("1"));
    await settle();
    network.goOffline();
    const later = outcomeOf(tab.remove("x"));
    await settle();
    // Firestore has it, and keeps it over a reload.
    expect(onDevice()).toEqual([]);
    expect(later()).toBe("waiting");
    reload();
    network.goOnline();
    await settle();
    expect(onServer()).toBeUndefined();
  });

  describe("asks the server first (D3)", () => {
    it("and leaves one changed elsewhere since, on this page or after the app was closed", async () => {
      for (const closed of [false, true]) {
        localStorage.clear();
        device.reset();
        const tab = await notReadyOver();
        const removed = outcomeOf(tab.remove("x"));
        await settle();
        if (closed) device.reload({ stalled: true });
        device.serverSets(path, feature.stored("2"));
        const last = closed ? reload() : tab;
        if (!closed) tab.open();
        await settle();
        expect(onServer()).toBe("2");
        expect(last.names()).toEqual(["2"]);
        expect(onDevice()).toEqual([]);
        expect(device.taken()).toEqual([]);
        if (!closed) expect(removed()).toBe("done");
      }
    });

    it("and leaves one changed elsewhere since though Firestore had told nothing of it", async () => {
      void stalledOver().remove("x");
      await settle();
      device.serverSets(path, feature.stored("2"));
      const later = reload();
      await settle();
      expect(onServer()).toBe("2");
      expect(later.names()).toEqual(["2"]);
      expect(onDevice()).toEqual([]);
    });

    it("and leaves one it knows nothing of, as nobody can tell what was removed", async () => {
      device.serverSets(path, feature.stored("1"));
      device.reload({ stalled: true });
      void openTab().remove("x");
      await settle();
      reload();
      await settle();
      expect(onServer()).toBe("1");
      expect(onDevice()).toEqual([]);
    });

    it("and sends nothing for one that is gone, or that never got there", async () => {
      hold("1");
      const tab = reload({ stalled: true });
      const removed = outcomeOf(tab.remove("x"));
      device.start();
      await settle();
      expect(removed()).toBe("done");
      expect(device.taken()).toEqual([]);
      expect(onDevice()).toEqual([]);
      expect(tab.names()).toEqual([]);
    });

    it("and a save, a reading and a guard never wait behind the question", async () => {
      void stalledOver().remove("x");
      await settle();
      device.holdServerReads();
      const tab = reload();
      await settle();
      expect(onDevice()).toEqual([removalKey]);
      const added = outcomeOf(tab.add("5"));
      await settle();
      expect(added()).toBe("done");
      expect(tab.names()).toEqual(["5"]);
      const other = openTab();
      await settle();
      expect(other.names()).toEqual(["5"]);
      device.answerServerReads();
      await settle();
      expect(onServer()).toBeUndefined();
      expect(onDevice()).toEqual([]);
    });

    it("and a sign-out waits for the answer, but only its ten seconds", async () => {
      void stalledOver().remove("x");
      await settle();
      device.holdServerReads();
      const tab = reload();
      await settle();
      vi.useFakeTimers();
      const local = createLocalAccountData({
        outboxes: [tab],
        discardPendingWrites: tab.discard,
        serverHasWrites: () => Promise.resolve(),
        clearCache: () => Promise.resolve(),
        forget: () => undefined,
      });
      let result = "";
      void local.sendPending().then((sent) => (result = sent));
      await vi.advanceTimersByTimeAsync(9_000);
      expect(result).toBe("");
      await vi.advanceTimersByTimeAsync(1_500);
      expect(result).toBe("unsent");
      void local.sendPending().then((sent) => (result = sent));
      device.answerServerReads();
      await vi.advanceTimersByTimeAsync(100);
      expect(result).toBe("sent");
      expect(onServer()).toBeUndefined();
    });
  });

  describe("in another tab", () => {
    it("of the new version is sent by it, once the one that made it is gone (S3)", async () => {
      device.serverSets(path, feature.stored("1"));
      const ready = openTab();
      hold("9", "other");
      await settle();
      const { whenReady } = gate();
      const tab = openTab({ whenReady });
      await settle();
      void tab.remove("x");
      await settle();
      expect(onServer()).toBe("1");
      tellOtherTabs(removalKey);
      await settle();
      expect(onServer()).toBeUndefined();
      expect(ready.names()).not.toContain("1");
      expect(localStorage.getItem(removalKey)).toBeNull();
    });

    it("settles the save it replaced there, even when told once it was sent and dropped (S3)", async () => {
      const { whenReady } = gate();
      const saver = openTab({ whenReady });
      const added = outcomeOf(saver.add("1"));
      await settle();
      const id = onDevice()[0]!.replace(/^.*#(.*)\.u1$/, "$1");
      const key = heldKey(feature.keys.removals, id);
      const remover = openTab({ whenReady: gate().whenReady });
      void remover.remove(id);
      await settle();
      const newValue = localStorage.getItem(key);
      localStorage.removeItem(key);
      expect(added()).toBe("waiting");
      for (const [name, value] of [
        ["sportime.outbox.other#x.u1", newValue],
        [key, null],
        [key, "{not json"],
        [
          key,
          JSON.stringify({ id: "another", draft: { id: "another", removed: true, since: "" } }),
        ],
        [key, JSON.stringify({ id, draft: { id, removed: true, since: "another session" } })],
      ] as const) {
        window.dispatchEvent(new StorageEvent("storage", { key: name, newValue: value }));
      }
      await settle();
      expect(added()).toBe("waiting");
      window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
      await settle();
      expect(added()).toBe("done");
    });

    it("settles where it was made once another tab sent it, when told or when ready (D7)", async () => {
      for (const how of ["told", "ready"] as const) {
        device.reset();
        const tab = await notReadyOver();
        const removed = outcomeOf(tab.remove("x"));
        await settle();
        openTab();
        await settle();
        expect(onServer()).toBeUndefined();
        expect(removed()).toBe("waiting");
        if (how === "told") tellOtherTabs(removalKey);
        else tab.open();
        await settle();
        expect(removed(), how).toBe("done");
      }
    });

    it("never settles once discarded or signed out elsewhere, nor is it sent or left (D2)", async () => {
      for (const how of ["signed out", "deleting", "discarded here"] as const) {
        device.reset();
        localStorage.clear();
        const tab = await notReadyOver();
        const removed = outcomeOf(tab.remove("x"));
        await settle();
        deleting = how === "deleting";
        const other = openTab({ whenReady: gate().whenReady });
        if (how === "signed out") createSignOutSignal().announce();
        (how === "discarded here" ? tab : other).discard();
        tellOtherTabs(removalKey);
        await settle();
        deleting = false;
        tellOtherTabs(removalKey);
        tab.open();
        await settle();
        expect(removed(), how).toBe("waiting");
        expect(onServer(), how).toBe("1");
        expect(onDevice(), how).toEqual([]);
        expect(device.taken(), how).toEqual([]);
      }
    });

    it("beats a save held in that tab, whichever of the two is ready first (D4)", async () => {
      for (const first of ["saver", "remover"] as const) {
        device.reset();
        localStorage.clear();
        const { whenReady, open } = gate();
        const saver = openTab({ whenReady });
        const added = outcomeOf(saver.add("1"));
        await settle();
        const id = onDevice()[0]!.replace(/^.*#(.*)\.u1$/, "$1");
        const mine = gate();
        const remover = openTab({ whenReady: mine.whenReady });
        await settle();
        const removed = outcomeOf(remover.remove(id));
        await settle();
        expect(onDevice()).toEqual([heldKey(feature.keys.removals, id)]);
        tellOtherTabs(heldKey(feature.keys.removals, id));
        for (const go of first === "saver" ? [open, mine.open] : [mine.open, open]) {
          go();
          await settle();
        }
        expect(onServer(id), first).toBeUndefined();
        expect(onDevice(), first).toEqual([]);
        expect([added(), removed()], first).toEqual(["done", "done"]);
      }
    });

    it("of the version before is under a key it never reads, and hides nothing there (D2)", async () => {
      const tab = await notReadyOver();
      void tab.remove("x");
      await settle();
      const older = openTab({ older: true });
      await settle();
      expect(older.names()).toEqual(["1"]);
      expect(onDevice()).toEqual([removalKey]);
      // It signs out without erasing the removal, which ends with its session all the same.
      createLocalStorageOutboxStore(feature.keys.saves).save([]);
      createSignOutSignal().announce();
      const later = reload();
      expect(onDevice()).toEqual([]);
      await settle();
      expect(device.taken()).toEqual([]);
      expect(later.names()).toEqual(["1"]);
    });
  });

  it("replaces the save it follows, sending neither, and settles it (D4)", async () => {
    const { whenReady, open } = gate();
    const tab = openTab({ whenReady });
    const added = outcomeOf(tab.add("1"));
    await settle();
    const id = onDevice()[0]!.replace(/^.*#(.*)\.u1$/, "$1");
    const removed = outcomeOf(tab.remove(id));
    await settle();
    expect(added()).toBe("done");
    expect(tab.names()).toEqual([]);
    open();
    await settle();
    expect(removed()).toBe("done");
    expect(device.taken()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("wins over the save being handed over right then (D4)", async () => {
    // At any of the waits of the hand-over, which are counted in turns of the promises, also when
    // Firestore already had it.
    for (let turns = 0; turns < 24; turns += 1) {
      for (const stored of [false, true]) {
        device.reset();
        localStorage.clear();
        if (stored) {
          device.serverSets(path, feature.stored("1"));
          await settle();
        }
        hold("1");
        const tab = openTab();
        for (let turn = 0; turn < turns; turn += 1) await Promise.resolve();
        const removed = outcomeOf(tab.remove("x"));
        await settle();
        expect(onServer(), `${String(turns)} ${String(stored)}`).toBeUndefined();
        expect(tab.names()).toEqual([]);
        expect(removed()).toBe("done");
        expect(onDevice()).toEqual([]);
      }
    }
  }, 30_000);

  it("removed twice, is one removal, and both settle once it is made", async () => {
    const tab = stalledOver();
    const outcomes = [outcomeOf(tab.remove("x")), outcomeOf(tab.remove("x"))];
    await settle();
    expect(outcomes.map((each) => each())).toEqual(["waiting", "waiting"]);
    device.start();
    await settle();
    expect(outcomes.map((each) => each())).toEqual(["done", "done"]);
    expect(onServer()).toBeUndefined();
  });

  it("removed in two tabs, settles in neither while it waits", async () => {
    const tab = await notReadyOver();
    const other = openTab({ whenReady: tab.whenReady });
    await settle();
    const outcomes = [outcomeOf(tab.remove("x")), outcomeOf(other.remove("x"))];
    tellOtherTabs(removalKey);
    await settle();
    expect(outcomes.map((each) => each())).toEqual(["waiting", "waiting"]);
    tab.open();
    await settle();
    expect(outcomes.map((each) => each())).toEqual(["done", "done"]);
  });

  it("whose question fails, whatever the error, is asked again and never made blindly (T1c)", async () => {
    for (const code of ["permission-denied", "resource-exhausted", "unavailable"] as const) {
      for (const changed of [false, true]) {
        localStorage.clear();
        device.reset();
        pages += 1;
        const said = `${code} ${String(changed)}`;
        const tab = stalledOver();
        const removed = outcomeOf(tab.remove("x"));
        await settle();
        if (changed) device.serverSets(path, feature.stored("9"));
        const asked = vi
          .spyOn(firestoreModule, "getDocFromServer")
          .mockRejectedValue(new FirebaseError(code, "refused"));
        device.start();
        await settle();
        expect(asked.mock.calls.length, said).toBeGreaterThan(1);
        expect([removed(), onServer(), onDevice()], said).toEqual([
          "waiting",
          changed ? "9" : "1",
          [removalKey],
        ]);
        asked.mockRestore();
        await settle();
        expect([onServer(), tab.names(), onDevice()], said).toEqual(
          changed ? ["9", ["9"], []] : [undefined, [], []],
        );
      }
    }
  });

  it("refused by the server, says so, shows the item again and is not sent again", async () => {
    const tab = stalledOver();
    const removed = outcomeOf(tab.remove("x"));
    device.refuse(() => true);
    device.start();
    await settle();
    expect(removed()).toBe("permission-denied");
    expect(tab.names()).toEqual(["1"]);
    expect(onDevice()).toEqual([]);
    device.refuse(() => false);
    reload();
    await settle();
    expect(onServer()).toBe("1");
  });

  it("never comes from a held value that cannot be read (D3)", async () => {
    device.serverSets(path, feature.stored("1"));
    const marker = { id: "x", removed: true, since: "" };
    for (const draft of [
      { ...marker, removed: "yes" },
      { ...marker, id: "y" },
      { ...marker, since: "another session" },
      { id: "x", removed: true },
      "removed",
      null,
    ]) {
      localStorage.setItem(removalKey, JSON.stringify({ id: "x", draft }));
      const tab = reload();
      await settle();
      expect(tab.names(), JSON.stringify(draft)).toEqual(["1"]);
      expect(onDevice()).toEqual([]);
    }
    expect(onServer()).toBe("1");
  });

  it("is not told as lost by another tab's sign-out once made, and is when dropped (S3)", async () => {
    for (const made of [true, false]) {
      device.reset();
      localStorage.clear();
      const locks = createFakeLockManager();
      const reloadPage = vi.fn();
      const tabs = createTabs(locks, reloadPage);
      device.serverSets(path, feature.stored("1"));
      const { whenReady, open } = gate();
      const tab = openTab({ whenReady, guard: tabs.guard });
      await settle();
      tabs.confirming(tab.remove("x")).catch(() => undefined);
      await settle();
      if (made) {
        open();
        await settle();
        expect(onServer()).toBeUndefined();
      }
      const other = openTab({ whenReady: gate().whenReady });
      const quiet = { subscribe: () => () => undefined };
      const announce = () => {
        createSignOutSignal().announce();
        tellOtherTabs("sportime.signedOut");
      };
      // One that waits for the account holds up that sign-out, which overrules it.
      vi.useFakeTimers();
      const signingOut = signOut(
        {
          auth: {
            signOut: () => {
              announce();
              return Promise.resolve();
            },
          },
          local: createLocalAccountData({
            outboxes: [other],
            discardPendingWrites: other.discard,
            serverHasWrites: () => Promise.resolve(),
            clearCache: () => Promise.resolve(),
            forget: () => undefined,
          }),
          otherTabs: { ...createTabs(locks, () => undefined), ...quiet },
        },
        { force: true },
      );
      await vi.advanceTimersByTimeAsync(10_000);
      await expect(signingOut).resolves.toBe("signedOut");
      expect(tabs.get()).toBe(made ? "idle" : "lostChange");
      expect(onDevice()).toEqual([]);
      if (!made) expect(onServer()).toBe("1");
      vi.useRealTimers();
    }
  });
});

describe.each(editable)("an edit and a removal held here, in %s", (_name, feature) => {
  const { path, removalKey, openTab, reload, hold, onServer, stalledOver, notReadyOver } =
    forFeature(feature);

  it("one still waiting in this page's Firestore when its item is removed is not told as failed (D4)", async () => {
    device.serverSets(path, feature.stored("1"));
    const { whenReady } = gate();
    const other = openTab();
    await settle();
    hold("1");
    // Its Firestore keeps the edit until its start-up ends, while the other tab's works.
    const stalled = openTab({ whenReady });
    let send: () => void = () => undefined;
    const { updateDoc } = firestoreModule;
    vi.spyOn(firestoreModule, "updateDoc").mockImplementationOnce(
      (...args) =>
        new Promise<void>((resolve, reject) => {
          send = () => void updateDoc(...args).then(resolve, reject);
        }),
    );
    await other.flushNow();
    const edited = outcomeOf(stalled.edit("x", "2"));
    void stalled.remove("x");
    await settle();
    tellOtherTabs(removalKey);
    await settle();
    send();
    await settle();
    expect(onServer()).toBeUndefined();
    expect(edited()).toBe("done");
  });

  it("the edit made before it does not keep the item, though the server only has the edit (D4)", async () => {
    // Shown by Firestore, held here, and held here next to an older one on the server.
    for (const how of ["stored", "held"] as const) {
      for (const closed of [false, true]) {
        device.reset();
        localStorage.clear();
        const said = `${how} ${closed ? "closed" : "open"}`;
        const { whenReady, open } = gate();
        device.serverSets(path, feature.stored("1"));
        if (how === "held") {
          // This device's Firestore has it too.
          await settle();
          hold("1");
          device.reload({ stalled: true });
        }
        const tab = how === "stored" ? openTab({ whenReady }) : openTab();
        await settle();
        const edited = outcomeOf(tab.edit("x", "2"));
        const removed = outcomeOf(tab.remove("x"));
        await settle();
        expect(tab.names(), said).toEqual([]);
        const last = closed ? reload() : tab;
        open();
        device.start();
        await settle();
        expect(onServer(), said).toBeUndefined();
        // Superseded, an edit that waited is not sent either.
        if (how === "held") expect(device.taken(), said).not.toContain(path);
        expect(last.names(), said).toEqual([]);
        expect(onDevice(), said).toEqual([]);
        if (!closed) expect([edited(), removed()], said).toEqual(["done", "done"]);
      }
    }
  });

  it("the edit still in Firestore's queue when the server is asked does not keep it either (D4)", async () => {
    device.serverSets(path, feature.stored("1"));
    const first = openTab();
    await settle();
    network.goOffline();
    void first.edit("x", "2");
    await settle();
    const { whenReady } = gate();
    const tab = reload({}, { whenReady });
    await settle();
    expect(tab.names()).toEqual(["2"]);
    void tab.remove("x");
    await settle();
    expect(onServer()).toBe("1");
    device.reload({ stalled: true });
    network.goOnline();
    const later = reload();
    await settle();
    expect(onServer()).toBeUndefined();
    expect(later.names()).toEqual([]);
  });

  it("the edit made after it is refused as of an item that is gone, in any tab (D4)", async () => {
    const tab = await notReadyOver();
    const other = openTab({ whenReady: tab.whenReady });
    await settle();
    void tab.remove("x");
    await settle();
    // Whether or not the browser told the other tab yet.
    const outcomes = [outcomeOf(tab.edit("x", "2")), outcomeOf(other.edit("x", "3"))];
    await settle();
    expect(outcomes.map((each) => each())).toEqual(["not-found", "not-found"]);
    expect(onDevice()).toEqual([removalKey]);
    expect(device.taken()).toEqual([]);
    tab.open();
    await settle();
    expect(onServer()).toBeUndefined();
    expect(onDevice()).toEqual([]);
  });

  it("the edit waiting in another tab when it is made there never brings the item back (D4)", async () => {
    for (const place of ["on the server", "in this device's Firestore", "only held"] as const) {
      device.reset();
      localStorage.clear();
      if (place !== "only held") device.serverSets(path, feature.stored("1"));
      if (place === "in this device's Firestore") await settle();
      hold("1");
      device.reload({ stalled: true });
      const [tab, other] = [openTab(), openTab()];
      const edited = outcomeOf(other.edit("x", "2"));
      await settle();
      const removed = outcomeOf(tab.remove("x"));
      await settle();
      tellOtherTabs(removalKey);
      device.start();
      await settle();
      expect(device.taken(), place).not.toContain(path);
      expect(edited(), place).toBe("done");
      expect(removed(), place).toBe("done");
      expect(onDevice(), place).toEqual([]);
      expect(onServer(), place).toBeUndefined();
    }
  });

  it("the edit that another tab left to be made here is not, once the item is removed (D4)", async () => {
    hold("1");
    const { whenReady, open } = gate();
    // From the second change on, they wait, as while another tab signs out.
    const later = gate();
    let changes = 0;
    const tab = openTab({
      whenReady,
      guard: async (write) => {
        changes += 1;
        if (changes === 2) await later.whenReady();
        return write();
      },
    });
    const edited = outcomeOf(tab.edit("x", "2"));
    await settle();
    // That tab handed Firestore the version before the edit.
    device.serverSets(path, feature.stored("1"));
    await settle();
    open();
    await settle();
    expect([changes, edited()]).toEqual([2, "waiting"]);
    await tab.remove("x");
    later.open();
    await settle();
    expect(edited()).toBe("done");
    expect(device.taken().filter((each) => each === path)).toEqual([]);
    expect(onServer()).toBeUndefined();
  });

  it("the edit made on the server by a tab of the version before, after it, stays (D3)", async () => {
    const tab = await notReadyOver();
    const older = openTab({ older: true });
    await settle();
    const removed = outcomeOf(tab.remove("x"));
    await settle();
    const edited = outcomeOf(older.edit("x", "2"));
    await settle();
    expect(edited()).toBe("done");
    tab.open();
    await settle();
    expect(onServer()).toBe("2");
    expect(tab.names()).toEqual(["2"]);
    expect(removed()).toBe("done");
    expect(onDevice()).toEqual([]);
  });

  it("the edit another device makes stays, though the same as one replaced here before (D3)", async () => {
    const tab = await notReadyOver();
    for (const name of ["2", "3"]) {
      void tab.edit("x", name);
      await settle();
    }
    expect(tab.names()).toEqual(["3"]);
    void tab.remove("x");
    await settle();
    // Firestore had told of the last one made here, so the server had it: changed again since.
    device.serverSets(path, feature.stored("2"));
    tab.open();
    await settle();
    expect(onServer()).toBe("2");
  });

  it("can be edited again once the removal gave way", async () => {
    const tab = await notReadyOver();
    void tab.remove("x");
    device.serverSets(path, feature.stored("2"));
    tab.open();
    await settle();
    expect(tab.names()).toEqual(["2"]);
    await tab.edit("x", "3");
    expect(onServer()).toBe("3");
  });

  it("an edit and a removal made as today, with the account ready, reach the server", async () => {
    const tab = stalledOver();
    device.start();
    await settle();
    await tab.edit("x", "2");
    expect(onServer()).toBe("2");
    await tab.remove("x");
    expect(onServer()).toBeUndefined();
    await expect(tab.edit("x", "3")).rejects.toMatchObject({ code: "not-found" });
    expect(onServer()).toBeUndefined();
  });
});

describe.each(["saved workouts", "routines"])("a page of %s with a removal held (S3)", (name) => {
  const feature = createdFeatures[name]!;
  const { openTab, reload } = forFeature(feature);
  const at = (index: number) => `i${String(index).padStart(2, "0")}`;
  const store = (count: number) => {
    for (let index = 0; index < count; index += 1) {
      const id = at(index);
      device.serverSets(`${feature.collection}/${id}`, {
        ...feature.stored(id),
        createdAt: 1_000 - index,
      });
    }
  };
  const settled = () => act(settle);
  const pageOf = (tab: ReturnType<typeof openTab>) => {
    const { result } = renderHook(() => useNewestList(tab.subscribe, "Loading", 3));
    return {
      names: () => result.current.items?.map((item) => item.name),
      hasMore: () => result.current.hasMore,
      showMore: () => {
        act(() => {
          result.current.showMore();
        });
      },
    };
  };

  it("is never taken for the last one, nor loses Show more, wherever the removal was made", async () => {
    store(8);
    const { whenReady } = gate();
    const tab = openTab({ whenReady });
    const page = pageOf(tab);
    await settled();
    expect(page.names()).toEqual([at(0), at(1), at(2)]);
    await act(async () => {
      void tab.remove(at(0));
      void tab.remove(at(1));
      await settle();
    });
    expect(page.names()).toEqual([at(2), at(3)]);
    expect(page.hasMore()).toBe(true);
    page.showMore();
    await settled();
    expect(page.names()).toEqual([2, 3, 4, 5, 6, 7].map(at).slice(0, 6));

    // Held from an earlier visit, the page asks for as many more, and is whole.
    const later = pageOf(reload({}, { whenReady }));
    await settled();
    expect(later.names()).toEqual([at(2), at(3), at(4)]);
    expect(later.hasMore()).toBe(true);
    later.showMore();
    await settled();
    expect(later.names()).toEqual([2, 3, 4, 5, 6, 7].map(at));
    expect(later.hasMore()).toBe(false);
  });

  it("asks for no more than ever when none is held, and ends when it did", async () => {
    store(3);
    const page = pageOf(openTab());
    await settled();
    expect(page.names()).toEqual([at(0), at(1), at(2)]);
    expect(page.hasMore()).toBe(false);
  });
});

describe("the history with a removal held (S3)", () => {
  const feature = createdFeatures.history!;
  const { openTab, reload, path } = forFeature(feature);
  const DAY = 86_400_000;
  const session = (name: string, finishedAt: number) => ({ ...feature.stored(name), finishedAt });

  it("is not exported, whether it is held before or removed meanwhile", async () => {
    device.serverSets(path, session("1", FINISHED_AT));
    device.serverSets("users/u1/history/y", session("2", FINISHED_AT - DAY));
    const { whenReady } = gate();
    const tab = openTab({ whenReady });
    await settle();
    const log = tab.history!;
    expect((await log.listAll()).map(({ id }) => id)).toEqual(["x", "y"]);
    const meanwhile = log.listAll();
    void tab.remove("x");
    expect((await meanwhile).map(({ id }) => id)).toEqual(["y"]);
    expect((await log.listAll()).map(({ id }) => id)).toEqual(["y"]);
    const later = reload({}, { whenReady }).history!;
    expect((await later.listAll()).map(({ id }) => id)).toEqual(["y"]);
    // Sent while the list was read, which may be from before.
    const last = later.listAll();
    localStorage.removeItem(heldKey(feature.keys.removals, "x"));
    expect((await last).map(({ id }) => id)).toEqual(["y"]);
  });

  it("is not counted, only where the server has it", async () => {
    device.serverSets(path, session("1", FINISHED_AT));
    device.serverSets("users/u1/history/y", session("2", FINISHED_AT - DAY));
    createLocalStorageOutboxStore(feature.keys.saves).put?.({
      id: "unsent",
      draft: { ...feature.draft("3"), finishedAt: FINISHED_AT },
    });
    const { whenReady } = gate();
    const tab = openTab({ whenReady });
    await settle();
    const log = tab.history!;
    const all = [FINISHED_AT - 2 * DAY, FINISHED_AT + 1] as const;
    await expect(log.countFinishedBetween(...all)).resolves.toBe(2);
    void tab.remove("x");
    void tab.remove("unsent");
    await settle();
    await expect(log.countFinishedBetween(...all)).resolves.toBe(1);
    await expect(log.countFinishedBetween(FINISHED_AT, FINISHED_AT + 1)).resolves.toBe(0);
    await expect(log.countFinishedBetween(all[0], FINISHED_AT)).resolves.toBe(1);
    // Changed on another device since, it stays, and counts.
    device.serverSets(path, session("4", FINISHED_AT));
    await expect(log.countFinishedBetween(FINISHED_AT, FINISHED_AT + 1)).resolves.toBe(1);
  });
});

describe("a received routine with a removal held (D5)", () => {
  const feature = createdFeatures.routines!;
  const { path, removalKey, openTab, reload, notReadyOver } = forFeature(feature);
  const COPY = "users/u1/inbox/x";
  const receivedFrom = { uid: "bob", name: "Bob", email: "bob@example.com" };
  const received = {
    id: "x",
    name: "1",
    stages: [{ exercises: [{ name: "Squat", repsMin: 5 }] }],
    createdAt: 1_000,
    receivedFrom,
  };
  beforeEach(() => {
    device.serverSets(path, { ...feature.stored("1"), receivedFrom });
    device.serverSets(COPY, { from: "bob" });
  });

  it("goes with its copy in the inbox, in one write, once sent", async () => {
    device.serverSets(path, { ...feature.stored("1"), receivedFrom });
    const tab = openTab({ whenReady: gate().whenReady });
    await settle();
    void tab.remove("x");
    await settle();
    expect(device.stored(COPY)).toBeDefined();
    device.refuse((each) => each === COPY);
    reload();
    await settle();
    // One write: refused together.
    expect(device.stored(path)).toBeDefined();
    expect(device.stored(COPY)).toBeDefined();
    device.refuse(() => false);
    const last = openTab({ whenReady: gate().whenReady });
    await settle();
    void last.remove("x");
    await settle();
    reload();
    await settle();
    expect(device.stored(path)).toBeUndefined();
    expect(device.stored(COPY)).toBeUndefined();
    expect(device.taken()).toEqual([`-${path}`, `-${COPY}`]);
  });

  it("is not received again while it is held nor after, in any tab, and its copy waits for it", async () => {
    const tab = await notReadyOver();
    device.serverSets(path, { ...feature.stored("1"), receivedFrom });
    const other = openTab({ whenReady: tab.whenReady });
    await settle();
    void tab.remove("x");
    await settle();
    const outcomes = [tab, other].map((each) => outcomeOf(each.routines!.receive(received)));
    tellOtherTabs(removalKey);
    await settle();
    // Not received, so whoever receives does not delete the copy either.
    expect(outcomes.map((each) => each())).toEqual(["waiting", "waiting"]);
    expect(device.stored(COPY)).toBeDefined();
    tab.open();
    await settle();
    expect(device.stored(path)).toBeUndefined();
    const again = [tab, other].map((each) => outcomeOf(each.routines!.receive(received)));
    await settle();
    expect(device.stored(path)).toBeUndefined();
    expect([...outcomes, ...again].map((each) => each())).toEqual(Array(4).fill("waiting"));
  });

  it("is not received after a removal held from an earlier visit was sent", async () => {
    const tab = await notReadyOver();
    void tab.remove("x");
    await settle();
    const later = reload();
    await settle();
    expect(device.stored(path)).toBeUndefined();
    const again = outcomeOf(later.routines!.receive(received));
    await settle();
    expect(again()).toBe("waiting");
    expect(device.stored(path)).toBeUndefined();
  });

  it("is not brought back by a try at receiving it that was waiting for the network", async () => {
    device.serverSets(path, null);
    network.goOffline();
    const tab = openTab({ whenReady: gate().whenReady });
    await settle();
    void tab.routines!.receive(received);
    await settle();
    // Received meanwhile on another device, it is removed here before the next try.
    void tab.remove("x");
    await settle();
    network.goOnline();
    await settle();
    expect(device.taken()).toEqual([]);
    expect(device.stored(path)).toBeUndefined();
  });

  it("goes with its copy though the routine is gone, so it is not received again", async () => {
    const tab = openTab({ whenReady: gate().whenReady });
    await settle();
    void tab.remove("x");
    await settle();
    device.serverSets(path, null);
    reload();
    await settle();
    expect(device.stored(COPY)).toBeUndefined();
    expect(onDevice()).toEqual([]);
  });

  it("is received as ever when nothing of it was removed", async () => {
    device.serverSets(path, null);
    const tab = openTab();
    await tab.routines!.receive(received);
    expect(device.stored(path)).toMatchObject({ name: "1", receivedFrom });
  });
});
