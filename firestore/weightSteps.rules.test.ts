import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  collection,
  deleteDoc,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFirestoreAccountData } from "../src/account/infrastructure/firestoreAccountData";
import { muscleKey } from "../src/history/domain/muscles/normalize";
import { isStepAmount, type WeightStep } from "../src/history/domain/weightStep";
import {
  createFirestoreWeightSteps,
  type WeightStepChange,
} from "../src/history/infrastructure/firestoreWeightSteps";
import type { OutboxStore, Pending } from "../src/shared/application/outbox";

/**
 * The weight step a user chose for an exercise (next-weight D4, D7): one document per exercise key
 * at `users/{uid}/weightSteps/{muscleKey}`, only the owner's, holding exactly an amount above 0
 * and up to 100 with at most one decimal, kg or lb, and the server's time.
 */

let env: RulesTestEnvironment;

const KEY = "press banca";
const COLLECTION = "users/alice/weightSteps";
const PATH = `${COLLECTION}/${KEY}`;
/** The longest key there is: 40 letters with three marks each, which are kept outside Latin. */
const LONGEST_KEY = muscleKey("ᾂ".repeat(40));

const dbFor = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const stepRef = (db: Firestore, key = KEY) => doc(db, COLLECTION, key);
const stepOf = (step: unknown = 2.5, unit: unknown = "kg") => ({
  step,
  unit,
  updatedAt: serverTimestamp(),
});

async function seed(path: string, step = 7) {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore() as unknown as Firestore, path), {
      step,
      unit: "kg",
      updatedAt: Timestamp.now(),
    });
  });
}

async function storedData(path: string): Promise<Record<string, unknown> | undefined> {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (context) => {
    data = (await getDoc(doc(context.firestore() as unknown as Firestore, path))).data();
  });
  return data;
}

/** The owner may not write this, neither as a new step nor over an existing one. */
async function refused(data: Record<string, unknown>, key = KEY) {
  const path = `${COLLECTION}/${key}`;
  await assertFails(setDoc(stepRef(dbFor("alice"), key), data));
  expect(await storedData(path)).toBeUndefined();
  await seed(path);
  await assertFails(setDoc(stepRef(dbFor("alice"), key), data));
  expect(await storedData(path)).toMatchObject({ step: 7, unit: "kg" });
  await env.clearFirestore();
}

function memoryStore<Draft>(): OutboxStore<Draft> {
  let items: Pending<Draft>[] = [];
  return {
    load: () => items,
    save(next) {
      items = next;
    },
  };
}

const appSteps = (db: Firestore) =>
  createFirestoreWeightSteps(db, "alice", {
    store: memoryStore<WeightStepChange>(),
    whenReady: () => Promise.resolve(true),
  });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-sportime",
    firestore: { rules: readFileSync("firestore/firestore.rules", "utf8") },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
});

afterAll(async () => {
  await env.cleanup();
});

