import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { WeightStep } from "../domain/weightStep";
import { createFirestoreWeightSteps } from "../infrastructure/firestoreWeightSteps";
import { device } from "../infrastructure/testing/deviceFirestore";
import { createLocalStorageWeightStepOutbox } from "../infrastructure/weightStepOutboxStores";
import { useWeightSteps } from "./useWeightSteps";

/**
 * The steps as the screens will use them (next-weight D8): the hook with the real adapter and its
 * outbox on localStorage, over a Firestore in memory.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("../infrastructure/testing/deviceFirestore")).firestoreModule,
);

const COLLECTION = "users/u1/weightSteps";
const PATH = `${COLLECTION}/press banca`;
const press = (step: number): WeightStep => ({ key: "press banca", step, unit: "kg" });

/** Lets everything asked for so far happen, answers of the server included. */
const settle = () =>
  act(async () => {
    for (let round = 0; round < 8; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });
/** Apart from the change, whose effects, such as a new subscription, run when its `act` ends. */
const now = async (change: () => void = () => undefined) => {
  act(change);
  await settle();
};

function openPage(shown: boolean | string = false) {
  const outbox = createLocalStorageWeightStepOutbox("u1");
  const store = createFirestoreWeightSteps({} as never, "u1", {
    store: outbox.store,
    refused: outbox.refused,
    whenReady: device.whenStarted,
  });
  const { result, rerender } = renderHook((props) => useWeightSteps(store, props), {
    initialProps: { shown, blocked: false },
  });
  return { steps: () => result.current!, store, rerender };
}

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("useWeightSteps", () => {
  it("is nothing without a store", () => {
    const { result } = renderHook(() => useWeightSteps(undefined, { shown: true }));
    expect(result.current).toBeUndefined();
  });

  it("is loading until something answers, cached offline, and confirmed by the server (D12 a)", async () => {
    device.serverSets(PATH, { step: 5, unit: "kg" });
    device.reload({ stalled: true });
    const { steps } = openPage();
    await now();
    expect(steps()).toMatchObject({ list: [], state: "loading", blocked: false, unsaved: [] });
    await now(() => {
      device.start();
    });
    expect(steps()).toMatchObject({ list: [press(5)], state: "confirmed" });
    await now(() => {
      device.goOffline();
    });
    expect(steps()).toMatchObject({ list: [press(5)], state: "cached" });
  });

  it("saves by the exercise's name and goes back to the default, without waiting for the server", async () => {
    const { steps } = openPage();
    await now();
    device.goOffline();
    await now(() => {
      steps().save("Press  Bánca", { step: 1.5, unit: "lb" });
    });
    expect(steps().list).toEqual([{ key: "press banca", step: 1.5, unit: "lb" }]);
    expect(device.stored(PATH)).toBeUndefined();
    await now(() => {
      device.goOnline();
    });
    expect(device.stored(PATH)).toEqual({ step: 1.5, unit: "lb", updatedAt: "server time" });
    await now(() => {
      steps().restoreDefault("PRESS BANCA");
    });
    expect(steps()).toMatchObject({ list: [], unsaved: [] });
    expect(device.stored(PATH)).toBeUndefined();
  });

  it("tells a refusal, over a reload too, until it is dismissed (D12 e)", async () => {
    const { steps } = openPage();
    await now();
    device.refuse(() => true);
    await now(() => {
      steps().save("Press banca", { step: 5, unit: "kg" });
    });
    expect(steps()).toMatchObject({
      list: [],
      unsaved: [{ key: "press banca", kind: "denied" }],
    });
    cleanup();
    device.reload();
    const later = openPage();
    await now();
    expect(later.steps().unsaved).toEqual([{ key: "press banca" }]);
    await now(() => {
      later.steps().dismiss("press banca");
    });
    expect(later.steps().unsaved).toEqual([]);
    expect(localStorage).toHaveLength(0);
  });

  it("never sends an exercise whose key is empty, and says it was not saved (D7)", async () => {
    const { steps } = openPage();
    await now();
    await now(() => {
      steps().save("!!!", { step: 5, unit: "kg" });
    });
    expect(steps().list).toEqual([]);
    expect(steps().unsaved.map(({ key }) => key)).toEqual([""]);
    expect(device.taken()).toEqual([]);
    expect(localStorage).toHaveLength(0);
  });

  it("stays failed after a failed read until a screen opens, it is retried or a step changes (D12 b)", async () => {
    device.serverSets(PATH, { step: 5, unit: "kg" });
    const { steps, rerender } = openPage();
    await now();
    const failAndExpect = async () => {
      await now(() => {
        device.failReads();
      });
      expect(steps()).toMatchObject({ list: [], state: "failed" });
    };
    await failAndExpect();
    rerender({ shown: "training" as never, blocked: false });
    await now();
    expect(steps()).toMatchObject({ list: [press(5)], state: "confirmed" });
    await failAndExpect();
    await now(() => {
      steps().retry();
    });
    expect(steps().state).toBe("confirmed");
    await failAndExpect();
    await now(() => {
      steps().save("Press banca", { step: 1, unit: "kg" });
    });
    expect(steps()).toMatchObject({ list: [press(1)], state: "confirmed" });
    // One read at the start and one for each of those, and none while it had not failed.
    await now(() => {
      steps().retry();
    });
    expect(device.reads(COLLECTION)).toBe(4);
  });

  it("stays failed while the outbox still tells what it holds (D12 b)", async () => {
    const { steps, store } = openPage();
    await now();
    await now(() => {
      device.failReads();
    });
    // As a change made in another tab would be told.
    await now(() => {
      void store.save(press(1));
    });
    expect(steps()).toMatchObject({ list: [], state: "failed" });
  });

  it("says when the account's session is ending (D12 f)", () => {
    const { steps, rerender } = openPage();
    rerender({ shown: false, blocked: true });
    expect(steps().blocked).toBe(true);
  });
});
