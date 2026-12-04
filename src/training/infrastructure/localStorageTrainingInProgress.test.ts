import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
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
