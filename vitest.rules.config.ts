import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    environment: "node",
    include: ["firestore/**/*.test.ts"],
    // Every test talks to one emulator and clears its data, so files must not overlap.
    fileParallelism: false,
    // Only there to end a test that hangs: some make over a hundred requests in a row, 5 s in all.
    testTimeout: 20_000,
  },
});
