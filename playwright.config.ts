import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // A leftover test.only must not pass CI.
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: "http://localhost:4173",
    // Uses the installed Chrome, so no browser download is needed.
    channel: "chrome",
  },
  webServer: {
    command:
      "vp build --mode e2e --outDir dist-e2e && vp preview --outDir dist-e2e --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: true,
  },
});
