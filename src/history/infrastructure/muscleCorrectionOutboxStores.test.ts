import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import type { MuscleCorrection } from "../domain/muscles/corrections";
import {
  createLocalStorageMuscleCorrectionOutbox,
  muscleCorrectionOutboxKey,
  refusedMuscleCorrectionsKey,
} from "./muscleCorrectionOutboxStores";

const correction: MuscleCorrection = { key: "press banca", primary: ["chest"], secondary: [] };
const REFUSED = "sportime.outbox.exerciseMuscles.u1.refused";

const keys = () =>
  Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? "").sort(
    (a, b) => (a < b ? -1 : a > b ? 1 : 0),
  );

describe("the muscle corrections' outbox and refused keys on this device (muscle-map D8)", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps held corrections under the outbox key and refused ones next to it", () => {
    expect(muscleCorrectionOutboxKey("u1")).toBe("sportime.outbox.exerciseMuscles.u1");
    expect(refusedMuscleCorrectionsKey("u1")).toBe(REFUSED);
    const { store, refused } = createLocalStorageMuscleCorrectionOutbox("u1");
    store.put?.({ id: correction.key, draft: correction });
    refused.save(["press banca", "remo"]);

    expect(createLocalStorageOutboxStore("sportime.outbox.exerciseMuscles.u1").load()).toEqual([
      { id: correction.key, draft: correction },
    ]);
    expect(localStorage.getItem(REFUSED)).toBe('["press banca","remo"]');
    // A later page load reads them back, and the outbox does not mistake them for held ones.
    const later = createLocalStorageMuscleCorrectionOutbox("u1");
    expect(later.refused.load()).toEqual(["press banca", "remo"]);
    expect(later.store.load()).toEqual([{ id: correction.key, draft: correction }]);
  });

  it("forgets the record once nothing refused is left", () => {
    const { refused } = createLocalStorageMuscleCorrectionOutbox("u1");
    refused.save(["remo"]);
    refused.save([]);
    expect(localStorage.getItem(REFUSED)).toBeNull();
  });

  it("ignores what it cannot read: corrupt JSON, another shape, or anything but exercise keys", () => {
    for (const raw of ["{not json", '{"remo":true}', '"remo"', "null"]) {
      localStorage.setItem(REFUSED, raw);
      expect(createLocalStorageMuscleCorrectionOutbox("u1").refused.load()).toEqual([]);
    }
    localStorage.setItem(REFUSED, '["remo", 7, null, "", "Press Banca", "press banca"]');
    expect(createLocalStorageMuscleCorrectionOutbox("u1").refused.load()).toEqual([
      "remo",
      "press banca",
    ]);
  });

  it("applies a change to the list stored now and returns the result", () => {
    const tabA = createLocalStorageMuscleCorrectionOutbox("u1").refused;
    const tabB = createLocalStorageMuscleCorrectionOutbox("u1").refused;
    expect(tabB.load()).toEqual([]);
    tabA.save(["remo"]);
    expect(tabB.update((stored) => [...stored, "curl"])).toEqual(["remo", "curl"]);
    expect(localStorage.getItem(REFUSED)).toBe('["remo","curl"]');
    expect(tabA.update(() => [])).toEqual([]);
    expect(localStorage.getItem(REFUSED)).toBeNull();
  });

  it("reports blocked storage on a change, and never throws", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { refused } = createLocalStorageMuscleCorrectionOutbox("u1");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(refused.update((stored) => [...stored, "remo"])).toBeNull();
    expect(() => {
      refused.save(["remo"]);
    }).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(2);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(refused.load()).toEqual([]);
  });

  it("discards held and refused corrections, and only this account's, as sign-out and account deletion do", () => {
    for (const user of ["u1", "u2"]) {
      const { store, refused } = createLocalStorageMuscleCorrectionOutbox(user);
      store.put?.({ id: correction.key, draft: correction });
      refused.save(["remo"]);
    }

    createLocalStorageMuscleCorrectionOutbox("u1").discard();

    expect(keys()).toEqual([
      "sportime.outbox.exerciseMuscles#press banca.u2",
      "sportime.outbox.exerciseMuscles.u2.refused",
    ]);
  });
});
