import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    environment: "node",
    // The backups' tests are here too, as they need the emulator.
    include: ["firestore/**/*.test.ts", "scripts/backup/**/*.test.ts"],
    // Every test talks to one emulator and clears its data, so files must not overlap.
    fileParallelism: false,
    // Only there to end a test that hangs: some make over a hundred requests in a row, 5 s in all.
    testTimeout: 20_000,
  },
});
