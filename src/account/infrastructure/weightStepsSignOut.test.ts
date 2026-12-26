import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFirestoreWeightSteps } from "../../history/infrastructure/firestoreWeightSteps";
import { device } from "../../history/infrastructure/testing/deviceFirestore";
import { createLocalStorageWeightStepOutbox } from "../../history/infrastructure/weightStepOutboxStores";
import { signOut } from "../application/signOut";
import { createLocalAccountData } from "./localAccountData";

/**
 * Signing out with weight steps still held on this device (next-weight D9): the real adapter and
 * outbox, over a Firestore in memory.
 */
vi.mock(
  "firebase/firestore",
  async () =>
    (await import("../../history/infrastructure/testing/deviceFirestore")).firestoreModule,
);

const at = (exercise: string) => `users/u1/weightSteps/${exercise}`;

/** The page after a visit that left a step and a removal held, and one refused. */
function openPage({ ready }: { ready: boolean }) {
  device.serverSets(at("remo"), { step: 1, unit: "kg" });
  const outbox = createLocalStorageWeightStepOutbox("u1");
  outbox.store.put?.({ id: "press banca", draft: { key: "press banca", step: 5, unit: "kg" } });
  outbox.store.put?.({ id: "remo", draft: { key: "remo", removed: true } });
  outbox.refused.save(["curl"]);
  const steps = createFirestoreWeightSteps({} as never, "u1", {
    store: outbox.store,
    refused: outbox.refused,
    whenReady: () => Promise.resolve(ready),
  });
  const auth = { signOut: vi.fn(() => Promise.resolve()) };
  const local = createLocalAccountData({
    outboxes: [steps],
    discardPendingWrites: outbox.discard,
    serverHasWrites: () => new Promise((resolve) => setTimeout(resolve, 5)),
    clearCache: () => Promise.resolve(),
    forget: () => undefined,
  });
  return { auth, leave: (options?: { force: boolean }) => signOut({ auth, local }, options) };
}

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("signing out with weight steps held on this device", () => {
  it("sends them first, then leaves none here", async () => {
    const { leave, auth } = openPage({ ready: true });
    await leave();
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(device.stored(at("press banca"))).toMatchObject({ step: 5, unit: "kg" });
    expect(device.stored(at("remo"))).toBeUndefined();
    expect(localStorage).toHaveLength(0);
  });

  it("stops while one could not be sent, keeping them; leaving anyway drops them", async () => {
    const { leave, auth } = openPage({ ready: false });
    await expect(leave()).resolves.toBe("unsent");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(localStorage).toHaveLength(3);
    await leave({ force: true });
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(device.taken()).toEqual([]);
    expect(localStorage).toHaveLength(0);
  });
});
