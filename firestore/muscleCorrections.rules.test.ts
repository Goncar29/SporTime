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
import type { MuscleCorrection } from "../src/history/domain/muscles/corrections";
import { MUSCLE_GROUPS } from "../src/history/domain/muscles/muscleGroups";
import { muscleKey } from "../src/history/domain/muscles/normalize";
import {
  createFirestoreMuscleCorrections,
  type CorrectionChange,
} from "../src/history/infrastructure/firestoreMuscleCorrections";
import type { OutboxStore, Pending } from "../src/shared/application/outbox";

/**
 * The muscles a user set for an exercise (muscle-map D8): one document per exercise key at
 * `users/{uid}/exerciseMuscles/{muscleKey}`, only the owner's, holding exactly the two lists of
 * known groups, none repeated or in both, at least one in total, and the server's time.
 */

let env: RulesTestEnvironment;

const KEY = "press banca";
const PATH = `users/alice/exerciseMuscles/${KEY}`;
/** 40 syllables, the longest name the app takes, whose key holds three letters for each. */
const HANGUL_KEY = muscleKey("각".repeat(40));
/** The longest key there is: 40 letters with three marks each, which are kept outside Latin. */
const LONGEST_KEY = muscleKey("ᾂ".repeat(40));

const dbFor = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const correctionRef = (db: Firestore, key = KEY, owner = "alice") =>
  doc(db, "users", owner, "exerciseMuscles", key);
const muscles = (primary: unknown = ["chest"], secondary: unknown = ["triceps"]) => ({
  primary,
  secondary,
  updatedAt: serverTimestamp(),
});

