import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  dismissTip,
  isTipDismissed,
  markNewsSeen,
  newsToShow,
  readHelpState,
} from "../application/helpProgress";
import { NEWS } from "../domain/news";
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
  expect(newsToShow(localStorageHelpStore, NEWS, new Date(2026, 0, 15).getTime())).toEqual([]);
});

it("says when a value cannot be kept, as when storage is full", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  expect(() => {
    localStorageHelpStore.set({ tips: [], news: [] });
  }).toThrow("full");
});

it("shows no What's new where a value is kept but storage is full, so it never comes back at every start (W2)", () => {
  localStorage.setItem("sportime.help", JSON.stringify({ tips: ["supersets"], news: [] }));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  expect(newsToShow(localStorageHelpStore, NEWS, new Date(2026, 0, 15).getTime())).toEqual([]);
  expect(() => dismissTip(localStorageHelpStore, "muscleMap")).not.toThrow();
  expect(() => markNewsSeen(localStorageHelpStore, ["supersets"])).not.toThrow();
});
