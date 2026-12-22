import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { MuscleCorrection } from "../domain/muscles/corrections";
import type { MuscleGroupId } from "../domain/muscles/muscleGroups";
import { createFirestoreMuscleCorrections } from "./firestoreMuscleCorrections";
import {
  createLocalStorageMuscleCorrectionOutbox,
  refusedMuscleCorrectionsKey,
} from "./muscleCorrectionOutboxStores";
import { device } from "./testing/deviceFirestore";

/**
 * What this device holds of the muscle corrections, over page loads, tabs and the end of the
 * account (muscle-map D12 c, d, e): the real adapter on localStorage, over a Firestore in memory
 * that keeps nothing of a page whose start-up never ended.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("./testing/deviceFirestore")).firestoreModule,
);

const KEY = "press banca";
const PATH = `users/u1/exerciseMuscles/${KEY}`;
const correct = (primary: MuscleGroupId[], key = KEY): MuscleCorrection => ({
  key,
  primary,
  secondary: [],
});
const stored = () => device.stored(PATH)?.primary;
const settle = async () => {
  for (let round = 0; round < 8; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

/** A tab of the app, or the page after a reload: its own adapter over what the device keeps. */
function openTab({ whenReady = device.whenStarted, endedElsewhere = (): boolean => false } = {}) {
  const outbox = createLocalStorageMuscleCorrectionOutbox("u1", endedElsewhere);
  const corrections = createFirestoreMuscleCorrections({} as never, "u1", {
    store: outbox.store,
    refused: outbox.refused,
    whenReady,
  });
  let list: MuscleCorrection[] = [];
  let refused: string[] = [];
  corrections.subscribe(
    (items) => {
      list = items;
    },
    () => undefined,
  );
  corrections.subscribeRefused((keys) => {
    refused = keys;
  });
  return { outbox, corrections, list: () => list, refused: () => refused };
}
const reload = (options?: { stalled?: boolean }) => {
  device.reload(options);
  return openTab();
};
const onDevice = () =>
  Object.keys(localStorage).filter((name) => name.startsWith("sportime.outbox.exerciseMuscles"));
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
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("a removal is held like a save (D12 c)", () => {
  /** The server has a correction this device knows, and this page's start-up stalls. */
  const stalledOver = async (primary: MuscleGroupId[]) => {
    device.serverSets(PATH, { primary, secondary: [] });
    openTab();
    await settle();
    return reload({ stalled: true });
  };

  it("save, then remove: after a reload only the removal is sent", async () => {
    const { corrections } = await stalledOver(["chest"]);
    const saved = outcomeOf(corrections.save(correct(["glutes"])));
    const removed = outcomeOf(corrections.remove(KEY));
    await settle();
    expect(onDevice()).toEqual([`sportime.outbox.exerciseMuscles#${KEY}.u1`]);
    expect([saved(), removed()]).toEqual(["waiting", "waiting"]);

    const later = reload();
    await settle();
    expect(device.taken()).toEqual([`-${PATH}`]);
    expect(later.list()).toEqual([]);
    expect(onDevice()).toEqual([]);
    await settle();
    expect(device.taken()).toHaveLength(1);
  });

  it("settles both once the server has the removal", async () => {
    const { corrections } = await stalledOver(["chest"]);
    const saved = outcomeOf(corrections.save(correct(["glutes"])));
    const removed = outcomeOf(corrections.remove(KEY));
    device.start();
    await settle();
    expect(device.taken()).toEqual([`-${PATH}`]);
    expect([saved(), removed()]).toEqual(["done", "done"]);
  });

  it("remove, then save again: the save is what is sent, before and after a reload", async () => {
    const { corrections } = await stalledOver(["chest"]);
    void corrections.remove(KEY);
    void corrections.save(correct(["glutes"]));
    await settle();
    const later = reload();
    await settle();
    expect(device.taken()).toEqual([PATH]);
    expect(stored()).toEqual(["glutes"]);
    expect(later.list()).toEqual([correct(["glutes"])]);

    // Also when Firestore has the removal and has not been answered.
    device.goOffline();
    const removed = outcomeOf(later.corrections.remove(KEY));
    await settle();
    expect(later.list()).toEqual([]);
    const saved = outcomeOf(later.corrections.save(correct(["abs"])));
    await settle();
    expect(later.list()).toEqual([correct(["abs"])]);
    device.goOnline();
    await settle();
    expect(device.taken()).toEqual([PATH, `-${PATH}`, PATH]);
    expect(stored()).toEqual(["abs"]);
    expect([removed(), saved()]).toEqual(["done", "done"]);
    expect(onDevice()).toEqual([]);
  });

  it("removes twice as once", async () => {
    const { corrections } = await stalledOver(["chest"]);
    const outcomes = [corrections.remove(KEY), corrections.remove(KEY)].map(outcomeOf);
    device.start();
    await settle();
    expect(device.taken()).toEqual([`-${PATH}`]);
    expect(outcomes.map((outcome) => outcome())).toEqual(["done", "done"]);
    // And once more, with nothing left to remove.
    const again = outcomeOf(corrections.remove(KEY));
    await settle();
    expect(again()).toBe("done");
    expect(onDevice()).toEqual([]);
  });

  it("reports a refused removal, shows the correction again and does not send it again", async () => {
    device.serverSets(PATH, { primary: ["chest"], secondary: [] });
    const { corrections, list, refused } = openTab();
    await settle();
    device.refuse(() => true);
    const removed = outcomeOf(corrections.remove(KEY));
    expect(list()).toEqual([]);
    await settle();
    expect(removed()).toBe("refused");
    expect(list()).toEqual([correct(["chest"])]);
    expect(refused()).toEqual([KEY]);
    device.refuse(() => false);
    await expect(corrections.flushNow()).resolves.toBe(0);
    await settle();
    expect(device.taken()).toEqual([]);
    // Removing it again is a new change: the old refusal is no longer one to tell.
    await corrections.remove(KEY);
    expect(refused()).toEqual([]);
    expect(stored()).toBeUndefined();
  });

  it("reports one held from an earlier page load that the server refuses", async () => {
    const { corrections } = await stalledOver(["chest"]);
    void corrections.remove(KEY);
    await settle();
    device.refuse(() => true);
    const later = reload();
    await settle();
    expect(later.refused()).toEqual([KEY]);
    expect(later.list()).toEqual([correct(["chest"])]);
    expect(onDevice()).toEqual([refusedMuscleCorrectionsKey("u1")]);
  });

  it("counts as unsent for a sign-out while it is held", async () => {
    const { corrections } = openTab({ whenReady: () => Promise.resolve(false) });
    void corrections.remove(KEY);
    await expect(corrections.flushNow()).resolves.toBe(1);
  });

  it("never comes from a held value that cannot be read, which is dropped", async () => {
    device.serverSets(PATH, { primary: ["chest"], secondary: [] });
    for (const draft of [
      { ...correct([]) },
      { key: KEY },
      { key: KEY, primary: ["neck"], secondary: [] },
      { key: KEY, primary: ["neck"], secondary: [], removed: true },
      { key: "remo", removed: true },
      { key: KEY, removed: "yes" },
      { removed: true },
      "removed",
      null,
    ]) {
      localStorage.setItem(
        `sportime.outbox.exerciseMuscles#${KEY}.u1`,
        JSON.stringify({ id: KEY, draft }),
      );
      const { list } = reload();
      await settle();
      expect(device.taken(), JSON.stringify(draft)).toEqual([]);
      expect(list(), JSON.stringify(draft)).toEqual([correct(["chest"])]);
      expect(onDevice()).toEqual([]);
    }
  });

  describe("with two tabs", () => {
    it("the later change wins: a save over the other's removal, a removal over the other's save", async () => {
      device.serverSets(PATH, { primary: ["chest"], secondary: [] });
      openTab();
      await settle();
      device.reload({ stalled: true });
      const [here, there] = [openTab(), openTab()];
      const outcomes = [
        outcomeOf(here.corrections.remove(KEY)),
        outcomeOf(there.corrections.save(correct(["glutes"]))),
      ];
      await settle();
      device.start();
      await settle();
      expect(stored()).toEqual(["glutes"]);
      expect(here.list()).toEqual([correct(["glutes"])]);
      expect(there.list()).toEqual([correct(["glutes"])]);
      expect(onDevice()).toEqual([]);
      expect(outcomes.map((outcome) => outcome())).toEqual(["done", "done"]);

      device.goOffline();
      void there.corrections.save(correct(["abs"]));
      await settle();
      void here.corrections.remove(KEY);
      await settle();
      expect([here.list(), there.list()]).toEqual([[], []]);
      device.goOnline();
      await settle();
      expect(stored()).toBeUndefined();
      expect([here.list(), there.list()]).toEqual([[], []]);
      expect(onDevice()).toEqual([]);
    });
  });
});

