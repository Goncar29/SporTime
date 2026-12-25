import { renderHook, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { signOut } from "../account/application/signOut";
import { createFakeLockManager } from "../account/infrastructure/fakeLockManager";
import { createLocalAccountData } from "../account/infrastructure/localAccountData";
import { createSignOutSignal } from "../account/infrastructure/signOutSignal";
import { device, firestoreModule } from "../history/infrastructure/testing/deviceFirestore";
import type { Routine } from "../routines/domain/routine";
import { createLocalStorageOutboxStore } from "../shared/infrastructure/localStorageOutboxStore";
import { useNewestList } from "../shared/ui/useNewestList";
import {
  createdFeatures,
  createNetwork,
  createTabs,
  FINISHED_AT,
  heldKey,
  onDevice,
  type CreatedFeature,
  type Named,
  type Wiring,
} from "./testing/createdItems";

/**
 * An edit of a saved workout, a routine or a session made here is held until Firestore has it, and
 * one that cannot be made is told (durable-edits S2-S4, D1-D7): the real adapters, wired as main.tsx
 * does, over a Firestore in memory that keeps nothing of a page whose start-up never ended.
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

const wiring = (given: Partial<Wiring> = {}): Wiring => {
  const page = pages;
  const alive = async (waited: Promise<void>) => {
    await waited;
    if (page !== pages) await new Promise(() => undefined);
  };
  const { whenReady = device.whenStarted, ...rest } = given;
  return {
    whenReady: async () => {
      const ready = await whenReady();
      if (page !== pages) await new Promise(() => undefined);
      return ready;
    },
    wait: () => alive(new Promise((resolve) => setTimeout(resolve, 0))),
    connectivity: {
      isOnline: network.connectivity.isOnline,
      whenOnline: () => alive(network.connectivity.whenOnline()),
    },
    ends: { ...createSignOutSignal(), beingDeleted: () => deleting },
    older: false,
    ...rest,
  };
};
/** The browser tells the other tabs of a storage change; here they are the same page. */
const tellOtherTabs = (...keys: string[]) => {
  keys.forEach((key) => {
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: localStorage.getItem(key) }));
  });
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

