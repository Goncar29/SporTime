import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DEFAULT_PLATE_SETTINGS } from "../domain/plateSettings";
import { localStoragePlateSettingsStore } from "./localStoragePlateSettingsStore";

const KEY = "sportime.plateSettings";

describe("localStoragePlateSettingsStore", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("reads nothing before anything is saved", () => {
    expect(localStoragePlateSettingsStore.get()).toBeNull();
  });

  it("saves the settings as JSON under sportime.plateSettings and reads them back", () => {
    const settings = { ...DEFAULT_PLATE_SETTINGS, kg: { bar: 15, plates: [15, 10] } };
    localStoragePlateSettingsStore.set(settings);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toEqual(settings);
    expect(localStoragePlateSettingsStore.get()).toBe(JSON.stringify(settings));
  });

  it("ignores blocked storage: nothing is read and saving does not throw", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    expect(localStoragePlateSettingsStore.get()).toBeNull();
    expect(() => {
      localStoragePlateSettingsStore.set(DEFAULT_PLATE_SETTINGS);
    }).not.toThrow();
  });
});
