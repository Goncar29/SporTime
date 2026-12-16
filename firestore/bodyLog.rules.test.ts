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
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFirestoreAccountData } from "../src/account/infrastructure/firestoreAccountData";
import { createFirestoreBodyLog } from "../src/body/infrastructure/firestoreBodyLog";
import type { BodyEntry } from "../src/body/domain/bodyEntry";
import type { OutboxStore, Pending } from "../src/shared/application/outbox";

/**
 * Body weight and measurements (T2, D2, D4): one document per local day at
 * `users/{uid}/bodyLog/{YYYY-MM-DD}`, only the owner's, with only the known fields, whole values
 * within the D1 ranges, the date equal to the id, and the server's time as `updatedAt`.
 */

let env: RulesTestEnvironment;

const DAY = "2025-03-01";
const dbFor = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const dayRef = (db: Firestore, day = DAY, owner = "alice") =>
  doc(db, "users", owner, "bodyLog", day);
const entry = (values: Record<string, unknown> = { weightG: 80_500 }, day = DAY) => ({
  date: day,
  ...values,
  updatedAt: serverTimestamp(),
});

async function seed(path: string, data: object) {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore() as unknown as Firestore, path), data);
  });
}

async function storedData(path: string): Promise<Record<string, unknown> | undefined> {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (context) => {
    data = (await getDoc(doc(context.firestore() as unknown as Firestore, path))).data();
  });
  return data;
}

