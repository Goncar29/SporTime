import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  dismissTip,
  isTipDismissed,
  markNewsSeen,
  readHelpState,
} from "../application/helpProgress";
import { HELP_STORAGE_KEY, localStorageHelpStore } from "./localStorageHelpStore";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("keeps what was seen under sportime.help", () => {
  expect(HELP_STORAGE_KEY).toBe("sportime.help");
  dismissTip(localStorageHelpStore, "supersets");
  expect(JSON.parse(localStorage.getItem("sportime.help") ?? "null")).toEqual({
    tips: ["supersets"],
    news: [],
  });
});

it("reads nothing seen on a new device or from a broken value", () => {
  expect(readHelpState(localStorageHelpStore)).toEqual({ tips: [], news: [] });
  localStorage.setItem("sportime.help", "{broken");
  expect(readHelpState(localStorageHelpStore)).toEqual({ tips: [], news: [] });
  expect(isTipDismissed(localStorageHelpStore, "supersets")).toBe(false);
});

it("remembers a dismissed tip, and only that one", () => {
  dismissTip(localStorageHelpStore, "supersets");
  expect(isTipDismissed(localStorageHelpStore, "supersets")).toBe(true);
  expect(isTipDismissed(localStorageHelpStore, "muscleMap")).toBe(false);
});

it("dismissing over a broken value starts it again", () => {
  localStorage.setItem("sportime.help", "[1, 2]");
  dismissTip(localStorageHelpStore, "muscleMap");
  expect(readHelpState(localStorageHelpStore)).toEqual({ tips: ["muscleMap"], news: [] });
});

it("marks news seen without losing the dismissed tips", () => {
  dismissTip(localStorageHelpStore, "supersets");
  markNewsSeen(localStorageHelpStore, ["supersets", "muscleMap"]);
  markNewsSeen(localStorageHelpStore, ["muscleMap"]);
  dismissTip(localStorageHelpStore, "supersets");
  expect(readHelpState(localStorageHelpStore)).toEqual({
    tips: ["supersets"],
    news: ["supersets", "muscleMap"],
  });
});

it("leaves the other keys of the device alone", () => {
  localStorage.setItem("sportime.language", "es");
  markNewsSeen(localStorageHelpStore, ["supersets"]);
  expect(localStorage.getItem("sportime.language")).toBe("es");
});

it("does not break when storage is blocked: it then simply is not remembered", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  expect(readHelpState(localStorageHelpStore)).toEqual({ tips: [], news: [] });
  expect(() => dismissTip(localStorageHelpStore, "supersets")).not.toThrow();
  expect(() => markNewsSeen(localStorageHelpStore, ["supersets"])).not.toThrow();
});
