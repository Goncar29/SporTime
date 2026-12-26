import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { INVALID_WEIGHT_STEP, type WeightStep } from "../domain/weightStep";
import { createFirestoreMuscleCorrections } from "./firestoreMuscleCorrections";
import { createFirestoreWeightSteps } from "./firestoreWeightSteps";
import { createLocalStorageMuscleCorrectionOutbox } from "./muscleCorrectionOutboxStores";
import { device } from "./testing/deviceFirestore";
import {
  createLocalStorageWeightStepOutbox,
  refusedWeightStepsKey,
  weightStepOutboxKey,
} from "./weightStepOutboxStores";

/**
 * The weight step of each exercise (next-weight D7, D8), with the same promises as the muscle
 * corrections (muscle-map D12): the real adapter on localStorage, over a Firestore in memory that
 * keeps nothing of a page whose start-up never ended.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("./testing/deviceFirestore")).firestoreModule,
);

const KEY = "press banca";
const PATH = `users/u1/weightSteps/${KEY}`;
const stepOf = (step: number, key = KEY, unit: "kg" | "lb" = "kg"): WeightStep => ({
  key,
  step,
  unit,
});
const stored = () => device.stored(PATH)?.step;
const settle = async () => {
  for (let round = 0; round < 8; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

/** A tab of the app, or the page after a reload: its own adapter over what the device keeps. */
function openTab({
  whenReady = device.whenStarted,
  endedElsewhere = (): boolean => false,
  guard = undefined as (<T>(write: () => Promise<T>) => Promise<T>) | undefined,
} = {}) {
  const outbox = createLocalStorageWeightStepOutbox("u1", endedElsewhere);
  const steps = createFirestoreWeightSteps({} as never, "u1", {
    store: outbox.store,
    refused: outbox.refused,
    whenReady,
    guard,
  });
  let list: WeightStep[] = [];
  let refused: string[] = [];
  const told: [WeightStep[], string][] = [];
  const errors: Error[] = [];
  steps.subscribe(
    (items, source) => {
      list = items;
      told.push([items, source]);
    },
    (error) => {
      errors.push(error);
    },
  );
  steps.subscribeRefused((keys) => {
    refused = keys;
  });
  return { outbox, steps, list: () => list, refused: () => refused, told, errors };
}
const reload = (options?: { stalled?: boolean }) => {
  device.reload(options);
  return openTab();
};
const onDevice = () =>
  Object.keys(localStorage)
    .filter((name) => name.startsWith("sportime.outbox."))
    .sort();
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