describe("what the server refuses is kept on the device (D12 e)", () => {
  it("a save made on this page, until dismissed or changed again", async () => {
    device.refuse(() => true);
    const { corrections, refused } = openTab();
    const saved = outcomeOf(corrections.save(correct(["glutes"])));
    void corrections.save(correct(["abs"], "crunch")).catch(() => undefined);
    await settle();
    expect(saved()).toBe("refused");
    expect(refused()).toEqual(["crunch", KEY]);
    const later = reload();
    expect(later.refused()).toEqual(["crunch", KEY]);
    later.corrections.dismissRefused("crunch");
    device.refuse(() => false);
    await later.corrections.save(correct(["glutes"]));
    expect(later.refused()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("but not an older version that a newer one replaced meanwhile", async () => {
    const { corrections, refused } = openTab();
    await settle();
    device.goOffline();
    void corrections.save(correct(["glutes"])).catch(() => undefined);
    await settle();
    void corrections.save(correct(["abs"]));
    await settle();
    let answers = 0;
    // The first is refused, the second is not.
    device.refuse(() => (answers += 1) === 1);
    device.goOnline();
    await settle();
    expect(stored()).toEqual(["abs"]);
    expect(refused()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });
});

describe("once the account's local data is discarded (D12 d)", () => {
  /** A save Firestore has and the server has not answered; both then refuse it. */
  const refusedLate = async (tab: ReturnType<typeof openTab>, between: () => void) => {
    await settle();
    device.goOffline();
    void tab.corrections.save(correct(["glutes"])).catch(() => undefined);
    await settle();
    expect(tab.outbox.store.load()).toEqual([]);
    between();
    device.refuse(() => true);
    device.goOnline();
    await settle();
  };

  it("a late refusal writes nothing on the device", async () => {
    const tab = openTab();
    tab.outbox.refused.save(["remo"]);
    await refusedLate(tab, () => {
      tab.outbox.discard();
    });
    expect(onDevice()).toEqual([]);
    expect(tab.refused()).toEqual([]);
  });

  it("nor does one in another tab, which hears that the account ended there", async () => {
    let ended = false;
    const tab = openTab({ endedElsewhere: () => ended });
    await refusedLate(tab, () => {
      createLocalStorageMuscleCorrectionOutbox("u1").discard();
      ended = true;
    });
    expect(onDevice()).toEqual([]);
  });

  it("but changes made after a deletion that failed are held and told as ever", async () => {
    const tab = openTab();
    tab.outbox.discard();
    await refusedLate(tab, () => undefined);
    expect(onDevice()).toEqual([refusedMuscleCorrectionsKey("u1")]);
    expect(tab.refused()).toEqual([KEY]);
  });
});
