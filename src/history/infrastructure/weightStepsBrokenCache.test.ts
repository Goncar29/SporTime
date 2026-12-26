import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createFirestoreWeightSteps } from "./firestoreWeightSteps";
import { device } from "./testing/deviceFirestore";
import { createLocalStorageWeightStepOutbox } from "./weightStepOutboxStores";

const cache = vi.hoisted(() => ({ failure: null as Error | null }));
vi.mock("firebase/firestore", async () => {
  const { firestoreModule } = await import("./testing/deviceFirestore");
  return {
    ...firestoreModule,
    getDocFromCache: (ref: never) =>
      cache.failure ? Promise.reject(cache.failure) : firestoreModule.getDocFromCache(ref),
  };
});

const KEY = "press banca";
const PATH = `users/u1/weightSteps/${KEY}`;
const settle = async () => {
  for (let round = 0; round < 8; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

beforeEach(() => {
  localStorage.clear();
  device.reset();
  cache.failure = null;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("sends a step saved after a removal whose cache read failed (next-weight D8, muscle-map D12 c)", async () => {
  device.serverSets(PATH, { step: 1, unit: "kg" });
  const { store, refused } = createLocalStorageWeightStepOutbox("u1");
  const steps = createFirestoreWeightSteps({} as never, "u1", {
    store,
    refused,
    whenReady: device.whenStarted,
  });
  await settle();
  device.goOffline();
  cache.failure = new Error("the cache cannot be read");
  void steps.remove(KEY);
  await settle();
  cache.failure = null;
  void steps.save({ key: KEY, step: 5, unit: "kg" });
  await settle();
  device.goOnline();
  await settle();
  expect(device.stored(PATH)).toMatchObject({ step: 5, unit: "kg" });
});