describe("where a step is stored (D7)", () => {
  it("is one document per exercise key with exactly step, unit and the server's time", async () => {
    const { steps, list } = openTab();
    await steps.save({ ...stepOf(1.5, KEY, "lb"), note: "x" } as WeightStep);
    expect(device.stored(PATH)).toEqual({ step: 1.5, unit: "lb", updatedAt: "server time" });
    await steps.save(stepOf(5));
    expect(device.stored(PATH)).toEqual({ step: 5, unit: "kg", updatedAt: "server time" });
    expect(list()).toEqual([stepOf(5)]);
    await steps.remove(KEY);
    expect(device.stored(PATH)).toBeUndefined();
    expect(list()).toEqual([]);
  });

  it("reads leniently: a document out of bounds counts as none, and the rest are listed by key", async () => {
    device.serverSets("users/u1/weightSteps/remo", { step: 1, unit: "kg" });
    device.serverSets("users/u1/weightSteps/curl", { step: 5, unit: "lb", more: 1 });
    device.serverSets("users/u1/weightSteps/zero", { step: 0, unit: "kg" });
    device.serverSets("users/u1/weightSteps/stones", { step: 1, unit: "st" });
    device.serverSets("users/u1/weightSteps/nothing", {});
    const { list } = openTab();
    await settle();
    expect(list()).toEqual([stepOf(5, "curl", "lb"), stepOf(1, "remo")]);
  });

  it("refuses a step that cannot be stored, and any change under an empty key, holding nothing", async () => {
    const { steps, refused } = openTab();
    await settle();
    for (const broken of [
      stepOf(0),
      stepOf(-1),
      stepOf(100.5),
      stepOf(1.25),
      stepOf(Number.NaN),
      stepOf(2.5, KEY, "st" as "kg"),
      stepOf(2.5, ""),
      stepOf(2.5, "Press Banca"),
    ]) {
      await expect(steps.save(broken)).rejects.toThrow(INVALID_WEIGHT_STEP);
    }
    await expect(steps.remove("")).rejects.toThrow(INVALID_WEIGHT_STEP);
    await settle();
    expect(device.taken()).toEqual([]);
    expect(onDevice()).toEqual([]);
    expect(refused()).toEqual([]);
  });

  it("holds unsent steps under an account's own keys, apart from the muscle corrections", async () => {
    expect(weightStepOutboxKey("u1")).toBe("sportime.outbox.weightSteps.u1");
    expect(refusedWeightStepsKey("u1")).toBe("sportime.outbox.weightSteps.u1.refused");
    device.reload({ stalled: true });
    const { steps, outbox } = openTab();
    const muscleOutbox = createLocalStorageMuscleCorrectionOutbox("u1");
    const corrections = createFirestoreMuscleCorrections({} as never, "u1", {
      store: muscleOutbox.store,
      whenReady: device.whenStarted,
    });
    void steps.save(stepOf(5));
    void corrections.save({ key: KEY, primary: ["chest"], secondary: [] });
    const theirs = createLocalStorageWeightStepOutbox("u2");
    theirs.store.put?.({ id: KEY, draft: stepOf(1) });
    theirs.refused.save(["remo"]);
    await settle();
    expect(onDevice()).toEqual([
      `sportime.outbox.exerciseMuscles#${KEY}.u1`,
      `sportime.outbox.weightSteps#${KEY}.u1`,
      `sportime.outbox.weightSteps#${KEY}.u2`,
      "sportime.outbox.weightSteps.u2.refused",
    ]);
    device.start();
    await settle();
    expect(device.stored(PATH)).toEqual({ step: 5, unit: "kg", updatedAt: "server time" });
    expect(device.stored(`users/u1/exerciseMuscles/${KEY}`)).toEqual({
      primary: ["chest"],
      secondary: [],
      updatedAt: "server time",
    });

    outbox.refused.save([KEY]);
    muscleOutbox.refused.save([KEY]);
    outbox.discard();
    expect(muscleOutbox.refused.load()).toEqual([KEY]);
    expect(theirs.store.load()).toHaveLength(1);
    expect(theirs.refused.load()).toEqual(["remo"]);
  });
});

describe("who answered is told with the steps (D12 a)", () => {
  it("says only this device's unsent ones until something answers, then the server", async () => {
    device.serverSets("users/u1/weightSteps/remo", { step: 1, unit: "kg" });
    device.reload({ stalled: true });
    const { steps, told } = openTab();
    await settle();
    // Before any answer, no steps would be a guess.
    expect(told).toEqual([]);
    void steps.save(stepOf(5));
    await settle();
    expect(told).toEqual([[[stepOf(5)], "device"]]);
    device.start();
    await settle();
    expect(told.at(-1)).toEqual([[stepOf(5), stepOf(1, "remo")], "server"]);
  });

  it("says offline that only this device's copy answered, and tells again when the server does", async () => {
    device.goOffline();
    const { told } = openTab();
    await settle();
    expect(told).toEqual([[[], "cache"]]);
    device.goOnline();
    await settle();
    expect(told).toEqual([
      [[], "cache"],
      [[], "server"],
    ]);
  });

  it("passes a failed read on", async () => {
    const { errors } = openTab();
    await settle();
    device.failReads({ only: "users/u1/weightSteps" });
    expect(errors).toHaveLength(1);
  });
});

