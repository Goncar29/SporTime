import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { parseBodyUnits } from "../domain/units";
import { localStorageBodyUnitsStore } from "./localStorageBodyUnitsStore";

const KEY = "sportime.bodyUnits";

describe("localStorageBodyUnitsStore (D3)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("reads nothing before anything is saved, which means metric", () => {
    expect(localStorageBodyUnitsStore.get()).toBeNull();
    expect(parseBodyUnits(localStorageBodyUnitsStore.get())).toBe("metric");
  });

  it("saves the choice under sportime.bodyUnits and reads it back", () => {
    localStorageBodyUnitsStore.set("imperial");
    expect(localStorage.getItem(KEY)).toBe("imperial");
    expect(parseBodyUnits(localStorageBodyUnitsStore.get())).toBe("imperial");
    localStorageBodyUnitsStore.set("metric");
    expect(localStorage.getItem(KEY)).toBe("metric");
    expect(parseBodyUnits(localStorageBodyUnitsStore.get())).toBe("metric");
  });

  it("ignores blocked storage: nothing is read and saving does not throw", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    expect(localStorageBodyUnitsStore.get()).toBeNull();
    expect(() => {
      localStorageBodyUnitsStore.set("imperial");
    }).not.toThrow();
  });
});
