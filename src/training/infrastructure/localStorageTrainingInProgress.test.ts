import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Routine } from "../../routines/domain/routine";
import { logSet, startTraining } from "../domain/training";
import {
  createLocalStorageTrainingInProgress,
  trainingInProgressKey,
} from "./localStorageTrainingInProgress";

const routine: Routine = {
  id: "r1",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Bench press", restSeconds: 90 }] }],
};
const training = logSet(startTraining(routine, 1_000), { reps: 10, weight: 60, weightUnit: "kg" });

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("keeps the training in progress on this device, per account (T11, S13)", () => {
  const kept = createLocalStorageTrainingInProgress("u1");
  expect(kept.load()).toBeNull();
  kept.save(training);
  expect(createLocalStorageTrainingInProgress("u1").load()).toEqual(training);
  expect(createLocalStorageTrainingInProgress("u2").load()).toBeNull();
  expect(trainingInProgressKey("u1")).toBe("sportime.training.u1");
  expect(localStorage.getItem("sportime.training.u1")).not.toBeNull();
});

it("erases its key, leaving everything else", () => {
  localStorage.setItem("sportime.language", "es");
  createLocalStorageTrainingInProgress("u1").save(training);
  createLocalStorageTrainingInProgress("u2").save(training);
  createLocalStorageTrainingInProgress("u1").erase();
  expect(localStorage.getItem("sportime.training.u1")).toBeNull();
  expect(createLocalStorageTrainingInProgress("u2").load()).toEqual(training);
  expect(localStorage.getItem("sportime.language")).toBe("es");
});

it("drops what it cannot read, so it is not offered again", () => {
  for (const raw of ["not json", "{}", "null", "[]", JSON.stringify({ ...training, current: 9 })]) {
    localStorage.setItem("sportime.training.u1", raw);
    expect(createLocalStorageTrainingInProgress("u1").load()).toBeNull();
    expect(localStorage.getItem("sportime.training.u1")).toBeNull();
  }
});

it("keeps training when the storage is full or blocked", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("QuotaExceededError");
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  expect(() => {
    createLocalStorageTrainingInProgress("u1").save(training);
  }).not.toThrow();
  expect(console.warn).toHaveBeenCalled();
});

it("resumes a training kept by the version before groups, ungrouped (routine-groups D4)", () => {
  // Exactly what the previous version wrote: no `groups` key.
  localStorage.setItem(
    "sportime.training.u1",
    '{"routineId":"r1","routine":"Push","startedAt":1000,' +
      '"exercises":[{"exercise":{"name":"Bench press","restSeconds":90},"position":1}],' +
      '"current":0,"sets":[[{"reps":10,"weight":60,"weightUnit":"kg"}]]}',
  );
  const loaded = createLocalStorageTrainingInProgress("u1").load();
  expect(loaded).toEqual(training);
  expect(loaded?.groups).toBeUndefined();
});

it("keeps a grouped training's groups (routine-groups D4)", () => {
  const grouped = startTraining(
    {
      ...routine,
      stages: [{ exercises: [{ name: "Press" }, { name: "Row" }] }],
      groups: [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 60 }],
    },
    1_000,
  );
  const kept = createLocalStorageTrainingInProgress("u1");
  kept.save(logSet(grouped, { reps: 8 }));
  expect(kept.load()).toEqual(logSet(grouped, { reps: 8 }));
  expect(kept.load()?.current).toBe(1);
});

describe("the rest kept apart from the training (gym-mode D5)", () => {
  const REST_KEY = "sportime.rest.u1";
  const rest = { routineId: "r1", trainingStartedAt: 1_000, seconds: 90, startedAt: 5_000 };

  it("is kept under its own key, and the training is stored exactly as before", () => {
    const kept = createLocalStorageTrainingInProgress("u1");
    kept.save(training);
    const stored = localStorage.getItem("sportime.training.u1");
    kept.saveRest(rest);
    expect(localStorage.getItem("sportime.training.u1")).toBe(stored);
    expect(stored).toBe(JSON.stringify(training));
    expect(createLocalStorageTrainingInProgress("u1").loadRest(training)).toEqual(rest);
    expect(createLocalStorageTrainingInProgress("u2").loadRest(training)).toBeNull();
    kept.eraseRest();
    expect(localStorage.getItem(REST_KEY)).toBeNull();
    expect(kept.load()).toEqual(training);
  });

  it("goes with its training", () => {
    const kept = createLocalStorageTrainingInProgress("u1");
    kept.save(training);
    kept.saveRest(rest);
    kept.erase();
    expect(localStorage).toHaveLength(0);
  });

  it("is dropped when it is not of that training, or there is none", () => {
    const kept = createLocalStorageTrainingInProgress("u1");
    for (const other of [
      { ...rest, routineId: "r2" },
      { ...rest, trainingStartedAt: 2_000 },
    ]) {
      kept.saveRest(other);
      expect(kept.loadRest(training)).toBeNull();
      expect(localStorage.getItem(REST_KEY)).toBeNull();
    }
    kept.saveRest(rest);
    expect(kept.load()).toBeNull();
    expect(localStorage.getItem(REST_KEY)).toBeNull();
  });

  it("is dropped when it cannot be read whole", () => {
    const kept = createLocalStorageTrainingInProgress("u1");
    for (const raw of [
      "not json",
      "null",
      "[]",
      JSON.stringify({ ...rest, seconds: 0 }),
      JSON.stringify({ ...rest, seconds: 3_601 }),
      JSON.stringify({ ...rest, startedAt: "5" }),
    ]) {
      localStorage.setItem(REST_KEY, raw);
      expect(kept.loadRest(training)).toBeNull();
      expect(localStorage.getItem(REST_KEY)).toBeNull();
    }
  });

  it("never breaks the training when the storage is full or blocked", () => {
    const fails = () => {
      throw new Error("QuotaExceededError");
    };
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(fails);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(fails);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(fails);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const kept = createLocalStorageTrainingInProgress("u1");
    kept.saveRest(rest);
    kept.eraseRest();
    expect(kept.loadRest(training)).toBeNull();
    expect(warn).toHaveBeenCalled();
  });
});

it("keeps neither the training nor its rest once the account's session ended in another tab (gym-mode D12)", () => {
  let ended = false;
  const kept = createLocalStorageTrainingInProgress("u1", { ended: () => ended });
  const rest = { routineId: "r1", trainingStartedAt: 1_000, seconds: 90, startedAt: 5_000 };
  kept.save(training);
  kept.saveRest(rest);
  expect(localStorage).toHaveLength(2);
  kept.erase();
  ended = true;
  kept.save(training);
  kept.saveRest(rest);
  expect(localStorage).toHaveLength(0);
});
