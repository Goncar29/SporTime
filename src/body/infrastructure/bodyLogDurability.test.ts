import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createSignOutSignal } from "../../account/infrastructure/signOutSignal";
import { device } from "../../history/infrastructure/testing/deviceFirestore";
import type { BodyEntry } from "../domain/bodyEntry";
import { createLocalStorageBodyOutbox, refusedBodyDaysKey } from "./bodyOutboxStores";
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

/** A tab of the app; `refused` is every list of refused days it was told, in order. */
function openTab() {
  const outbox = createLocalStorageBodyOutbox("u1", createSignOutSignal());
  const log = createFirestoreBodyLog({} as never, "u1", {
    ...outbox,
    whenReady: device.whenStarted,
  });
  const refused: string[][] = [];
  log.subscribeRefused((dates) => refused.push(dates));
  return { log, outbox, refused };
}
const onDevice = () => Object.keys(localStorage).filter((name) => !name.endsWith("signedOut"));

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
  expect(onDevice()).toEqual([]);
  return tab;
}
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
