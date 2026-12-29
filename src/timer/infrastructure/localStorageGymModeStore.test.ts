import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { parseGymMode } from "../domain/gymMode";
import { localStorageGymModeStore as store } from "./localStorageGymModeStore";

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("remembers the choice on this device (gym-mode S7)", () => {
  expect(parseGymMode(store.get())).toBe(false);
  store.set(true);
  expect(parseGymMode(store.get())).toBe(true);
  store.set(false);
  expect(parseGymMode(store.get())).toBe(false);
});

it("a storage that is blocked or full only does not remember it", () => {
  const refuse = () => {
    throw new Error("QuotaExceededError");
  };
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
  store.set(true);
  expect(store.get()).toBeNull();
});
