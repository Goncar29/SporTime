import { defineConfig } from "@playwright/test";

// Runs inside `firebase emulators:exec`, through `pnpm test:emulator`.
export default defineConfig({
  testDir: "e2e-emulator",
  // Every test shares the emulators and clears their data.
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  // A leftover test.only must not pass CI; one retry absorbs the known timing flake (L46).
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://localhost:4175",
    channel: "chrome",
    locale: "en-US",
    trace: "retain-on-failure",
  },
  webServer: {
    command:
      "vp build --mode emulator --outDir dist-emulator && vp preview --outDir dist-emulator --port 4175 --strictPort",
    url: "http://localhost:4175",
    reuseExistingServer: false,
  },
});