async function seed(path: string, primary = ["abs"]) {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore() as unknown as Firestore, path), {
      primary,
      secondary: [],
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

/** The owner may not write this, neither as a new correction nor over an existing one. */
async function refused(data: Record<string, unknown>, key = KEY) {
  const path = `users/alice/exerciseMuscles/${key}`;
  await assertFails(setDoc(correctionRef(dbFor("alice"), key), data));
  expect(await storedData(path)).toBeUndefined();
  await seed(path);
  await assertFails(setDoc(correctionRef(dbFor("alice"), key), data));
  expect(await storedData(path)).toMatchObject({ primary: ["abs"], secondary: [] });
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

const appCorrections = (db: Firestore) =>
  createFirestoreMuscleCorrections(db, "alice", {
    store: memoryStore<CorrectionChange>(),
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

describe("the muscle corrections (muscle-map D8)", () => {
  it("lets the owner create, read, list, replace and delete a correction", async () => {
    const db = dbFor("alice");
    const ref = correctionRef(db);
    await assertSucceeds(setDoc(ref, muscles()));
    await assertSucceeds(setDoc(ref, muscles(["deltoids"], [])));
    const read = await assertSucceeds(getDoc(ref));
    expect(read.data()).toEqual({
      primary: ["deltoids"],
      secondary: [],
      updatedAt: expect.any(Timestamp) as Timestamp,
    });
    const list = await assertSucceeds(getDocs(collection(db, "users/alice/exerciseMuscles")));
    expect(list.size).toBe(1);
    await assertSucceeds(deleteDoc(ref));
    expect(await storedData(PATH)).toBeUndefined();
  });

  it("accepts each group the app knows in either list, and all sixteen at once", async () => {
    const ref = correctionRef(dbFor("alice"));
    for (const group of MUSCLE_GROUPS) {
      await assertSucceeds(setDoc(ref, muscles([group], [])));
      await assertSucceeds(setDoc(ref, muscles([], [group])));
    }
    await assertSucceeds(setDoc(ref, muscles([...MUSCLE_GROUPS], [])));
    await assertSucceeds(setDoc(ref, muscles([], [...MUSCLE_GROUPS])));
    await assertSucceeds(setDoc(ref, muscles(MUSCLE_GROUPS.slice(0, 8), MUSCLE_GROUPS.slice(8))));
  });

  it("lets nobody else read, list, create, replace, update or delete the owner's corrections", async () => {
    await seed(PATH);
    const strangers = [
      dbFor("bob"),
      env.unauthenticatedContext().firestore() as unknown as Firestore,
    ];
    for (const db of strangers) {
      await assertFails(getDoc(correctionRef(db)));
      await assertFails(getDocs(collection(db, "users/alice/exerciseMuscles")));
      await assertFails(setDoc(correctionRef(db, "remo"), muscles()));
      await assertFails(setDoc(correctionRef(db), muscles()));
      await assertFails(
        updateDoc(correctionRef(db), { primary: ["chest"], updatedAt: serverTimestamp() }),
      );
      await assertFails(deleteDoc(correctionRef(db)));
    }
    expect(await storedData(PATH)).toMatchObject({ primary: ["abs"], secondary: [] });
    expect(await storedData("users/alice/exerciseMuscles/remo")).toBeUndefined();
  });

  describe("refuses any other shape", () => {
    it("an unknown field", async () => {
      await refused({ ...muscles(), name: "Press banca" });
    });

    it.each(["primary", "secondary", "updatedAt"])("no %s", async (field) => {
      const { [field]: _missing, ...rest } = muscles() as Record<string, unknown>;
      await refused(rest);
    });

    it("no muscle at all", async () => {
      await refused(muscles([], []));
    });

    it("a list that is not one", async () => {
      for (const value of ["chest", { chest: true }, 1, null]) {
        await refused(muscles(value, ["triceps"]));
        await refused(muscles(["triceps"], value));
      }
    });

    it("a group the app does not know, or a value that is not a group", async () => {
      for (const value of ["neck", "Chest", "", 1, null, { chest: true }]) {
        await refused(muscles(["triceps", value], []));
        await refused(muscles(["triceps"], [value]));
      }
    });

    it("a group in both lists", async () => {
      await refused(muscles(["chest", "abs"], ["triceps", "chest"]));
    });

    it("a group repeated in one list", async () => {
      await refused(muscles(["chest", "chest"], []));
      await refused(muscles(["chest"], ["triceps", "abs", "triceps"]));
    });

    it("more groups than there are", async () => {
      await refused(muscles([...MUSCLE_GROUPS, "chest"], []));
      await refused(muscles([], [...MUSCLE_GROUPS, "chest"]));
    });

    it("an updatedAt other than the server's time", async () => {
      await refused({ ...muscles(), updatedAt: Timestamp.fromMillis(1_700_000_000_000) });
      await refused({ ...muscles(), updatedAt: Timestamp.fromMillis(Date.now() + 86_400_000) });
      await refused({ ...muscles(), updatedAt: Date.now() });
      await refused({ ...muscles(), updatedAt: "now" });
    });

    it("an id longer than 400 characters, while one of 400 is accepted", async () => {
      await refused(muscles(), "a".repeat(401));
      const longest = correctionRef(dbFor("alice"), "a".repeat(400));
      await assertSucceeds(setDoc(longest, muscles()));
    });
  });

  it("refuses a partial update that leaves a bad correction, or the stored time", async () => {
    await seed(PATH);
    const ref = correctionRef(dbFor("alice"));
    await assertFails(updateDoc(ref, { primary: [], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { secondary: ["abs"], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { primary: ["chest"] }));
    await assertSucceeds(updateDoc(ref, { primary: ["chest"], updatedAt: serverTimestamp() }));
  });

  it("accepts the key of the longest name in Hangul, whose letters are written apart", async () => {
    expect(HANGUL_KEY).toHaveLength(120);
    const corrections = appCorrections(dbFor("alice"));
    await corrections.save({ key: HANGUL_KEY, primary: ["chest"], secondary: [] });
    expect(await storedData(`users/alice/exerciseMuscles/${HANGUL_KEY}`)).toMatchObject({
      primary: ["chest"],
    });
  });

  it("accepts the longest key a name can have, of letters whose marks are kept (D12 g)", async () => {
    expect(LONGEST_KEY).toHaveLength(160);
    const corrections = appCorrections(dbFor("alice"));
    await corrections.save({ key: LONGEST_KEY, primary: ["chest"], secondary: [] });
    expect(await storedData(`users/alice/exerciseMuscles/${LONGEST_KEY}`)).toMatchObject({
      primary: ["chest"],
    });
    await corrections.remove(LONGEST_KEY);
    expect(await storedData(`users/alice/exerciseMuscles/${LONGEST_KEY}`)).toBeUndefined();
  });

  it("saves, replaces and removes through the app's own store, which the rules accept", async () => {
    const corrections = appCorrections(dbFor("alice"));
    let seen: MuscleCorrection[] = [];
    const stop = corrections.subscribe(
      (items) => {
        seen = items;
      },
      () => undefined,
    );
    await corrections.save({ key: "remo", primary: ["upperBack"], secondary: ["biceps"] });
    await corrections.save({ key: KEY, primary: ["chest"], secondary: ["triceps", "deltoids"] });
    await corrections.save({ key: KEY, primary: ["triceps"], secondary: [] });
    await vi.waitFor(() => {
      expect(seen).toEqual([
        { key: KEY, primary: ["triceps"], secondary: [] },
        { key: "remo", primary: ["upperBack"], secondary: ["biceps"] },
      ]);
    });
    expect(await storedData(PATH)).toEqual({
      primary: ["triceps"],
      secondary: [],
      updatedAt: expect.any(Timestamp) as Timestamp,
    });
    await corrections.remove(KEY);
    expect(await storedData(PATH)).toBeUndefined();
    await vi.waitFor(() => {
      expect(seen.map(({ key }) => key)).toEqual(["remo"]);
    });
    stop();
  });

  it("keeps the last of two offline saves of one exercise, and an offline removal", async () => {
    const db = dbFor("alice");
    const corrections = appCorrections(db);
    await corrections.save({ key: "remo", primary: ["biceps"], secondary: [] });
    await disableNetwork(db);
    const changes = [
      corrections.save({ key: KEY, primary: ["abs"], secondary: [] }),
      corrections.save({ key: KEY, primary: ["chest"], secondary: ["triceps"] }),
      corrections.save({ key: "remo", primary: ["upperBack"], secondary: [] }),
      corrections.remove("remo"),
    ];
    await expect(corrections.flushNow()).resolves.toBe(0);
    expect(await storedData(PATH)).toBeUndefined();
    await enableNetwork(db);
    await Promise.all(changes);
    expect(await storedData(PATH)).toMatchObject({ primary: ["chest"], secondary: ["triceps"] });
    expect(await storedData("users/alice/exerciseMuscles/remo")).toBeUndefined();
  });

  it("is erased with the account, and no other account's", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    try {
      await seed(PATH);
      await seed(`users/alice/exerciseMuscles/${HANGUL_KEY}`);
      await seed(`users/bob/exerciseMuscles/${KEY}`, ["glutes"]);
      await createFirestoreAccountData({
        db: dbFor("alice"),
        userId: "alice",
        email: () => null,
        discardPendingWrites: () => undefined,
      }).erase();
      expect(await storedData(PATH)).toBeUndefined();
      expect(await storedData(`users/alice/exerciseMuscles/${HANGUL_KEY}`)).toBeUndefined();
      expect(await storedData(`users/bob/exerciseMuscles/${KEY}`)).toMatchObject({
        primary: ["glutes"],
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