/** The owner may not write this, neither as a new day nor over an existing one. */
async function refused(data: Record<string, unknown>, day = DAY) {
  await assertFails(setDoc(dayRef(dbFor("alice"), day), data));
  await seed(`users/alice/bodyLog/${day}`, {
    date: day,
    weightG: 80_000,
    updatedAt: Timestamp.now(),
  });
  await assertFails(setDoc(dayRef(dbFor("alice"), day), data));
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

describe("the body log (T2, D4)", () => {
  it("lets the owner create, read, list, replace and delete a day", async () => {
    const db = dbFor("alice");
    const ref = dayRef(db);
    await assertSucceeds(setDoc(ref, entry({ weightG: 80_500, waistMm: 850 })));
    // Saving the day again replaces it whole: a value cleared since is gone (S3).
    await assertSucceeds(setDoc(ref, entry({ chestMm: 1_000 })));
    const read = await assertSucceeds(getDoc(ref));
    expect(Object.keys(read.data() ?? {}).sort()).toEqual(["chestMm", "date", "updatedAt"]);
    expect(read.data()?.updatedAt).toBeInstanceOf(Timestamp);
    const list = await assertSucceeds(getDocs(collection(db, "users/alice/bodyLog")));
    expect(list.size).toBe(1);
    await assertSucceeds(deleteDoc(ref));
    expect(await storedData(`users/alice/bodyLog/${DAY}`)).toBeUndefined();
  });

  it("accepts every measure at once, and each at both ends of its range", async () => {
    const db = dbFor("alice");
    await assertSucceeds(
      setDoc(
        dayRef(db),
        entry({
          weightG: 80_500,
          waistMm: 850,
          chestMm: 1_000,
          hipsMm: 950,
          armMm: 350,
          thighMm: 600,
        }),
      ),
    );
    for (const [field, min, max] of RANGES) {
      await assertSucceeds(setDoc(dayRef(db), entry({ [field]: min })));
      await assertSucceeds(setDoc(dayRef(db), entry({ [field]: max })));
    }
  });

  it("accepts the first and last day of the year and every month's 01 to 31 shape (T2b)", async () => {
    const db = dbFor("alice");
    for (const day of ["2026-01-01", "2026-12-31", "2026-10-29", "2026-09-19"]) {
      await assertSucceeds(setDoc(dayRef(db, day), entry({ weightG: 80_500 }, day)));
    }
  });

  it("lets nobody else read, list, create, replace, update or delete the owner's days", async () => {
    await seed(`users/alice/bodyLog/${DAY}`, {
      date: DAY,
      weightG: 80_000,
      updatedAt: Timestamp.now(),
    });
    const bob = dbFor("bob");
    await assertFails(getDoc(dayRef(bob)));
    await assertFails(getDocs(collection(bob, "users/alice/bodyLog")));
    await assertFails(setDoc(dayRef(bob, "2025-03-02"), entry()));
    await assertFails(setDoc(dayRef(bob), entry()));
    await assertFails(updateDoc(dayRef(bob), { weightG: 81_000, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(dayRef(bob)));
    const nobody = env.unauthenticatedContext().firestore() as unknown as Firestore;
    await assertFails(getDoc(dayRef(nobody)));
    await assertFails(setDoc(dayRef(nobody, "2025-03-02"), entry()));
    await assertFails(deleteDoc(dayRef(nobody)));
    expect(await storedData(`users/alice/bodyLog/${DAY}`)).toMatchObject({ weightG: 80_000 });
  });

  describe("refuses any other shape", () => {
    it("an unknown field", async () => {
      await refused(entry({ weightG: 80_500, note: "after lunch" }));
    });

    it("no date", async () => {
      const { date: _date, ...rest } = entry();
      await refused(rest);
    });

    it("no updatedAt", async () => {
      const { updatedAt: _updatedAt, ...rest } = entry();
      await refused(rest);
    });

    it("no measure at all", async () => {
      await refused(entry({}));
    });

    it("a value that is not whole", async () => {
      await refused(entry({ weightG: 80_500.5 }));
      await refused(entry({ waistMm: 850.5 }));
    });

    it("a value as text", async () => {
      await refused(entry({ weightG: "80500" }));
      await refused(entry({ armMm: "350" }));
    });

    it("each measure below or above its range (D1)", async () => {
      for (const [field, min, max] of RANGES) {
        await refused(entry({ [field]: min - 1 }));
        await refused(entry({ [field]: max + 1 }));
      }
    });

    it("a date other than the document's id", async () => {
      await refused(entry({ weightG: 80_500 }, "2025-03-02"));
    });

    it("a date not shaped YYYY-MM-DD", async () => {
      for (const day of ["2025-3-1", "01-03-2025", "2025-03-01T00", "x2025-03-01"]) {
        await refused(entry({ weightG: 80_500 }, day), day);
      }
    });

    it("a date whose month or day cannot exist (T2b)", async () => {
      for (const day of ["2025-00-15", "2025-13-15", "2025-03-00", "2025-03-32"]) {
        await refused(entry({ weightG: 80_500 }, day), day);
      }
    });

    it("a date that is not text", async () => {
      await refused({ ...entry(), date: 20_250_301 });
    });

    it("an updatedAt other than the server's time", async () => {
      await refused({ ...entry(), updatedAt: Timestamp.fromMillis(1_700_000_000_000) });
      await refused({ ...entry(), updatedAt: Timestamp.fromMillis(Date.now() + 86_400_000) });
      await refused({ ...entry(), updatedAt: Date.now() });
      await refused({ ...entry(), updatedAt: "now" });
    });
  });

  it("saves through the app's BodyLog, which the rules accept, and lists it back", async () => {
    const log = createFirestoreBodyLog(dbFor("alice"), "alice", {
      store: memoryStore<BodyEntry>(),
      whenReady: () => Promise.resolve(true),
    });
    await log.save({ date: DAY, weightG: 80_500, waistMm: 850 });
    await log.save({ date: DAY, weightG: 80_000 });
    await log.save({ date: "2025-03-02", thighMm: 600 });
    await expect(log.listAll()).resolves.toEqual([
      { date: "2025-03-02", thighMm: 600 },
      { date: DAY, weightG: 80_000 },
    ]);
    await log.remove("2025-03-02");
    await expect(log.listAll()).resolves.toEqual([{ date: DAY, weightG: 80_000 }]);
  });

  it("is erased with the account, and no other account's", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    try {
      await seed(`users/alice/bodyLog/${DAY}`, {
        date: DAY,
        weightG: 80_000,
        updatedAt: Timestamp.now(),
      });
      await seed(`users/bob/bodyLog/${DAY}`, {
        date: DAY,
        weightG: 70_000,
        updatedAt: Timestamp.now(),
      });
      await createFirestoreAccountData({
        db: dbFor("alice"),
        userId: "alice",
        email: () => null,
        discardPendingWrites: () => undefined,
      }).erase();
      expect(await storedData(`users/alice/bodyLog/${DAY}`)).toBeUndefined();
      expect(await storedData(`users/bob/bodyLog/${DAY}`)).toMatchObject({ weightG: 70_000 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/** Each stored field with its D1 range, in grams or millimetres. */
const RANGES: [string, number, number][] = [
  ["weightG", 20_000, 400_000],
  ["waistMm", 100, 3_000],
  ["chestMm", 100, 3_000],
  ["hipsMm", 100, 3_000],
  ["armMm", 100, 3_000],
  ["thighMm", 100, 3_000],
];