describe("a step is held on the device until Firestore has it (D8)", () => {
  it("survives a reload before the start-up ended, and only the last of two is sent", async () => {
    device.reload({ stalled: true });
    const { steps } = openTab();
    const outcomes = [steps.save(stepOf(1)), steps.save(stepOf(5))].map(outcomeOf);
    await settle();
    expect(onDevice()).toEqual([`sportime.outbox.weightSteps#${KEY}.u1`]);
    expect(outcomes.map((outcome) => outcome())).toEqual(["waiting", "waiting"]);
    const later = reload();
    expect(later.list()).toEqual([stepOf(5)]);
    await settle();
    expect(device.taken()).toEqual([PATH]);
    expect(stored()).toBe(5);
    expect(onDevice()).toEqual([]);
  });

  it("sends an edit made offline over one the cache already holds", async () => {
    const { steps, list } = openTab();
    await settle();
    device.goOffline();
    const outcomes = [outcomeOf(steps.save(stepOf(1)))];
    await settle();
    outcomes.push(outcomeOf(steps.save(stepOf(5))));
    await settle();
    expect(list()).toEqual([stepOf(5)]);
    expect(stored()).toBeUndefined();
    device.goOnline();
    await settle();
    expect(stored()).toBe(5);
    expect(outcomes.map((outcome) => outcome())).toEqual(["done", "done"]);
    expect(onDevice()).toEqual([]);
  });

  it("counts as unsent for a sign-out while it is held, saved or removed", async () => {
    const { steps } = openTab({ whenReady: () => Promise.resolve(false) });
    void steps.save(stepOf(5));
    await expect(steps.flushNow()).resolves.toBe(1);
    void steps.remove("remo");
    await expect(steps.flushNow()).resolves.toBe(2);
  });

  it("runs every change under the account's lock, and holds nothing when it refuses", async () => {
    const { steps } = openTab({ guard: () => Promise.reject(new Error("signed out elsewhere")) });
    await expect(steps.save(stepOf(5))).rejects.toThrow("signed out elsewhere");
    await expect(steps.remove(KEY)).rejects.toThrow("signed out elsewhere");
    await settle();
    expect(device.taken()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });
});

describe("going back to the default is held like a save (D12 c)", () => {
  /** The server has a step this device knows, and this page's start-up stalls. */
  const stalledOver = async (step: number) => {
    device.serverSets(PATH, { step, unit: "kg" });
    openTab();
    await settle();
    return reload({ stalled: true });
  };

  it("save, then remove: after a reload only the removal is sent, and the step is hidden", async () => {
    const { steps } = await stalledOver(1);
    void steps.save(stepOf(5));
    void steps.remove(KEY);
    await settle();
    expect(onDevice()).toEqual([`sportime.outbox.weightSteps#${KEY}.u1`]);
    const later = reload();
    await settle();
    expect(device.taken()).toEqual([`-${PATH}`]);
    expect(later.list()).toEqual([]);
    expect(later.told.flatMap(([items]) => items)).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("remove, then save again: the save is what is sent", async () => {
    const { steps } = await stalledOver(1);
    const outcomes = [steps.remove(KEY), steps.save(stepOf(5))].map(outcomeOf);
    device.start();
    await settle();
    expect(device.taken()).toEqual([PATH]);
    expect(stored()).toBe(5);
    expect(outcomes.map((outcome) => outcome())).toEqual(["done", "done"]);
  });

  it("never comes from a held value that cannot be read, which is dropped", async () => {
    device.serverSets(PATH, { step: 1, unit: "kg" });
    for (const draft of [
      { key: KEY },
      { key: KEY, step: null, unit: "kg" },
      { key: KEY, step: 0, unit: "kg" },
      { key: KEY, step: 0, unit: "kg", removed: true },
      { key: "remo", removed: true },
      { key: KEY, removed: "yes" },
      { removed: true },
      "removed",
      null,
    ]) {
      localStorage.setItem(
        `sportime.outbox.weightSteps#${KEY}.u1`,
        JSON.stringify({ id: KEY, draft }),
      );
      const { list } = reload();
      await settle();
      expect(device.taken(), JSON.stringify(draft)).toEqual([]);
      expect(list(), JSON.stringify(draft)).toEqual([stepOf(1)]);
      expect(onDevice()).toEqual([]);
    }
  });

  it("with two tabs, the later change wins", async () => {
    await stalledOver(1);
    const [here, there] = [openTab(), openTab()];
    void here.steps.remove(KEY);
    void there.steps.save(stepOf(5));
    await settle();
    device.start();
    await settle();
    expect(stored()).toBe(5);
    expect([here.list(), there.list()]).toEqual([[stepOf(5)], [stepOf(5)]]);
    expect(onDevice()).toEqual([]);
  });
});

describe("what the server refuses is kept until dismissed (D12 e)", () => {
  it("over a reload, whether saved or removed, until dismissed or changed again", async () => {
    device.serverSets("users/u1/weightSteps/remo", { step: 1, unit: "kg" });
    const { steps, refused, list } = openTab();
    await settle();
    device.refuse(() => true);
    const outcomes = [steps.save(stepOf(5)), steps.remove("remo")].map(outcomeOf);
    await settle();
    expect(outcomes.map((outcome) => outcome())).toEqual(["refused", "refused"]);
    expect(refused()).toEqual([KEY, "remo"]);
    // Neither was stored, so what the server has is shown again.
    expect(list()).toEqual([stepOf(1, "remo")]);
    expect(onDevice()).toEqual([refusedWeightStepsKey("u1")]);

    const later = reload();
    expect(later.refused()).toEqual([KEY, "remo"]);
    later.steps.dismissRefused("remo");
    device.refuse(() => false);
    await later.steps.save(stepOf(5));
    expect(later.refused()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("also one an earlier visit left held", async () => {
    device.reload({ stalled: true });
    void openTab().steps.save(stepOf(5));
    await settle();
    device.refuse(() => true);
    const later = reload();
    await settle();
    expect(later.refused()).toEqual([KEY]);
    expect(later.list()).toEqual([]);
    expect(onDevice()).toEqual([refusedWeightStepsKey("u1")]);
  });

  it("but not an older version that a newer one replaced meanwhile", async () => {
    const { steps, refused } = openTab();
    await settle();
    device.goOffline();
    void steps.save(stepOf(1)).catch(() => undefined);
    await settle();
    void steps.save(stepOf(5));
    await settle();
    let answers = 0;
    device.refuse(() => (answers += 1) === 1);
    device.goOnline();
    await settle();
    expect(stored()).toBe(5);
    expect(refused()).toEqual([]);
  });
});

describe("once the account's local data is discarded (D12 d)", () => {
  /** A save Firestore has and the server has not answered; it then refuses it. */
  const refusedLate = async (tab: ReturnType<typeof openTab>, between: () => void) => {
    await settle();
    device.goOffline();
    void tab.steps.save(stepOf(5)).catch(() => undefined);
    await settle();
    expect(tab.outbox.store.load()).toEqual([]);
    between();
    device.refuse(() => true);
    device.goOnline();
    await settle();
  };

  it("nothing held or refused is left, and a late refusal writes nothing", async () => {
    const tab = openTab();
    tab.outbox.refused.save(["remo"]);
    await refusedLate(tab, () => {
      tab.outbox.store.put?.({ id: "curl", draft: { key: "curl", removed: true } });
      tab.outbox.discard();
      expect(onDevice()).toEqual([]);
    });
    expect(onDevice()).toEqual([]);
    expect(tab.refused()).toEqual([]);
  });

  it("nor does one in another tab, which hears that the account ended there", async () => {
    let ended = false;
    const tab = openTab({ endedElsewhere: () => ended });
    await refusedLate(tab, () => {
      createLocalStorageWeightStepOutbox("u1").discard();
      ended = true;
    });
    expect(onDevice()).toEqual([]);
  });

  it("but changes made after a deletion that failed are held and told as ever", async () => {
    const tab = openTab();
    tab.outbox.discard();
    await refusedLate(tab, () => undefined);
    expect(onDevice()).toEqual([refusedWeightStepsKey("u1")]);
    expect(tab.refused()).toEqual([KEY]);
  });
});
