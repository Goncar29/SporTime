// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { APP_VERSION, readBrowserDevice } from "./browserDevice";

const browser = (standalone: boolean, iosStandalone?: boolean) => ({
  matchMedia: (query: string) => ({
    matches: standalone && query === "(display-mode: standalone)",
  }),
  navigator: { userAgent: "A browser/1.0", maxTouchPoints: 5, standalone: iosStandalone },
  screen: { width: 390, height: 844 },
  devicePixelRatio: 3,
});

describe("the device as the browser tells it (feedback S4, D3)", () => {
  it("reads the version, the browser and the screen", () => {
    expect(readBrowserDevice(browser(false))).toEqual({
      version: APP_VERSION,
      browser: "A browser/1.0",
      screen: { width: 390, height: 844, scale: 3 },
      installed: false,
    });
  });

  it("is installed when it runs from the home screen, on iOS too", () => {
    expect(readBrowserDevice(browser(true)).installed).toBe(true);
    expect(readBrowserDevice(browser(false, true)).installed).toBe(true);
  });
});

it("the version names the commit it was built from: its date and short id (D2)", () => {
  expect(APP_VERSION).toMatch(/^(\d{4}-\d{2}-\d{2} \([0-9a-f]{7,}\)|unknown)$/);
});