describe("the weight steps (next-weight D7)", () => {
  it("lets the owner create, read, list, replace and delete a step", async () => {
    const db = dbFor("alice");
    const ref = stepRef(db);
    await assertSucceeds(setDoc(ref, stepOf()));
    await assertSucceeds(setDoc(ref, stepOf(5, "lb")));
    const read = await assertSucceeds(getDoc(ref));
    expect(read.data()).toEqual({
      step: 5,
      unit: "lb",
      updatedAt: expect.any(Timestamp) as Timestamp,
    });
    const list = await assertSucceeds(getDocs(collection(db, COLLECTION)));
    expect(list.size).toBe(1);
    await assertSucceeds(deleteDoc(ref));
    expect(await storedData(PATH)).toBeUndefined();
  });

  it("accepts every amount the app does, from 0.1 to 100 with one decimal", async () => {
    const db = dbFor("alice");
    const amounts = Array.from({ length: 1_000 }, (_, index) => (index + 1) / 10);
    expect(amounts.every(isStepAmount)).toBe(true);
    const results = await Promise.allSettled(
      amounts.map((step) =>
        setDoc(stepRef(db, `e${step * 10}`), stepOf(step, step % 2 ? "kg" : "lb")),
      ),
    );
    expect(amounts.filter((_, index) => results[index]?.status !== "fulfilled")).toEqual([]);
  }, 60_000);

  it("lets nobody else read, list, create, replace, update or delete the owner's steps", async () => {
    await seed(PATH);
    const strangers = [
      dbFor("bob"),
      env.unauthenticatedContext().firestore() as unknown as Firestore,
    ];
    for (const db of strangers) {
      await assertFails(getDoc(stepRef(db)));
      await assertFails(getDocs(collection(db, COLLECTION)));
      await assertFails(setDoc(stepRef(db, "remo"), stepOf()));
      await assertFails(setDoc(stepRef(db), stepOf()));
      await assertFails(updateDoc(stepRef(db), { step: 1, updatedAt: serverTimestamp() }));
      await assertFails(deleteDoc(stepRef(db)));
    }
    expect(await storedData(PATH)).toMatchObject({ step: 7, unit: "kg" });
    expect(await storedData(`${COLLECTION}/remo`)).toBeUndefined();
  });

  describe("refuses any other shape", () => {
    it("an unknown field", async () => {
      await refused({ ...stepOf(), name: "Press banca" });
    });

    it.each(["step", "unit", "updatedAt"])("no %s", async (field) => {
      const { [field]: _missing, ...rest } = stepOf() as Record<string, unknown>;
      await refused(rest);
    });

    it.each([
      ["zero", 0],
      ["a negative", -2.5],
      ["just above 100", 100.1],
      ["a whole number above 100", 101],
      ["two decimals", 1.25],
      ["two decimals below the smallest", 0.05],
      ["the noise of a sum", 0.1 + 0.2],
      ["NaN", Number.NaN],
      ["infinity", Number.POSITIVE_INFINITY],
      ["text", "2.5"],
      ["null", null],
      ["a list", [2.5]],
      ["a boolean", true],
    ])("an amount that is %s, which the app refuses too", async (_what, step) => {
      expect(isStepAmount(step)).toBe(false);
      await refused(stepOf(step));
    });

    it.each([
      ["unknown", "st"],
      ["in capitals", "KG"],
      ["empty", ""],
      ["null", null],
      ["a number", 1],
      ["a list", ["kg"]],
    ])("a unit that is %s", async (_what, unit) => {
      await refused(stepOf(2.5, unit));
    });

    it("an updatedAt other than the server's time", async () => {
      await refused({ ...stepOf(), updatedAt: Timestamp.fromMillis(1_700_000_000_000) });
      await refused({ ...stepOf(), updatedAt: Timestamp.fromMillis(Date.now() + 86_400_000) });
      await refused({ ...stepOf(), updatedAt: Date.now() });
      await refused({ ...stepOf(), updatedAt: "now" });
    });

    it("an id longer than 400 characters, while one of 400 is accepted", async () => {
      await refused(stepOf(), "a".repeat(401));
      await assertSucceeds(setDoc(stepRef(dbFor("alice"), "a".repeat(400)), stepOf()));
    });
  });

  it("refuses a partial update that leaves a bad step, or the stored time", async () => {
    await seed(PATH);
    const ref = stepRef(dbFor("alice"));
    await assertFails(updateDoc(ref, { step: 0, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { unit: "st", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { step: 1 }));
    await assertSucceeds(updateDoc(ref, { step: 1, updatedAt: serverTimestamp() }));
  });

  it("saves, replaces and removes through the app's own store, the longest key too", async () => {
    expect(LONGEST_KEY).toHaveLength(160);
    const steps = appSteps(dbFor("alice"));
    let seen: WeightStep[] = [];
    const stop = steps.subscribe(
      (items) => {
        seen = items;
      },
      () => undefined,
    );
    await steps.save({ key: LONGEST_KEY, step: 0.5, unit: "lb" });
    await steps.save({ key: KEY, step: 1, unit: "kg" });
    await steps.save({ key: KEY, step: 100, unit: "kg" });
    await vi.waitFor(() => {
      expect(seen).toEqual([
        { key: KEY, step: 100, unit: "kg" },
        { key: LONGEST_KEY, step: 0.5, unit: "lb" },
      ]);
    });
    expect(await storedData(PATH)).toEqual({
      step: 100,
      unit: "kg",
      updatedAt: expect.any(Timestamp) as Timestamp,
    });
    await steps.remove(KEY);
    expect(await storedData(PATH)).toBeUndefined();
    await steps.remove(LONGEST_KEY);
    await vi.waitFor(() => {
      expect(seen).toEqual([]);
    });
    stop();
  });

  it("keeps the last of two offline saves of one exercise, and an offline removal", async () => {
    const db = dbFor("alice");
    const steps = appSteps(db);
    await steps.save({ key: "remo", step: 1, unit: "kg" });
    await disableNetwork(db);
    const changes = [
      steps.save({ key: KEY, step: 1, unit: "kg" }),
      steps.save({ key: KEY, step: 5, unit: "lb" }),
      steps.remove("remo"),
    ];
    await expect(steps.flushNow()).resolves.toBe(0);
    expect(await storedData(PATH)).toBeUndefined();
    await enableNetwork(db);
    await Promise.all(changes);
    expect(await storedData(PATH)).toMatchObject({ step: 5, unit: "lb" });
    expect(await storedData(`${COLLECTION}/remo`)).toBeUndefined();
  });

  it("is erased with the account, and no other account's", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    try {
      await seed(PATH);
      await seed(`${COLLECTION}/remo`);
      await seed(`users/bob/weightSteps/${KEY}`, 3);
      await createFirestoreAccountData({
        db: dbFor("alice"),
        userId: "alice",
        email: () => null,
        discardPendingWrites: () => undefined,
      }).erase();
      expect(await storedData(PATH)).toBeUndefined();
      expect(await storedData(`${COLLECTION}/remo`)).toBeUndefined();
      expect(await storedData(`users/bob/weightSteps/${KEY}`)).toMatchObject({ step: 3 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