function forFeature(feature: CreatedFeature) {
  const path = `${feature.collection}/x`;
  const editKey = heldKey(feature.keys.edits, "x");
  const saveKey = heldKey(feature.keys.saves, "x");
  const removalKey = heldKey(feature.keys.removals, "x");
  const openTab = (given?: Partial<Wiring>) => {
    const opened = feature.open(wiring(given));
    let list: Named[] | null = null;
    /** Every name the item was ever listed by, as they changed. */
    const shown: string[] = [];
    opened.subscribe(
      (items) => {
        list = items;
        const name = items.find(({ id }) => id === "x")?.name ?? "";
        if (shown.at(-1) !== name) shown.push(name);
      },
      () => undefined,
    );
    return { ...opened, shown, names: () => list && (list as Named[]).map(({ name }) => name) };
  };
  /** A tab whose start-up stalls while the others work: its Firestore tells nothing at all. */
  const openStalledTab = (given: Partial<Wiring> = {}) => {
    const telling = vi.spyOn(firestoreModule, "onSnapshot");
    telling.mockImplementation(() => () => undefined);
    const tab = openTab({ whenReady: gate().whenReady, ...given });
    telling.mockRestore();
    return tab;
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
  const reset = () => {
    localStorage.clear();
    device.reset();
    network = createNetwork();
    pages += 1;
  };
  /**
   * The server has the item and a page whose start-up stalls shows it, from its outbox, which
   * another tab emptied since: what S2 is about.
   */
  const stalledOver = (name = "1") => {
    device.serverSets(path, feature.stored(name));
    hold(name);
    const tab = reload({ stalled: true });
    localStorage.removeItem(saveKey);
    return tab;
  };
  /** The server has the item and Firestore told of it, but the account is not ready. */
  const notReadyOver = async (name = "1", given: Partial<Wiring> = {}) => {
    device.serverSets(path, feature.stored(name));
    const { whenReady, open } = gate();
    const tab = openTab({ whenReady, ...given });
    await settle();
    return { ...tab, open, whenReady };
  };
  /** How many times the server took a write of the item. */
  const writes = () => device.taken().filter((each) => each === path).length;
  return {
    path,
    editKey,
    saveKey,
    removalKey,
    openTab,
    openStalledTab,
    reload,
    hold,
    onServer,
    reset,
    stalledOver,
    notReadyOver,
    writes,
  };
}

const every = Object.entries(createdFeatures);
const accountDataOf = (tab: { flushNow: () => Promise<number>; discard: () => void }) =>
  createLocalAccountData({
    outboxes: [tab],
    discardPendingWrites: tab.discard,
    serverHasWrites: () => Promise.resolve(),
    clearCache: () => Promise.resolve(),
    forget: () => undefined,
  });

describe.each(every)("an edit held here, in %s (S2, S3)", (_name, feature) => {
  const {
    path,
    editKey,
    saveKey,
    removalKey,
    openTab,
    openStalledTab,
    reload,
    hold,
    onServer,
    reset,
    stalledOver,
    notReadyOver,
    writes,
  } = forFeature(feature);

  it("is sent once after the app was closed during a stalled start-up (S2)", async () => {
    const tab = stalledOver();
    expect(tab.names()).toEqual(["1"]);
    const edited = outcomeOf(tab.edit("x", "2"));
    await settle();
    expect(tab.names()).toEqual(["2"]);
    expect(onDevice()).toEqual([editKey]);
    expect(edited()).toBe("waiting");
    expect(onServer()).toBe("1");

    const later = reload();
    await settle();
    expect(onServer()).toBe("2");
    expect(later.names()).toEqual(["2"]);
    expect(later.unmade()).toEqual([]);
    expect(onDevice()).toEqual([]);
    expect(writes()).toBe(1);
    await expect(later.flushNow()).resolves.toBe(0);
    reload();
    await settle();
    expect(writes()).toBe(1);
  });

  it("settles once the server has it, when the start-up ends", async () => {
    const tab = stalledOver();
    const edited = outcomeOf(tab.edit("x", "2"));
    device.start();
    await settle();
    expect(edited()).toBe("done");
    expect(onServer()).toBe("2");
    // Never as before the edit, not even while it was being sent.
    expect(tab.shown).toEqual(["1", "2"]);
    expect(onDevice()).toEqual([]);
    expect(writes()).toBe(1);
  });

  it("is still held and shown over reloads, stalled or offline, and goes by itself once online (S3)", async () => {
    void stalledOver().edit("x", "2");
    await settle();
    const stalled = reload({ stalled: true });
    expect(stalled.names()).toEqual(["2"]);
    network.goOffline();
    const offline = reload();
    await settle();
    expect(offline.names()).toEqual(["2"]);
    expect(onDevice()).toEqual([editKey]);
    expect(onServer()).toBe("1");
    network.goOnline();
    await settle();
    expect(onServer()).toBe("2");
    expect(offline.names()).toEqual(["2"]);
    expect(onDevice()).toEqual([]);
  });

  it("shows here at once, and in another tab once told, over what Firestore tells (S3)", async () => {
    const tab = await notReadyOver();
    const other = openTab({ whenReady: tab.whenReady });
    await settle();
    void tab.edit("x", "2");
    expect(tab.names()).toEqual(["2"]);
    expect(other.names()).toEqual(["1"]);
    tellOtherTabs(editKey);
    expect(other.names()).toEqual(["2"]);
    expect(onServer()).toBe("1");
  });

  it("counts as unsent for a sign-out, like a held save, and a discard leaves nothing (S3, D2)", async () => {
    stalledOver();
    const tab = reload({}, { whenReady: () => Promise.resolve(false) });
    void tab.edit("x", "2");
    await expect(tab.flushNow()).resolves.toBe(1);
    const local = accountDataOf(tab);
    await expect(local.sendPending()).resolves.toBe("unsent");
    expect(onDevice()).toEqual([editKey]);
    local.discardPending();
    expect(onDevice()).toEqual([]);
    await expect(local.sendPending()).resolves.toBe("sent");
    expect(onServer()).toBe("1");
  });

  it("a sign-out sends it first, also while holding the account's lock itself (S3)", async () => {
    void stalledOver().edit("x", "2");
    await settle();
    const tab = reload({ stalled: true }, { guard: () => new Promise(() => undefined) });
    device.start();
    await expect(accountDataOf(tab).sendPending()).resolves.toBe("sent");
    // Firestore has it, which is what is waited for next.
    await settle();
    expect(onServer()).toBe("2");
    expect(onDevice()).toEqual([]);
  });

  it("still shows while Firestore is slow to take it, whatever is told meanwhile (S3)", async () => {
    const tab = await notReadyOver();
    const waits = () => new Promise<never>(() => undefined);
    const spies = [
      vi.spyOn(firestoreModule, "updateDoc").mockImplementation(waits),
      vi.spyOn(firestoreModule, "getDocFromCache").mockImplementation(waits),
    ];
    void tab.edit("x", "2");
    tab.open();
    await settle();
    expect(spies[0]).toHaveBeenCalledOnce();
    tellOtherTabs(editKey);
    expect(tab.names()).toEqual(["2"]);
  });

  it("a sign-out waits for the server to say whether it may be made (S3)", async () => {
    void stalledOver().edit("x", "2");
    await settle();
    device.holdServerReads();
    const tab = reload();
    await settle();
    let result = "";
    void accountDataOf(tab)
      .sendPending()
      .then((sent) => (result = sent));
    await settle();
    expect(result).toBe("");
    device.answerServerReads();
    await settle();
    expect(result).toBe("sent");
    expect(onServer()).toBe("2");
  });

  it("made with the account ready goes to Firestore at once, asking nothing, offline too (D4)", async () => {
    device.serverSets(path, feature.stored("1"));
    const tab = openTab();
    await settle();
    device.holdServerReads();
    const edited = outcomeOf(tab.edit("x", "2"));
    await settle();
    expect([onServer(), edited()]).toEqual(["2", "done"]);
    network.goOffline();
    const later = outcomeOf(tab.edit("x", "3"));
    await settle();
    expect(tab.names()).toEqual(["3"]);
    expect(later()).toBe("waiting");
    // Firestore has it, so nothing of it is unsent for this device.
    await expect(tab.flushNow()).resolves.toBe(0);
    const reloaded = reload();
    network.goOnline();
    await settle();
    expect(onServer()).toBe("3");
    device.answerServerReads();
    await settle();
    expect(reloaded.unmade()).toEqual([]);
    expect(onDevice()).toEqual([]);
    expect(writes()).toBe(2);
  });

  it("made again before it was sent, only the last is, and each edit settles (D5)", async () => {
    const tab = await notReadyOver();
    const outcomes = ["2", "3", "4"].map((name) => outcomeOf(tab.edit("x", name)));
    await settle();
    expect(tab.names()).toEqual(["4"]);
    expect(outcomes.at(-1)!()).toBe("waiting");
    tab.open();
    await settle();
    expect(onServer()).toBe("4");
    expect(writes()).toBe(1);
    expect(outcomes.map((each) => each())).toEqual(["done", "done", "done"]);
  });

  it("made again with the account ready while one still waits, the last wins and still asks first (D4, D5)", async () => {
    for (const elsewhere of [false, true]) {
      reset();
      const tab = await notReadyOver();
      void tab.edit("x", "2");
      await settle();
      device.holdServerReads();
      if (elsewhere) device.serverSets(path, feature.stored("9"));
      tab.open();
      await settle();
      const last = outcomeOf(tab.edit("x", "3"));
      await settle();
      expect(tab.names()).toEqual(["3"]);
      device.answerServerReads();
      await settle();
      expect(onServer()).toBe(elsewhere ? "9" : "3");
      expect(last()).toBe(elsewhere ? "changed-elsewhere" : "done");
      expect(writes()).toBe(elsewhere ? 0 : 1);
      expect(onDevice()).toEqual([]);
    }
  });

  it("of a save still held here, that another tab sent before it, is made on the next visit (S2)", async () => {
    device.serverSets(path, feature.stored("1"));
    await settle();
    // This device's Firestore has the version before the edit.
    hold("1");
    void reload({ stalled: true }).edit("x", "2");
    await settle();
    const later = reload();
    await settle();
    expect(onServer()).toBe("2");
    expect(later.names()).toEqual(["2"]);
    expect(later.unmade()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("of a save another tab sent waits like any change while a tab signs out, but not for its own (S3)", async () => {
    for (const signsOut of ["another tab", "this one"] as const) {
      reset();
      hold("1");
      const { whenReady, open } = gate();
      const lock = gate();
      let changes = 0;
      const tab = openTab({
        whenReady,
        guard: async (write) => {
          changes += 1;
          if (changes === 2) await lock.whenReady();
          return write();
        },
      });
      const edited = outcomeOf(tab.edit("x", "2"));
      await settle();
      device.serverSets(path, feature.stored("1"));
      await settle();
      open();
      await settle();
      // Held all along, so closing the app now would not lose it.
      expect(onDevice(), signsOut).toEqual([editKey]);
      expect(onServer(), signsOut).toBe("1");
      if (signsOut === "this one") {
        await expect(tab.flushNow()).resolves.toBe(0);
        await settle();
        expect(onServer()).toBe("2");
      }
      lock.open();
      await settle();
      expect(onServer(), signsOut).toBe("2");
      expect(edited(), signsOut).toBe("done");
      expect(writes(), signsOut).toBe(1);
      expect(tab.unmade()).toEqual([]);
    }
  });

  it("left next to its save by a page closed in between, is not taken for one of an item gone", async () => {
    hold("1");
    void reload({ stalled: true }).edit("x", "2");
    await settle();
    const { draft } = JSON.parse(localStorage.getItem(saveKey)!) as { draft: object };
    const edit = { id: "x", edited: draft, was: [feature.draft("1")], mark: "m", given: false };
    localStorage.setItem(editKey, JSON.stringify({ id: "x", draft: { ...edit, since: "" } }));
    const tab = reload();
    await settle();
    expect(onServer()).toBe("2");
    expect(tab.unmade()).toEqual([]);
    expect(tab.names()).toEqual(["2"]);
    expect(writes()).toBe(1);
    expect(onDevice()).toEqual([]);
  });

  it("of a save still held here, never sent, creates the item, once", async () => {
    hold("1");
    void reload({ stalled: true }).edit("x", "2");
    await settle();
    const later = reload();
    await settle();
    expect(onServer()).toBe("2");
    expect(writes()).toBe(1);
    expect(later.unmade()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("of a save still held here does not replace a change made elsewhere since, and says so (D4, S4)", async () => {
    for (const closed of [false, true]) {
      reset();
      device.serverSets(path, feature.stored("1"));
      await settle();
      hold("1");
      const tab = reload({ stalled: true });
      const edited = outcomeOf(tab.edit("x", "2"));
      await settle();
      device.serverSets(path, feature.stored("9"));
      const last = closed ? reload() : tab;
      device.start();
      await settle();
      expect(onServer(), String(closed)).toBe("9");
      expect(last.names()).toEqual(["9"]);
      expect(last.unmade()).toEqual(closed ? [{ id: "x", name: "1", why: "changed" }] : []);
      if (!closed) expect(edited()).toBe("changed-elsewhere");
    }
  });

  it("is under a key of its own, which the version before never reads nor drops (D2)", async () => {
    void stalledOver().edit("x", "2");
    await settle();
    const older = reload({}, { older: true, whenReady: gate().whenReady });
    await settle();
    expect(older.names()).toEqual(["1"]);
    expect(onDevice()).toEqual([editKey]);
    // It signs out without erasing the edit, which ends with its session all the same.
    createLocalStorageOutboxStore(feature.keys.saves).save([]);
    createSignOutSignal().announce();
    const later = reload();
    expect(onDevice()).toEqual([]);
    await settle();
    expect(later.names()).toEqual(["1"]);
    expect(later.unmade()).toEqual([]);
    expect(writes()).toBe(0);
  });

  it("is never taken from a held value that cannot be read", async () => {
    device.serverSets(path, feature.stored("1"));
    const made = {
      id: "x",
      edited: feature.draft("2"),
      was: [feature.draft("1")],
      mark: "m",
      given: false,
    };
    for (const draft of [
      { ...made, since: "another session" },
      { ...made, id: "y", since: "" },
      { ...made, edited: undefined, since: "" },
      { ...made, edited: "2", since: "" },
      { ...made, edited: {}, since: "" },
      { ...made, was: "1", since: "" },
      { ...made, given: undefined, since: "" },
      { ...made, more: true, since: "" },
      "edited",
      null,
    ]) {
      localStorage.setItem(editKey, JSON.stringify({ id: "x", draft }));
      const tab = reload();
      await settle();
      expect(tab.names(), JSON.stringify(draft)).toEqual(["1"]);
      expect(onDevice(), JSON.stringify(draft)).toEqual([]);
    }
    expect(onServer()).toBe("1");
  });

  describe("asks the server first (D3, D4), and is told when it cannot be made (S4)", () => {
    it("leaves a change made elsewhere since, and tells whoever made the edit", async () => {
      for (const how of ["not ready", "stalled"] as const) {
        reset();
        const start = () => {
          device.start();
        };
        const { open, ...tab } =
          how === "stalled" ? { ...stalledOver(), open: start } : await notReadyOver();
        const edited = outcomeOf(tab.edit("x", "2"));
        await settle();
        device.serverSets(path, feature.stored("9"));
        open();
        await settle();
        expect(onServer(), how).toBe("9");
        expect(tab.names(), how).toEqual(["9"]);
        expect(edited(), how).toBe("changed-elsewhere");
        // Told by its own promise, so not again.
        expect(tab.unmade(), how).toEqual([]);
        expect(reload().unmade(), how).toEqual([]);
        expect(onDevice(), how).toEqual([]);
        expect(writes(), how).toBe(0);
      }
    });

    it("tells it on the next visit when the app was closed, until dismissed, and never again", async () => {
      void stalledOver().edit("x", "2");
      await settle();
      device.serverSets(path, feature.stored("9"));
      const notice = [{ id: "x", name: "1", why: "changed" }];
      const later = reload();
      await settle();
      expect(onServer()).toBe("9");
      expect(later.names()).toEqual(["9"]);
      expect(later.unmade()).toEqual(notice);
      await expect(later.flushNow()).resolves.toBe(0);
      const other = openTab();
      expect(other.unmade()).toEqual(notice);
      const last = reload({ stalled: true });
      expect(last.unmade()).toEqual(notice);
      last.dismiss("x");
      expect(last.unmade()).toEqual([]);
      expect(onDevice()).toEqual([]);
      const after = reload();
      await settle();
      expect(after.unmade()).toEqual([]);
      expect(writes()).toBe(0);
    });

    it("never brings back one deleted elsewhere, and says it is gone (D3)", async () => {
      for (const closed of [false, true]) {
        reset();
        const tab = stalledOver();
        const edited = outcomeOf(tab.edit("x", "2"));
        await settle();
        device.serverSets(path, null);
        const updates = vi.spyOn(firestoreModule, "updateDoc");
        const last = closed ? reload() : tab;
        device.start();
        await settle();
        expect(updates).not.toHaveBeenCalled();
        expect(onServer(), String(closed)).toBeUndefined();
        expect(last.names(), String(closed)).toEqual([]);
        expect(last.unmade()).toEqual(closed ? [{ id: "x", name: "1", why: "gone" }] : []);
        if (!closed) expect(edited()).toBe("not-found");
        expect(device.taken()).toEqual([]);
      }
    });

    it("is not made over one this device knows nothing of", async () => {
      device.serverSets(path, feature.stored("9"));
      const tab = reload({ stalled: true });
      const edited = outcomeOf(tab.edit("x", "2"));
      device.start();
      await settle();
      expect(onServer()).toBe("9");
      expect(edited()).toBe("changed-elsewhere");
    });

    it("is not made when only some of the versions it kept can be read, unless one is there", async () => {
      for (const there of ["1", "9"]) {
        reset();
        device.serverSets(path, feature.stored(there));
        const was = [null, { nothing: 1 }, feature.draft("1")];
        const draft = {
          id: "x",
          edited: feature.draft("2"),
          was,
          mark: "m",
          given: false,
          since: "",
        };
        localStorage.setItem(editKey, JSON.stringify({ id: "x", draft }));
        const tab = reload();
        await settle();
        expect(onServer()).toBe(there === "1" ? "2" : "9");
        expect(tab.unmade()).toEqual(there === "1" ? [] : [{ id: "x", name: "1", why: "changed" }]);
      }
    });

    it("is not written again when the server has it already, nor told as lost", async () => {
      for (const closed of [false, true]) {
        reset();
        const tab = stalledOver();
        const edited = outcomeOf(tab.edit("x", "2"));
        await settle();
        device.serverSets(path, feature.storedEdited("2"));
        const last = closed ? reload() : tab;
        device.start();
        await settle();
        expect(writes()).toBe(0);
        expect(last.unmade()).toEqual([]);
        expect(onDevice()).toEqual([]);
        if (!closed) expect(edited()).toBe("done");
      }
    });

    it("refused by the server, tells whoever made it, or the next visit", async () => {
      for (const closed of [false, true]) {
        reset();
        const tab = stalledOver();
        const edited = outcomeOf(tab.edit("x", "2"));
        await settle();
        device.refuse(() => true);
        const last = closed ? reload() : tab;
        device.start();
        await settle();
        expect(onServer()).toBe("1");
        expect(last.names()).toEqual(["1"]);
        expect(last.unmade()).toEqual(closed ? [{ id: "x", name: "1", why: "refused" }] : []);
        if (!closed) expect(edited()).toBe("permission-denied");
        device.refuse(() => false);
        const after = reload();
        await settle();
        expect(onServer()).toBe("1");
        expect(after.unmade()).toHaveLength(closed ? 1 : 0);
      }
    });

    it("replaced while the server is asked why it refused it, is not told, nor is the later one lost", async () => {
      for (const later of ["edit", "remove"] as const) {
        reset();
        void stalledOver().edit("x", "2");
        await settle();
        device.refuse(() => true);
        const { getDocFromServer } = firestoreModule;
        // From the second question on, which is why it was refused.
        const reads = vi.spyOn(firestoreModule, "getDocFromServer");
        reads.mockImplementationOnce((ref) => {
          const answer = getDocFromServer(ref);
          device.holdServerReads();
          return answer;
        });
        device.holdServerReads();
        const tab = reload();
        await settle();
        reads.mockRestore();
        device.answerServerReads();
        device.holdServerReads();
        await settle();
        expect(onServer(), later).toBe("1");
        device.refuse(() => false);
        await (later === "edit" ? tab.edit("x", "3") : tab.remove("x"));
        device.answerServerReads();
        await settle();
        expect(tab.unmade(), later).toEqual([]);
        expect(onServer(), later).toBe(later === "edit" ? "3" : undefined);
        expect(onDevice(), later).toEqual([]);
      }
    });

    it("that another tab gave to Firestore while the server was asked, is left to that tab", async () => {
      void stalledOver().edit("x", "2");
      await settle();
      device.holdServerReads();
      const tab = reload();
      await settle();
      const held = localStorage.getItem(editKey)!;
      localStorage.setItem(editKey, held.replace('"given":false', '"given":true'));
      tellOtherTabs(editKey);
      device.answerServerReads();
      await settle();
      expect(writes()).toBe(0);
      expect(tab.unmade()).toEqual([]);
      expect(onDevice()).toEqual([editKey]);
    });

    it("refused long after Firestore took it, with the app closed meanwhile, is told too", async () => {
      for (const [why, ready] of [
        ["gone", true],
        ["refused", true],
        ["gone", false],
      ] as const) {
        reset();
        const said = `${why} ${String(ready)}`;
        device.serverSets(path, feature.stored("1"));
        const tab = ready ? openTab() : await notReadyOver();
        await settle();
        if (ready) {
          network.goOffline();
          void tab.edit("x", "2");
        } else {
          // Given to Firestore once the server was asked, and then the connection is lost.
          device.holdServerReads();
          void tab.edit("x", "2");
          await settle();
          (tab as unknown as { open: () => void }).open();
          await settle();
          device.answerServerReads();
          for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
          network.goOffline();
        }
        await settle();
        const offline = reload();
        await settle();
        if (ready) expect(offline.names(), said).toEqual(["2"]);
        expect(offline.unmade(), said).toEqual([]);
        if (why === "gone") device.serverSets(path, null);
        else device.refuse(() => true);
        network.goOnline();
        await settle();
        expect(onServer(), said).toBe(why === "gone" ? undefined : "1");
        expect(offline.unmade(), said).toEqual([{ id: "x", name: "1", why }]);
        // Once.
        offline.dismiss("x");
        const later = reload();
        await settle();
        expect(later.unmade(), said).toEqual([]);
        expect(onDevice(), said).toEqual([]);
      }
    });

    it("made, and changed elsewhere before this device was opened again, is not told as lost", async () => {
      device.serverSets(path, feature.stored("1"));
      const tab = openTab();
      await settle();
      network.goOffline();
      void tab.edit("x", "2");
      await settle();
      // Firestore sends it on a visit that ends before this app hears of it.
      device.reload();
      pages += 1;
      network.goOnline();
      await settle();
      expect(onServer()).toBe("2");
      device.serverSets(path, feature.stored("9"));
      const later = reload();
      await settle();
      expect(onServer()).toBe("9");
      expect(later.unmade()).toEqual([]);
      expect(onDevice()).toEqual([]);
    });

    it("a later change of the item takes its notice away", async () => {
      for (const change of ["edit", "remove"] as const) {
        reset();
        void stalledOver().edit("x", "2");
        await settle();
        device.serverSets(path, feature.stored("9"));
        const later = reload();
        await settle();
        expect(later.unmade()).toHaveLength(1);
        await (change === "edit" ? later.edit("x", "3") : later.remove("x"));
        expect(later.unmade()).toEqual([]);
        expect(onServer()).toBe(change === "edit" ? "3" : undefined);
        expect(onDevice()).toEqual([]);
      }
    });

    it("a notice is never written after a discard or a sign-out elsewhere, and ends with them (D2)", async () => {
      for (const how of [
        "discarded",
        "signed out",
        "told, discarded",
        "told, signed out",
      ] as const) {
        reset();
        void stalledOver().edit("x", "2");
        await settle();
        device.serverSets(path, feature.stored("9"));
        const isTold = how.startsWith("told");
        if (!isTold) device.holdServerReads();
        const later = reload();
        await settle();
        if (isTold) expect(later.unmade()).toHaveLength(1);
        if (how.endsWith("discarded")) later.discard();
        else createSignOutSignal().announce();
        device.answerServerReads();
        await settle();
        expect(later.unmade(), how).toEqual([]);
        if (how.endsWith("discarded")) expect(onDevice(), how).toEqual([]);
        const after = reload();
        await settle();
        expect(after.unmade(), how).toEqual([]);
        expect(onDevice(), how).toEqual([]);
        expect(onServer(), how).toBe("9");
      }
    });

    it("one lost while signing out counts as unsent, so the user is told before it is erased", async () => {
      void stalledOver().edit("x", "2");
      await settle();
      device.serverSets(path, feature.stored("9"));
      const tab = reload({ stalled: true });
      device.start();
      const local = accountDataOf(tab);
      await expect(local.sendPending()).resolves.toBe("unsent");
      expect(tab.unmade()).toHaveLength(1);
      await expect(local.sendPending()).resolves.toBe("sent");
    });

    it("while the server cannot be asked it waits, and nothing else waits behind it", async () => {
      void stalledOver().edit("x", "2");
      await settle();
      device.holdServerReads();
      const tab = reload();
      await settle();
      expect(onDevice()).toEqual([editKey]);
      const added = outcomeOf(tab.add("5"));
      await settle();
      expect(added()).toBe("done");
      expect([...tab.names()!].sort()).toEqual(["2", "5"]);
      device.answerServerReads();
      await settle();
      expect(onServer()).toBe("2");
    });
  });

  describe("with a removal of the item (D5)", () => {
    it("made after it, in any tab, the item goes and the edit is neither made nor told", async () => {
      for (const where of ["here", "another tab"] as const) {
        for (const answered of ["before", "after", "closed"] as const) {
          reset();
          const said = `${where} ${answered}`;
          const tab = await notReadyOver();
          const other = openTab({ whenReady: tab.whenReady });
          await settle();
          const edited = outcomeOf(tab.edit("x", "2"));
          await settle();
          if (answered === "after") {
            device.holdServerReads();
            tab.open();
            await settle();
          }
          const remover = where === "here" ? tab : other;
          const removed = outcomeOf(remover.remove("x"));
          await settle();
          tellOtherTabs(removalKey, editKey);
          expect(tab.names(), said).toEqual([]);
          const last = answered === "closed" ? reload() : tab;
          tab.open();
          await settle();
          device.answerServerReads();
          await settle();
          expect(onServer(), said).toBeUndefined();
          expect(writes(), said).toBe(0);
          expect(last.unmade(), said).toEqual([]);
          expect(onDevice(), said).toEqual([]);
          if (answered !== "closed") {
            expect([edited(), removed()], said).toEqual(["done", "done"]);
          }
        }
      }
    });

    it("and one the removal beat though both are left on the device is erased with it", async () => {
      const tab = await notReadyOver();
      void tab.edit("x", "2");
      await settle();
      const edit = localStorage.getItem(editKey)!;
      void tab.remove("x");
      await settle();
      // As a page closed in between leaves them.
      localStorage.setItem(editKey, edit);
      const later = reload();
      expect(later.names() ?? []).toEqual([]);
      await settle();
      expect(onServer()).toBeUndefined();
      expect(later.unmade()).toEqual([]);
      expect(onDevice()).toEqual([]);
    });

    it("made before it, the edit is refused and nothing of it is held", async () => {
      const tab = await notReadyOver();
      void tab.remove("x");
      await settle();
      await expect(tab.edit("x", "2")).rejects.toMatchObject({ code: "not-found" });
      expect(onDevice()).toEqual([removalKey]);
      tab.open();
      await settle();
      expect(onServer()).toBeUndefined();
      expect(tab.unmade()).toEqual([]);
    });

    it("that gives way to a change made elsewhere does not bring the edit back", async () => {
      const tab = await notReadyOver();
      void tab.edit("x", "2");
      void tab.remove("x");
      await settle();
      device.serverSets(path, feature.stored("9"));
      tab.open();
      await settle();
      expect(onServer()).toBe("9");
      expect(tab.names()).toEqual(["9"]);
      expect(onDevice()).toEqual([]);
    });
  });

  describe("with another tab", () => {
    it("is sent by it once told, and settles where it was made, still shown there (S3)", async () => {
      device.serverSets(path, feature.stored("1"));
      hold("1");
      device.reload({ stalled: true });
      const tab = openTab();
      localStorage.removeItem(saveKey);
      const edited = outcomeOf(tab.edit("x", "2"));
      await settle();
      expect(edited()).toBe("waiting");
      // The other tab's start-up had ended.
      device.start();
      const ready = openTab();
      tellOtherTabs(editKey);
      await settle();
      expect(onServer()).toBe("2");
      expect(ready.names()).toEqual(["2"]);
      tellOtherTabs(editKey);
      await settle();
      expect(edited()).toBe("done");
      expect(tab.names()).toEqual(["2"]);
      expect(writes()).toBe(1);
    });

    it("that sent it, a page still stalled neither loses sight of it nor is wrong at a sign-out (S3)", async () => {
      device.serverSets(path, feature.stored("1"));
      const ready = openTab();
      await settle();
      hold("1");
      const locks = createFakeLockManager();
      const reloadPage = vi.fn();
      const tabs = createTabs(locks, reloadPage);
      const stalled = openStalledTab({ guard: tabs.guard });
      localStorage.removeItem(saveKey);
      expect(stalled.names()).toEqual(["1"]);
      const edited = outcomeOf(tabs.confirming(stalled.edit("x", "2")));
      await settle();
      tellOtherTabs(editKey);
      await settle();
      expect(onServer()).toBe("2");
      expect(ready.names()).toEqual(["2"]);
      tellOtherTabs(editKey);
      await settle();
      expect(stalled.names()).toEqual(["2"]);
      expect(edited()).toBe("done");
      createSignOutSignal().announce();
      tellOtherTabs("sportime.signedOut");
      expect(tabs.get()).toBe("idle");
      expect(reloadPage).toHaveBeenCalledOnce();
    });

    it("that made an edit this one was only told of, the last one here still wins (D5)", async () => {
      for (const change of ["edit", "remove"] as const) {
        reset();
        device.serverSets(path, feature.stored("1"));
        const ready = openTab();
        await settle();
        hold("1");
        const start = gate();
        const stalled = openStalledTab({ whenReady: start.whenReady });
        localStorage.removeItem(saveKey);
        const edited = ready.edit("x", "2");
        // The browser tells the other tab of what this one held for a moment.
        tellOtherTabs(editKey);
        await edited;
        await settle();
        expect(onServer()).toBe("2");
        const last = outcomeOf(change === "edit" ? stalled.edit("x", "3") : stalled.remove("x"));
        start.open();
        await settle();
        expect(last(), change).toBe("done");
        expect(onServer(), change).toBe(change === "edit" ? "3" : undefined);
        expect(stalled.unmade()).toEqual([]);
      }
    });

    it("whose edit is still unanswered when this one opens, the last one here still wins (D5)", async () => {
      device.serverSets(path, feature.stored("1"));
      const ready = openTab();
      await settle();
      network.goOffline();
      void ready.edit("x", "2");
      await settle();
      const start = gate();
      const last = outcomeOf(openStalledTab({ whenReady: start.whenReady }).edit("x", "3"));
      network.goOnline();
      await settle();
      expect(onServer()).toBe("2");
      start.open();
      await settle();
      expect(last()).toBe("done");
      expect(onServer()).toBe("3");
    });

    it("that removed the item, or found the edit cannot be made, a stalled page shows it no more", async () => {
      for (const how of ["removed", "not made"] as const) {
        reset();
        device.serverSets(path, feature.stored("1"));
        const ready = openTab();
        await settle();
        hold("1");
        const stalled = openStalledTab();
        localStorage.removeItem(saveKey);
        const edited = outcomeOf(stalled.edit("x", "2"));
        await settle();
        expect(stalled.names(), how).toEqual(["2"]);
        if (how === "removed") {
          void ready.remove("x");
          tellOtherTabs(removalKey, editKey);
        } else {
          device.serverSets(path, feature.stored("9"));
          tellOtherTabs(editKey);
        }
        await settle();
        tellOtherTabs(editKey);
        expect(stalled.names(), how).toEqual([]);
        expect(stalled.unmade(), how).toHaveLength(how === "removed" ? 0 : 1);
        expect(edited(), how).toBe("done");
      }
    });

    it("the last edit wins, whichever tab is ready first, and both settle (D5)", async () => {
      for (const first of ["earlier", "later"] as const) {
        reset();
        const [one, two] = [gate(), gate()];
        device.serverSets(path, feature.stored("1"));
        const [a, b] = [
          openTab({ whenReady: one.whenReady }),
          openTab({ whenReady: two.whenReady }),
        ];
        await settle();
        const outcomes = [outcomeOf(a.edit("x", "2")), outcomeOf(b.edit("x", "3"))];
        tellOtherTabs(editKey);
        await settle();
        expect([a.names(), b.names()], first).toEqual([["3"], ["3"]]);
        for (const go of first === "earlier" ? [one.open, two.open] : [two.open, one.open]) {
          go();
          await settle();
          tellOtherTabs(editKey);
          await settle();
        }
        expect(onServer(), first).toBe("3");
        expect(writes(), first).toBe(1);
        expect(
          outcomes.map((each) => each()),
          first,
        ).toEqual(["done", "done"]);
        expect([a.unmade(), b.unmade()], first).toEqual([[], []]);
        expect(onDevice(), first).toEqual([]);
      }
    });

    it("that edits the item with its account ready, the edit still waiting never undoes it (D5)", async () => {
      const tab = await notReadyOver();
      void tab.edit("x", "2");
      await settle();
      const ready = openTab();
      // Not even told of the edit that waits.
      void ready.edit("x", "3");
      await settle();
      expect(onServer()).toBe("3");
      tab.open();
      await settle();
      expect(onServer()).toBe("3");
      expect([tab.unmade(), ready.unmade()]).toEqual([[], []]);
      expect(onDevice()).toEqual([]);
    });

    it("of the version before that edits or deletes the item, its change stays and the edit is told", async () => {
      for (const change of ["edit", "remove"] as const) {
        for (const closed of [false, true]) {
          reset();
          const said = `${change} ${String(closed)}`;
          const tab = await notReadyOver();
          const older = openTab({ older: true });
          await settle();
          const edited = outcomeOf(tab.edit("x", "2"));
          await settle();
          await (change === "edit" ? older.edit("x", "3") : older.remove("x"));
          await settle();
          const last = closed ? reload() : tab;
          tab.open();
          await settle();
          expect(onServer(), said).toBe(change === "edit" ? "3" : undefined);
          const why = change === "edit" ? "changed" : "gone";
          expect(last.unmade(), said).toEqual(closed ? [{ id: "x", name: "1", why }] : []);
          if (!closed) {
            expect(edited(), said).toBe(change === "edit" ? "changed-elsewhere" : "not-found");
          }
        }
      }
    });

    it("that finds it cannot be made tells it once, and it settles where it was made (S4)", async () => {
      const tab = await notReadyOver();
      const edited = outcomeOf(tab.edit("x", "2"));
      await settle();
      device.serverSets(path, feature.stored("9"));
      const ready = openTab();
      await settle();
      tellOtherTabs(editKey, heldKey("sportime.outbox.unrelated.u1", "x"));
      await settle();
      expect(ready.unmade()).toHaveLength(1);
      expect(tab.unmade()).toHaveLength(1);
      expect(edited()).toBe("done");
      tab.open();
      await settle();
      expect(edited()).toBe("done");
      ready.dismiss("x");
      expect(tab.unmade()).toEqual([]);
    });

    it("opened while Firestore still carries it here, its end is told only here (S4)", async () => {
      for (const why of ["gone", "refused"] as const) {
        reset();
        device.serverSets(path, feature.stored("1"));
        const tab = openTab();
        await settle();
        network.goOffline();
        const edited = outcomeOf(tab.edit("x", "2"));
        await settle();
        const later: (() => void)[] = [];
        const other = openTab({ wait: () => new Promise((resolve) => later.push(resolve)) });
        await settle();
        if (why === "gone") device.serverSets(path, null);
        else device.refuse(() => true);
        network.goOnline();
        await settle();
        later.splice(0).forEach((resolve) => {
          resolve();
        });
        await settle();
        expect(edited(), why).toBe(why === "gone" ? "not-found" : "permission-denied");
        expect([tab.unmade(), other.unmade()], why).toEqual([[], []]);
        expect(onDevice(), why).toEqual([]);
        expect(writes(), why).toBe(0);
      }
    });

    it("never settles once discarded or signed out elsewhere, nor is it sent or left (D2)", async () => {
      for (const how of ["signed out", "deleting", "discarded here"] as const) {
        reset();
        const tab = await notReadyOver();
        const edited = outcomeOf(tab.edit("x", "2"));
        await settle();
        deleting = how === "deleting";
        const other = openTab({ whenReady: gate().whenReady });
        if (how === "signed out") createSignOutSignal().announce();
        (how === "discarded here" ? tab : other).discard();
        tellOtherTabs(editKey);
        await settle();
        deleting = false;
        tellOtherTabs(editKey);
        tab.open();
        await settle();
        expect(edited(), how).toBe("waiting");
        expect(onServer(), how).toBe("1");
        expect(onDevice(), how).toEqual([]);
        expect(writes(), how).toBe(0);
      }
    });

    it("that took over the save an edit was made in settles the edit (silent-data-loss L7)", async () => {
      hold("1");
      const tab = openTab({ whenReady: gate().whenReady });
      await settle();
      const edited = outcomeOf(tab.edit("x", "2"));
      await settle();
      expect(edited()).toBe("waiting");
      openTab();
      await settle();
      expect(onServer()).toBe("2");
      tellOtherTabs(saveKey);
      await settle();
      expect(edited()).toBe("done");
    });

    it("signing out is not wrong about it: lost only when it was dropped (S3)", async () => {
      for (const made of [true, false]) {
        reset();
        const locks = createFakeLockManager();
        const tabs = createTabs(locks, vi.fn());
        const { whenReady, open } = gate();
        device.serverSets(path, feature.stored("1"));
        const tab = openTab({ whenReady, guard: tabs.guard });
        await settle();
        tabs.confirming(tab.edit("x", "2")).catch(() => undefined);
        await settle();
        if (made) {
          open();
          await settle();
          expect(onServer()).toBe("2");
        }
        const other = openTab({ whenReady: gate().whenReady });
        const quiet = { subscribe: () => () => undefined };
        vi.useFakeTimers();
        const signingOut = signOut(
          {
            auth: {
              signOut: () => {
                createSignOutSignal().announce();
                tellOtherTabs("sportime.signedOut");
                return Promise.resolve();
              },
            },
            local: accountDataOf(other),
            otherTabs: { ...createTabs(locks, () => undefined), ...quiet },
          },
          { force: true },
        );
        await vi.advanceTimersByTimeAsync(10_000);
        await expect(signingOut).resolves.toBe("signedOut");
        expect(tabs.get(), String(made)).toBe(made ? "idle" : "lostChange");
        expect(onDevice()).toEqual([]);
        expect(onServer()).toBe(made ? "2" : "1");
        vi.useRealTimers();
      }
    });
  });
});

describe.each(["saved workouts", "routines"])("a page of %s with an edit held (S3)", (name) => {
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
  /** Held as an earlier visit leaves it. */
  const holdEdit = (id: string, createdAt: number) => {
    const edited = { ...feature.draft("edited"), createdAt };
    const draft = {
      id,
      edited,
      was: [{ ...feature.draft(id), createdAt }],
      mark: "m",
      given: false,
      since: "",
    };
    localStorage.setItem(heldKey(feature.keys.edits, id), JSON.stringify({ id, draft }));
  };
  const pageOf = async (tab: ReturnType<typeof openTab>) => {
    const { result } = renderHook(() => useNewestList(tab.subscribe, "Loading", 3));
    await act(settle);
    return {
      names: () => result.current.items?.map((item) => item.name),
      hasMore: () => result.current.hasMore,
      showMore: () =>
        act(async () => {
          result.current.showMore();
          await settle();
        }),
    };
  };

  it("keeps its place, and Show more shows the rest once each", async () => {
    store(8);
    holdEdit(at(1), 999);
    holdEdit(at(5), 995);
    const page = await pageOf(reload({}, { whenReady: gate().whenReady }));
    // The older one waits for its page, as nobody knows here what is between.
    expect(page.names()).toEqual([at(0), "edited", at(2)]);
    expect(page.hasMore()).toBe(true);
    await page.showMore();
    expect(page.names()).toEqual([at(0), "edited", at(2), at(3), at(4), "edited"]);
    expect(page.hasMore()).toBe(true);
    await page.showMore();
    expect(page.names()).toEqual([at(0), "edited", at(2), at(3), at(4), "edited", at(6), at(7)]);
    expect(page.hasMore()).toBe(false);
  });

  it("of all there are offers no more than there are", async () => {
    store(3);
    holdEdit(at(2), 998);
    const page = await pageOf(reload({}, { whenReady: gate().whenReady }));
    expect(page.names()).toEqual([at(0), at(1), "edited"]);
    expect(page.hasMore()).toBe(false);
  });
});

describe("what an edit held clears or keeps, where it is stored", () => {
  const stallOver = async (collection: string, key: string, stored: object, draft: object) => {
    device.serverSets(`users/u1/${collection}/x`, stored as Record<string, unknown>);
    createLocalStorageOutboxStore(key).put?.({ id: "x", draft });
    device.reload({ stalled: true });
    await settle();
  };
  const reopened = async (feature: CreatedFeature) => {
    device.reload();
    pages += 1;
    const tab = feature.open(wiring());
    tab.subscribe(
      () => undefined,
      () => undefined,
    );
    await settle();
    return tab;
  };
  const dropSave = (feature: CreatedFeature) => {
    localStorage.removeItem(heldKey(feature.keys.saves, "x"));
  };

  it("a received routine loses its notes and groups when cleared, and keeps who sent it", async () => {
    const feature = createdFeatures.routines!;
    const receivedFrom = { uid: "bob", name: "Bob", email: "bob@example.com" };
    const exercises = [
      { name: "Squat", repsMin: 5 },
      { name: "Row", repsMin: 5 },
    ];
    const lines = "Squat\t5\t\t\t\t\nRow\t5\t\t\t\t";
    const base = { name: "Legs", createdAt: 1_000, receivedFrom };
    const before = { ...base, notes: "Slow", stages: [{ notes: "Warm up", exercises }] };
    await stallOver(
      "routines",
      feature.keys.saves,
      { ...base, notes: "Slow", stages: [{ notes: "Warm up", exercises: lines }] },
      before,
    );
    const tab = feature.open(wiring());
    tab.subscribe(
      () => undefined,
      () => undefined,
    );
    dropSave(feature);
    void tab.routines!.update({
      ...base,
      id: "x",
      name: "Arms",
      stages: [{ exercises }],
    } as Routine);
    await settle();
    device.serverSets("users/u1/inbox/x", { from: "bob" });
    const later = await reopened(feature);
    expect(device.stored("users/u1/routines/x")).toEqual({
      ...base,
      name: "Arms",
      stages: [{ exercises: lines }],
    });
    expect(later.unmade()).toEqual([]);
    // Received again from its copy, it stays as edited.
    await later.routines!.receive({ id: "x", ...before });
    expect(device.stored("users/u1/routines/x")).toMatchObject({ name: "Arms" });
  });

  it("a session loses a weight when cleared, and says when it was edited", async () => {
    const feature = createdFeatures.history!;
    const base = { routine: "Legs", finishedAt: FINISHED_AT, activeMs: 60_000 };
    const before = {
      ...base,
      exercises: [{ name: "Squat", sets: [{ reps: 5, weight: 60, weightUnit: "kg" }] }],
    };
    await stallOver("history", feature.keys.saves, { ...base, exercises: "Squat\t5x60kg" }, before);
    const tab = feature.open(wiring());
    tab.subscribe(
      () => undefined,
      () => undefined,
    );
    dropSave(feature);
    const editedAt = FINISHED_AT + 5_000;
    const sets = [{ reps: 6 }];
    void tab.history!.update({
      ...base,
      id: "x",
      exercises: [{ name: "Squat", sets }],
      editedAt,
    });
    await settle();
    await reopened(feature);
    expect(device.stored("users/u1/history/x")).toEqual({
      ...base,
      exercises: "Squat\t6",
      editedAt,
    });
  });

  it.each([
    [
      "routines",
      // What an older app or a hand left: spaces, an empty stage note, a rep range the wrong way.
      {
        name: "  Legs ",
        notes: " ",
        createdAt: 1_000,
        extra: true,
        stages: [{ name: "", notes: "", exercises: " Squat \t8-5\t\t060\t\t\nbroken" }],
      },
    ],
    [
      "history",
      {
        routine: " Legs ",
        exercises: " Squat \t5x60.0kg -\nbroken",
        finishedAt: FINISHED_AT,
        activeMs: 60_000,
        editedAt: 5,
      },
    ],
    [
      "saved workouts",
      {
        name: " Legs ",
        createdAt: 1_000,
        config: { mode: "stopwatch", rounds: 7, prepareSeconds: 5.5, roundNames: "a\nb" },
      },
    ],
  ] as const)(
    "one of %s stored in a form this app would write otherwise is not taken for changed",
    async (name, stored) => {
      const feature = createdFeatures[name]!;
      const { path, openTab, onServer } = forFeature(feature);
      device.serverSets(path, stored);
      const { whenReady, open } = gate();
      const tab = openTab({ whenReady });
      await settle();
      expect(tab.names()).toHaveLength(1);
      const edited = outcomeOf(tab.edit("x", "2"));
      open();
      await settle();
      expect(edited()).toBe("done");
      expect(onServer()).toBe("2");
    },
  );
});

describe("the history with an edit held (S3)", () => {
  const feature = createdFeatures.history!;
  const { path, openTab, reload } = forFeature(feature);
  const DAY = 86_400_000;
  const session = (name: string, finishedAt: number) => ({ ...feature.stored(name), finishedAt });
  const edit = (tab: ReturnType<typeof openTab>, id: string, name: string, finishedAt: number) =>
    tab.history!.update({
      id,
      ...feature.draft(name),
      finishedAt,
      editedAt: FINISHED_AT + DAY,
    } as never);

  it("is exported as it is held, unless changed or deleted elsewhere since", async () => {
    device.serverSets(path, session("1", FINISHED_AT));
    device.serverSets("users/u1/history/y", session("5", FINISHED_AT - DAY));
    const { whenReady } = gate();
    const tab = openTab({ whenReady });
    await settle();
    const names = async (log = tab.history!) =>
      (await log.listAll()).map((entry) => ("routine" in entry ? entry.routine : ""));
    void edit(tab, "x", "2", FINISHED_AT - 2 * DAY);
    await settle();
    expect(await names()).toEqual(["5", "2"]);
    expect(await names(reload({}, { whenReady }).history!)).toEqual(["5", "2"]);
    // Sent while the list was read, which may be from before.
    const log = reload({}, { whenReady }).history!;
    const meanwhile = names(log);
    localStorage.removeItem(heldKey(feature.keys.edits, "x"));
    expect(await meanwhile).toEqual(["5", "2"]);
    const last = openTab({ whenReady });
    await settle();
    void edit(last, "x", "2", FINISHED_AT);
    device.serverSets(path, session("9", FINISHED_AT));
    expect(await names(last.history!)).toEqual(["9", "5"]);
    device.serverSets(path, null);
    expect(await names(last.history!)).toEqual(["5"]);
  });

  it("is counted on its new day only", async () => {
    device.serverSets(path, session("1", FINISHED_AT));
    device.serverSets("users/u1/history/y", session("5", FINISHED_AT));
    const tab = openTab({ whenReady: gate().whenReady });
    await settle();
    const log = tab.history!;
    const count = (from: number) => log.countFinishedBetween(from, from + DAY);
    void edit(tab, "x", "2", FINISHED_AT - 2 * DAY);
    await settle();
    await expect(count(FINISHED_AT)).resolves.toBe(1);
    await expect(count(FINISHED_AT - 2 * DAY)).resolves.toBe(1);
    await expect(log.countFinishedBetween(0, FINISHED_AT + 1)).resolves.toBe(2);
    device.serverSets(path, session("9", FINISHED_AT));
    await expect(count(FINISHED_AT)).resolves.toBe(2);
    await expect(count(FINISHED_AT - 2 * DAY)).resolves.toBe(0);
  });

  it("moved past the last one read is not listed there, as nobody knows what is in between", async () => {
    for (let index = 0; index < 103; index += 1) {
      const id = `s${String(index).padStart(3, "0")}`;
      device.serverSets(`users/u1/history/${id}`, session(id, FINISHED_AT - index * 1_000));
    }
    const tab = openTab({ whenReady: gate().whenReady });
    const told: [number, boolean][] = [];
    tab.subscribe(
      (items, _news, more) => told.push([items.length, more === true]),
      () => undefined,
    );
    await settle();
    void edit(tab, "s000", "moved", FINISHED_AT - DAY);
    await settle();
    expect(tab.names()).toHaveLength(99);
    expect(tab.names()).not.toContain("moved");
    expect(told).toEqual([
      [100, false],
      [99, true],
    ]);
  });

  it("moved to a day before the newest hundred gives its place to the next one", async () => {
    for (let index = 0; index < 103; index += 1) {
      const id = `s${String(index).padStart(3, "0")}`;
      device.serverSets(`users/u1/history/${id}`, session(id, FINISHED_AT - index * 1_000));
    }
    const { whenReady } = gate();
    const tab = openTab({ whenReady });
    await settle();
    void edit(tab, "s000", "moved", FINISHED_AT - DAY);
    await settle();
    const later = reload({}, { whenReady });
    await settle();
    const names = later.names()!;
    expect(names).toHaveLength(100);
    expect([names[0], names.at(-1)]).toEqual(["s001", "s100"]);
  });
});
