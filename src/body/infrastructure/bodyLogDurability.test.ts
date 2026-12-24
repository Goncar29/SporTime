import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createSignOutSignal } from "../../account/infrastructure/signOutSignal";
import { device } from "../../history/infrastructure/testing/deviceFirestore";
import { createLocalAccountData } from "../../account/infrastructure/localAccountData";
import type { Connectivity } from "../../shared/infrastructure/browserConnectivity";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import type { BodyEntry } from "../domain/bodyEntry";
import {
  bodyOutboxKey,
  createLocalStorageBodyOutbox,
  refusedBodyDaysKey,
} from "./bodyOutboxStores";
import { createFirestoreBodyLog } from "./firestoreBodyLog";

/**
 * What this device tells of the days the server refuses late, and what it writes once the account's
 * data is discarded (silent-data-loss S2.3, S2.4): the real adapter on localStorage, over a
 * Firestore in memory that answers long after its cache took a write.
 */
vi.mock(
  "firebase/firestore",
  async () =>
    (await import("../../history/infrastructure/testing/deviceFirestore")).firestoreModule,
);

const DAY = "2026-12-09";
const OTHER = "2026-12-08";
const entry = (date: string, weightG = 80_000): BodyEntry => ({ date, weightG });
const path = (date: string) => `users/u1/bodyLog/${date}`;
const settle = async () => {
  for (let round = 0; round < 12; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

interface TabOptions {
  whenReady?: () => Promise<boolean>;
  connectivity?: Connectivity;
  wait?: (ms: number) => Promise<void>;
}
/** A tab of the app; `refused` is every list of refused days it was told, in order. */
function openTab({
  whenReady = device.whenStarted,
  // Or a page closed here would ask the server again by itself, in a later test.
  wait = () => new Promise(() => undefined),
  ...options
}: TabOptions = {}) {
  const outbox = createLocalStorageBodyOutbox("u1", createSignOutSignal());
  const log = createFirestoreBodyLog({} as never, "u1", {
    ...outbox,
    whenReady,
    wait,
    ...options,
  });
  const refused: string[][] = [];
  log.subscribeRefused((dates) => refused.push(dates));
  return { log, outbox, refused };
}
const onDevice = () => Object.keys(localStorage).filter((name) => !name.endsWith("signedOut"));

const MARK = "sportime.outbox.bodyHanded#";
/** The days whose hand-over left a mark here, one for each mark. */
const markedDays = () =>
  onDevice()
    .filter((name) => name.startsWith(MARK))
    .map((name) => {
      const { draft } = JSON.parse(localStorage.getItem(name) ?? "null") as {
        draft: { item: string };
      };
      return draft.item;
    })
    .sort((a, b) => (a < b ? -1 : 1));
/** The browser tells the other tabs of a storage change; here they are the same page. */
const tellOtherTabs = (key: string, newValue: string | null) => {
  window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
};

/** Days saved on an earlier visit, which Firestore took on this one and the server has not answered. */
async function takenFromEarlier(...dates: string[]) {
  device.reload({ stalled: true });
  const { log } = openTab();
  dates.forEach((date) => void log.save(entry(date)));
  await settle();
  device.goOffline();
  device.reload();
  const tab = openTab();
  await settle();
  expect(tab.outbox.store.load()).toEqual([]);
  // Only the mark of each day handed over, and nothing else (T2c).
  expect(markedDays()).toEqual([...dates].sort((a, b) => (a < b ? -1 : 1)));
  expect(onDevice()).toHaveLength(dates.length);
  return tab;
}
/** Refuses the first write the server gets, the oldest one, and takes the others. */
const refuseTheFirst = async () => {
  let answers = 0;
  device.refuse(() => (answers += 1) === 1);
  device.goOnline();
  await settle();
  expect(answers).toBeGreaterThan(0);
};
const refuseNow = async () => {
  device.refuse(() => true);
  device.goOnline();
  await settle();
};

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("a day held from an earlier visit that the server refuses once Firestore has it (S2.3)", () => {
  it("is told once, and after a reload until dismissed", async () => {
    const tab = await takenFromEarlier(DAY, OTHER);
    await refuseNow();
    expect(tab.refused).toEqual([[], [DAY], [DAY, OTHER]]);
    device.reload();
    const later = openTab();
    await settle();
    expect(later.refused).toEqual([[DAY, OTHER]]);
    later.log.dismissRefused(DAY);
    later.log.dismissRefused(OTHER);
    device.reload();
    const last = openTab();
    await settle();
    expect(last.refused).toEqual([[]]);
    expect(onDevice()).toEqual([]);
    expect(device.taken()).toEqual([]);
  });

  it("is not told again, once dismissed, by a later refusal of the same save", async () => {
    device.reload({ stalled: true });
    void openTab().log.save(entry(DAY));
    await settle();
    device.goOffline();
    device.reload();
    const tab = openTab();
    await settle();
    // Another tab of the earlier version left the very same save held: it is sent once more.
    tab.outbox.store.put?.({ id: DAY, draft: entry(DAY) });
    await tab.log.flushNow();
    let answers = 0;
    device.refuse(() => {
      answers += 1;
      return true;
    });
    tab.log.subscribeRefused((dates) => {
      if (dates.length > 0) tab.log.dismissRefused(DAY);
    });
    device.goOnline();
    await settle();
    expect(answers).toBe(2);
    expect(tab.refused).toEqual([[], [DAY], []]);
    expect(onDevice()).toEqual([]);
  });

  it("is not told when the server takes it", async () => {
    const tab = await takenFromEarlier(DAY);
    device.goOnline();
    await settle();
    expect(tab.refused).toEqual([[]]);
    expect(device.stored(path(DAY))).toMatchObject(entry(DAY));
  });

  it("is not told once the day was saved again or removed here, which speaks for itself", async () => {
    for (const change of ["save", "remove"] as const) {
      device.reset();
      const tab = await takenFromEarlier(DAY);
      const changed = change === "save" ? tab.log.save(entry(DAY, 81_000)) : tab.log.remove(DAY);
      await settle();
      let answers = 0;
      // Only the first one, held from the earlier visit, is refused.
      device.refuse(() => (answers += 1) === 1);
      device.goOnline();
      await expect(changed).resolves.toBeUndefined();
      await settle();
      expect(tab.refused, change).toEqual([[]]);
      expect(device.stored(path(DAY))?.weightG).toBe(change === "save" ? 81_000 : undefined);
    }
  });

  it("nor once another tab holds a newer save of the day, which replaces it", async () => {
    const tab = await takenFromEarlier(DAY);
    createLocalStorageBodyOutbox("u1").store.put?.({ id: DAY, draft: entry(DAY, 81_000) });
    let answers = 0;
    device.refuse(() => (answers += 1) === 1);
    device.goOnline();
    await settle();
    expect(answers).toBeGreaterThan(1);
    expect(tab.refused).toEqual([[]]);
    expect(device.stored(path(DAY))?.weightG).toBe(81_000);
    expect(onDevice()).toEqual([]);
  });

  it("nor is a day saved on this visit, whose save is told instead", async () => {
    const tab = openTab();
    await settle();
    device.goOffline();
    const saved = tab.log.save(entry(DAY));
    await settle();
    expect(tab.outbox.store.load()).toEqual([]);
    const outcome = expect(saved).rejects.toThrow("refused");
    await refuseNow();
    await outcome;
    expect(tab.refused).toEqual([[]]);
  });

  it("nor is a removal from an earlier visit: the day is listed again", async () => {
    device.serverSets(path(DAY), entry(DAY));
    openTab();
    await settle();
    device.reload({ stalled: true });
    void openTab().log.remove(DAY);
    await settle();
    device.refuse(() => true);
    device.reload();
    const tab = openTab();
    let listed: BodyEntry[] = [];
    tab.log.subscribe(
      (items) => {
        listed = items;
      },
      () => undefined,
    );
    await settle();
    expect(tab.refused).toEqual([[]]);
    expect(listed).toEqual([entry(DAY)]);
    expect(onDevice()).toEqual([]);
  });
});

describe("a late refusal once the account's data was discarded (S2.4)", () => {
  it("writes nothing on the device, here", async () => {
    const tab = await takenFromEarlier(DAY);
    tab.outbox.refused.save([OTHER]);
    tab.outbox.discard();
    await refuseNow();
    expect(onDevice()).toEqual([]);
    expect(tab.refused.at(-1)).toEqual([]);
  });

  it("nor when another tab signed out or deleted the account", async () => {
    for (const ending of ["signOut", "deletion"] as const) {
      device.reset();
      const tab = await takenFromEarlier(DAY);
      const other = createLocalStorageBodyOutbox("u1");
      other.discard();
      createSignOutSignal().announce(ending);
      await refuseNow();
      expect(onDevice(), ending).toEqual([]);
      expect(tab.refused.at(-1)).toEqual([]);
    }
  });

  it("but a day held after a deletion that failed is told as ever", async () => {
    const tab = openTab();
    tab.outbox.discard();
    device.refuse(() => true);
    // Saved in another tab, so this one only sends it.
    tab.outbox.store.put?.({ id: DAY, draft: entry(DAY) });
    await tab.log.flushNow();
    await settle();
    expect(tab.refused.at(-1)).toEqual([DAY]);
    expect(onDevice()).toEqual([refusedBodyDaysKey("u1")]);
  });
});

describe("an old refusal of a day changed since (T2c, L6)", () => {
  it("is not told, nor after a reload, once another tab saved the day again or removed it", async () => {
    for (const change of ["save", "remove"] as const) {
      device.reset();
      const tab = await takenFromEarlier(DAY);
      const other = openTab();
      await settle();
      const changed =
        change === "save" ? other.log.save(entry(DAY, 81_000)) : other.log.remove(DAY);
      await settle();
      expect(onDevice(), change).toEqual([]);
      await refuseTheFirst();
      await expect(changed).resolves.toBeUndefined();
      expect([tab.refused, other.refused], change).toEqual([[[]], [[]]]);
      device.reload();
      expect(openTab().refused, change).toEqual([[]]);
      expect(device.stored(path(DAY))?.weightG).toBe(change === "save" ? 81_000 : undefined);
      expect(onDevice()).toEqual([]);
    }
  });

  it("is not told once the data was discarded, here or in another tab, and another day saved", async () => {
    for (const elsewhere of [false, true]) {
      device.reset();
      const tab = await takenFromEarlier(DAY);
      // As a deletion of the account that then fails: no tab is told that the session ended.
      (elsewhere ? openTab() : tab).outbox.discard();
      expect(onDevice()).toEqual([]);
      void tab.log.save(entry(OTHER));
      await settle();
      await refuseTheFirst();
      expect(tab.refused).toEqual([[]]);
      expect(device.stored(path(OTHER))).toMatchObject(entry(OTHER));
      expect(onDevice()).toEqual([]);
    }
  });

  it("is not told once a tab of the version before saved the day, as the browser tells", async () => {
    const tab = await takenFromEarlier(DAY);
    const older = createLocalStorageOutboxStore<BodyEntry>(bodyOutboxKey("u1"));
    const key = `sportime.outbox.body#${DAY}.u1`;
    older.put?.({ id: DAY, draft: entry(DAY, 81_000) });
    const value = localStorage.getItem(key);
    // Sent and gone by the time this tab hears of it.
    older.remove?.(DAY);
    tellOtherTabs(key, value);
    tellOtherTabs(key, null);
    await refuseNow();
    expect(tab.refused).toEqual([[]]);
    expect(onDevice()).toEqual([]);
  });

  it("is told by one tab only, and once, when two handed the same day over", async () => {
    device.reload({ stalled: true });
    void openTab().log.save(entry(DAY));
    await settle();
    device.goOffline();
    device.reload();
    const tabs = [openTab(), openTab()];
    await settle();
    expect(markedDays()).toEqual([DAY, DAY]);
    await refuseNow();
    expect(tabs.filter(({ refused }) => refused.length > 1)).toHaveLength(1);
    expect(onDevice()).toEqual([refusedBodyDaysKey("u1")]);
  });
});

describe("the mark of a day handed over (T2c)", () => {
  it("goes with the server's answer, whichever it is", async () => {
    for (const refused of [false, true]) {
      device.reset();
      localStorage.clear();
      await takenFromEarlier(DAY, OTHER);
      device.refuse(() => refused);
      device.goOnline();
      await settle();
      expect(markedDays()).toEqual([]);
    }
  });

  it("left by a page that closed tells nothing, and goes with the day's next change", async () => {
    await takenFromEarlier(DAY, OTHER);
    device.reload();
    const later = openTab();
    await settle();
    expect(markedDays()).toEqual([OTHER, DAY]);
    await expect(later.log.flushNow()).resolves.toBe(0);
    // Both are refused too, and say so to whoever made them.
    const told = Promise.allSettled([later.log.remove(DAY), later.log.save(entry(OTHER, 81_000))]);
    await settle();
    expect(onDevice()).toEqual([]);
    await refuseNow();
    expect((await told).map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(later.refused).toEqual([[]]);
  });

  it("goes with the session, though a version that knows of none signs out", async () => {
    await takenFromEarlier(DAY);
    createLocalStorageOutboxStore(bodyOutboxKey("u1")).save([]);
    createSignOutSignal().announce();
    expect(markedDays()).toEqual([DAY]);
    openTab();
    expect(onDevice()).toEqual([]);
  });

  it("is kept for the latest hand-overs only, so pages that close never fill the device", async () => {
    const dayOf = (index: number) =>
      new Date(Date.UTC(2025, 0, 1 + index)).toISOString().slice(0, 10);
    const marks = Array.from({ length: 110 }, (_, index) => dayOf(index));
    const { store } = createLocalStorageBodyOutbox("u1", createSignOutSignal());
    marks.forEach((date) => store.put?.({ id: date, draft: entry(date) }));
    device.goOffline();
    openTab();
    await settle();
    await settle();
    expect(markedDays()).toHaveLength(100);
    expect(markedDays()).toContain(marks.at(-1));
    expect(markedDays()).not.toContain(marks[9]);
    expect(markedDays()).toContain(marks[10]);
  });

  it("is only in this page when the device cannot keep it, and still tells", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    device.reload({ stalled: true });
    void openTab().log.save(entry(DAY));
    await settle();
    device.goOffline();
    device.reload();
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const tab = openTab();
    await settle();
    await refuseNow();
    full.mockRestore();
    expect(tab.refused.at(-1)).toEqual([DAY]);
  });
});

describe("a removal that waited here asks the server first (T2c, D4)", () => {
  /** The day is listed here, and removed on a page closed before Firestore could take it. */
  const removedAndClosed = async () => {
    device.serverSets(path(DAY), entry(DAY));
    const { log } = openTab({ whenReady: () => new Promise(() => undefined) });
    log.subscribe(
      () => undefined,
      () => undefined,
    );
    await settle();
    void log.remove(DAY);
    await settle();
    expect(device.taken()).toEqual([]);
    expect(onDevice()).toEqual([REMOVAL]);
  };
  const REMOVAL = `sportime.outbox.bodyRemovals#${DAY}.u1`;
  const listOf = ({ log }: ReturnType<typeof openTab>) => {
    let list: BodyEntry[] = [];
    log.subscribe(
      (items) => {
        list = items;
      },
      () => undefined,
    );
    return () => list;
  };
  const reopen = (options?: TabOptions) => {
    device.reload();
    const tab = openTab(options);
    return { ...tab, list: listOf(tab) };
  };
  /** A network the browser knows of, or one that only seems to be there; waits end when told. */
  function network(online: boolean) {
    let back: () => void = () => undefined;
    const waits: { ms: number; end: () => void }[] = [];
    return {
      waits,
      comeBack() {
        online = true;
        device.goOnline();
        back();
      },
      options: {
        connectivity: {
          isOnline: () => online,
          whenOnline: () =>
            online
              ? Promise.resolve()
              : new Promise<void>((resolve) => {
                  back = resolve;
                }),
        },
        wait: (ms: number) =>
          new Promise<void>((resolve) => {
            waits.push({ ms, end: resolve });
          }),
      },
    };
  }

  it("is made when the day is still the one removed", async () => {
    await removedAndClosed();
    const { list } = reopen();
    await settle();
    expect(device.taken()).toEqual([`-${path(DAY)}`]);
    expect(list()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("is dropped, and the day listed, when another device gave it other values since", async () => {
    await removedAndClosed();
    device.serverSets(path(DAY), { ...entry(DAY, 85_000), updatedAt: "later" });
    const { list } = reopen();
    await settle();
    expect(device.taken()).toEqual([]);
    expect(device.stored(path(DAY))?.weightG).toBe(85_000);
    expect(list()).toEqual([entry(DAY, 85_000)]);
    expect(onDevice()).toEqual([]);
  });

  it("is dropped when the day is gone already, so it removes no later save", async () => {
    await removedAndClosed();
    device.serverSets(path(DAY), null);
    const { list } = reopen();
    await settle();
    expect(device.taken()).toEqual([]);
    expect(onDevice()).toEqual([]);
    device.serverSets(path(DAY), entry(DAY));
    await settle();
    expect(list()).toEqual([entry(DAY)]);
  });

  it("knows the day by what the list showed and by what was held here, either of them", async () => {
    for (const there of [80_000, 81_000]) {
      device.reset();
      device.serverSets(path(DAY), entry(DAY));
      const tab = openTab({ whenReady: () => new Promise(() => undefined) });
      listOf(tab);
      await settle();
      void tab.log.save(entry(DAY, 81_000));
      void tab.log.remove(DAY);
      await settle();
      // The version held here may have got there from an earlier visit.
      device.serverSets(path(DAY), entry(DAY, there));
      reopen();
      await settle();
      expect(device.stored(path(DAY)), String(there)).toBeUndefined();
    }
  });

  describe("when Firestore had told nothing of the day (T2d)", () => {
    /** What the server has of a day, saved now. */
    const savedNow = (weightG: number) => ({ ...entry(DAY, weightG), updatedAt: "server time" });
    /** Saved and removed on a page whose start-up stalls, and closed. */
    const savedAndRemoved = async () => {
      device.reload({ stalled: true });
      const { log } = openTab();
      void log.save(entry(DAY));
      void log.remove(DAY);
      await settle();
      expect(onDevice()).toEqual([REMOVAL]);
    };

    it("removes no save another device made since", async () => {
      await savedAndRemoved();
      device.serverSets(path(DAY), savedNow(85_000));
      const { list } = reopen();
      await settle();
      expect(device.taken()).toEqual([]);
      expect(device.stored(path(DAY))).toEqual(savedNow(85_000));
      expect(list()).toEqual([entry(DAY, 85_000)]);
      expect(onDevice()).toEqual([]);
    });

    it("removes the day saved before it, or without a time that can be read", async () => {
      for (const updatedAt of ["server time", undefined, "yesterday", null, 5, {}]) {
        device.reset();
        device.serverSets(path(DAY), { ...entry(DAY, 85_000), updatedAt });
        await settle();
        await savedAndRemoved();
        reopen();
        await settle();
        expect(device.taken(), JSON.stringify(updatedAt)).toEqual([`-${path(DAY)}`]);
        expect(onDevice()).toEqual([]);
      }
    });

    it("counts from its first removal when removed again while it waits", async () => {
      await savedAndRemoved();
      device.serverSets(path(DAY), savedNow(85_000));
      await settle();
      device.reload({ stalled: true });
      void openTab().log.remove(DAY);
      await settle();
      reopen();
      await settle();
      expect(device.taken()).toEqual([]);
      expect(device.stored(path(DAY))).toEqual(savedNow(85_000));
    });
  });

  it("goes by the values and not by the clock when the day was known, however wrong it is (T2d)", async () => {
    const real = Date.now;
    for (const off of [-86_400_000, 86_400_000]) {
      device.reset();
      device.serverSets(path(DAY), { ...entry(DAY), updatedAt: "server time" });
      const { log } = openTab({ whenReady: () => new Promise(() => undefined) });
      log.subscribe(
        () => undefined,
        () => undefined,
      );
      await settle();
      const clock = vi.spyOn(Date, "now").mockImplementation(() => real() + off);
      void log.remove(DAY);
      await settle();
      clock.mockRestore();
      reopen();
      await settle();
      expect(device.taken(), String(off)).toEqual([`-${path(DAY)}`]);
    }
  });

  it("removed twice while it waits, still removes only the day it was made for", async () => {
    await removedAndClosed();
    device.reload({ stalled: true });
    void openTab().log.remove(DAY);
    await settle();
    device.serverSets(path(DAY), entry(DAY, 85_000));
    reopen();
    await settle();
    expect(device.stored(path(DAY))).toEqual(entry(DAY, 85_000));
  });

  it("offline waits held, hidden and unsent, and is made once the connection is back, by itself", async () => {
    await removedAndClosed();
    device.goOffline();
    const net = network(false);
    const tab = reopen(net.options);
    await settle();
    expect(onDevice()).toEqual([REMOVAL]);
    expect(tab.list()).toEqual([]);
    await expect(tab.log.flushNow()).resolves.toBe(1);
    net.comeBack();
    await settle();
    expect(device.taken()).toEqual([`-${path(DAY)}`]);
    expect(onDevice()).toEqual([]);
  });

  it("tries again on a network that only seems to be there, each time later, up to a limit", async () => {
    await removedAndClosed();
    device.goOffline();
    const net = network(true);
    const { log } = reopen(net.options);
    await settle();
    // Asked for again meanwhile, it still waits only once.
    await expect(log.flushNow()).resolves.toBe(1);
    await settle();
    for (let round = 0; round < 8; round += 1) {
      expect(net.waits).toHaveLength(round + 1);
      net.waits[round]!.end();
      await settle();
    }
    const waited = net.waits.map(({ ms }) => ms);
    expect(waited.slice(0, 3)).toEqual([1_000, 2_000, 4_000]);
    expect(waited.at(-1)).toBe(30_000);
    device.goOnline();
    net.waits.at(-1)!.end();
    await settle();
    expect(device.taken()).toEqual([`-${path(DAY)}`]);
    const tries = net.waits.length;
    await settle();
    expect(net.waits).toHaveLength(tries);
  });

  it("holds up no save made while the server is asked, of that day or another", async () => {
    await removedAndClosed();
    device.holdServerReads();
    const locked: string[] = [];
    const tab = reopen();
    await settle();
    const saved = tab.log.save(entry(OTHER));
    void saved.then(() => locked.push("saved"));
    await settle();
    // Stored and answered though the question is not.
    expect(device.stored(path(OTHER))).toMatchObject(entry(OTHER));
    expect(locked).toEqual(["saved"]);
    expect(tab.list()).toEqual([entry(OTHER)]);
    expect(onDevice()).toEqual([REMOVAL]);

    void tab.log.save(entry(DAY, 81_000));
    await settle();
    expect(device.answerServerReads()).toBe(1);
    await settle();
    expect(device.stored(path(DAY))).toMatchObject(entry(DAY, 81_000));
    expect(device.taken()).toEqual([path(OTHER), path(DAY)]);
    expect(tab.list()).toEqual([entry(DAY, 81_000), entry(OTHER)]);
    expect(onDevice()).toEqual([]);
  });

  it("never holds a sign-out up: it waits for the answer, or warns after its time limit", async () => {
    for (const answers of [true, false]) {
      device.reset();
      await removedAndClosed();
      device.holdServerReads();
      const { log, outbox } = reopen();
      await settle();
      const local = createLocalAccountData({
        outboxes: [log],
        discardPendingWrites: outbox.discard,
        serverHasWrites: () => Promise.resolve(),
        clearCache: () => Promise.resolve(),
        forget: () => undefined,
      });
      vi.useFakeTimers();
      try {
        const sent = local.sendPending();
        await vi.advanceTimersByTimeAsync(100);
        if (answers) {
          device.answerServerReads();
          await vi.advanceTimersByTimeAsync(100);
        } else await vi.advanceTimersByTimeAsync(9_900);
        await expect(sent).resolves.toBe(answers ? "sent" : "unsent");
      } finally {
        vi.useRealTimers();
      }
      expect(onDevice()).toEqual(answers ? [] : [REMOVAL]);
      if (answers) continue;
      // Signed out anyway: the answer that comes later removes nothing.
      local.discardPending();
      device.answerServerReads();
      await settle();
      expect(device.taken()).toEqual([]);
      expect(onDevice()).toEqual([]);
    }
  });

  it("made with the account ready is sent at once, offline too, asking nothing", async () => {
    device.serverSets(path(DAY), entry(DAY));
    const tab = openTab();
    listOf(tab);
    await settle();
    device.goOffline();
    device.holdServerReads();
    void tab.log.remove(DAY);
    await settle();
    expect(onDevice()).toEqual([]);
    expect(device.answerServerReads()).toBe(0);
    device.goOnline();
    await settle();
    expect(device.taken()).toEqual([`-${path(DAY)}`]);
  });
});

describe("flushing with nothing held (T2d)", () => {
  it("waits for no question still open about a removal that is gone", async () => {
    device.serverSets(path(DAY), entry(DAY));
    device.reload({ stalled: true });
    void openTab().log.remove(DAY);
    await settle();
    device.holdServerReads();
    device.reload();
    const { log, outbox } = openTab();
    await settle();
    outbox.removals.remove?.(DAY);
    let left: number | null = null;
    void log.flushNow().then((count) => (left = count));
    await settle();
    expect(left).toBe(0);
    expect(device.answerServerReads()).toBe(1);
  });
});

describe("the export of a log with a removal held here (S9)", () => {
  it("leaves the day out, though the server still has it, and never one saved again", async () => {
    device.serverSets(path(DAY), entry(DAY));
    device.serverSets(path(OTHER), entry(OTHER));
    const outbox = createLocalStorageBodyOutbox("u1");
    const log = createFirestoreBodyLog({} as never, "u1", {
      ...outbox,
      whenReady: () => Promise.resolve(false),
    });
    void log.remove(DAY);
    await expect(log.listAll()).resolves.toEqual([entry(OTHER)]);
    void log.save(entry(DAY, 81_000));
    await expect(log.listAll()).resolves.toEqual([entry(DAY, 81_000), entry(OTHER)]);
  });
});
