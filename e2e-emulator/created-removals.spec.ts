import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  finishStopwatch,
  googleButton,
  markPage,
  openTab,
  openedPage,
  queuedWrites,
  reloaded,
  restoreNetwork,
  saveWorkout,
  signInAs,
  startButton,
  stored,
  uniqueName,
} from "./helpers";

/**
 * A saved workout, a routine or a session removed here before Firestore can take it is held on this
 * device (durable-removals S2, S3, D3-D5), in a real browser, where a stalled network holds up
 * Auth's start-up for a while.
 */
test.beforeEach(clearEmulatorData);
test.describe.configure({ timeout: 180_000 });

type Kind = "workouts" | "routines" | "history";
const EMULATOR_CALLS = /127\.0\.0\.1:(8080|9099)/;
const DATABASE = "projects/demo-sportime/databases/(default)/documents";

const isolated = (name: string) => `\u2068${name}\u2069`;
const ids = async (uid: string, kind: Kind | "inbox") =>
  (await stored(uid, kind)).map(({ name }) => name.split("/").pop() ?? "").sort();
/** The keys of what waits on this device, without the account's id. */
const heldHere = (page: Page, uid: string) =>
  page.evaluate(
    (who) =>
      Object.keys(localStorage)
        .filter((name) => name.startsWith("sportime.outbox.") && name.endsWith(who))
        .map((name) => name.slice("sportime.outbox.".length, -who.length - 1)),
    uid,
  );

async function openRoutines(page: Page) {
  await openTab(page, "Profile");
  await page.getByRole("button", { name: /^Routines/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Routines" })).toBeVisible();
}

/** How each kind is created, listed and removed by its user. */
const screens: Record<
  Kind,
  {
    create: (page: Page, name: string) => Promise<void>;
    open: (page: Page) => Promise<void>;
    remove: (page: Page, name: string) => Promise<void>;
  }
> = {
  workouts: {
    create: saveWorkout,
    open: (page) => openTab(page, "Saved"),
    remove: (page, name) => page.getByRole("button", { name: `Delete ${name}` }).click(),
  },
  routines: {
    async create(page, name) {
      await openRoutines(page);
      await page.getByRole("button", { name: "New routine" }).click();
      await page.getByRole("textbox", { name: "Routine name" }).fill(name);
      await page.getByRole("button", { name: "Save routine" }).click();
    },
    open: openRoutines,
    remove: (page, name) => page.getByRole("button", { name: `Delete ${isolated(name)}` }).click(),
  },
  history: {
    create: finishStopwatch,
    open: (page) => openTab(page, "History"),
    remove: (page) => page.getByRole("button", { name: /^Delete session of/ }).click(),
  },
};
const rows = (page: Page) => page.getByRole("listitem");
const confirmDelete = (page: Page) =>
  page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();

/**
 * An item saved on a page whose start-up stalls, which another tab sent, and then removed on that
 * page: Firestore has told it nothing yet. Leaves another item, sent by that tab.
 */
async function removedWhileStalled(page: Page, context: BrowserContext, kind: Kind) {
  const uid = await signInAs(await openedPage(page), uniqueName(kind));
  await expect.poll(() => queuedWrites(page)).toBe(0);
  const other = await context.newPage();
  await other.goto("/");
  await expect(startButton(other)).toBeVisible();

  await page.route(EMULATOR_CALLS, () => undefined);
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  const { create, open, remove } = screens[kind];
  await create(page, "Gone");
  await open(page);
  await expect(rows(page)).toHaveCount(1);
  // Any change there sends what this browser holds.
  await create(other, "Kept");
  await eventually(() => ids(uid, kind)).toHaveLength(2);
  await expect.poll(() => heldHere(page, uid)).toEqual([]);
  await expect.poll(() => queuedWrites(other)).toBe(0);
  await other.close();

  await remove(page, "Gone");
  await confirmDelete(page);
  await expect(rows(page)).toHaveCount(0);
  return uid;
}

for (const kind of ["workouts", "routines", "history"] as const) {
  test(`one of ${kind} removed during a stalled start-up stays removed after closing the app (S2)`, async ({
    page,
    context,
  }) => {
    const uid = await removedWhileStalled(page, context, kind);
    await page.close();
    expect(await ids(uid, kind)).toHaveLength(2);

    const later = await context.newPage();
    await later.goto("/");
    await screens[kind].open(later);
    await eventually(() => ids(uid, kind)).toHaveLength(1);
    await expect(rows(later)).toHaveCount(1);
    if (kind !== "history") await expect(rows(later)).toHaveText([/Kept/]);
    await expect.poll(() => heldHere(later, uid)).toEqual([]);
    await later.waitForTimeout(3_000);
    expect(await ids(uid, kind)).toHaveLength(1);
    await expect(later.getByRole("alert")).toHaveCount(0);
  });
}

test("signing out with one held here warns, and signing out anyway leaves nothing here (S3, D2)", async ({
  page,
  context,
}) => {
  const uid = await removedWhileStalled(page, context, "workouts");
  expect(await heldHere(page, uid)).toEqual([expect.stringMatching(/^workoutRemovals#/)]);
  await page.evaluate((who) => {
    for (const kind of ["routine", "history"]) {
      const draft = { id: "x", removed: true, since: "" };
      const key = `sportime.outbox.${kind}Removals#x.${who}`;
      localStorage.setItem(key, JSON.stringify({ id: "x", draft }));
    }
  }, uid);
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  const warning = page.getByRole("alertdialog");
  await expect(warning).toHaveAccessibleDescription(/unsent/, { timeout: 60_000 });
  // Offline before the stall ends, so the network never works while the removals are still held.
  await context.setOffline(true);
  await page.unroute(EMULATOR_CALLS);
  await markPage(page);
  await warning.getByRole("button", { name: "Sign out anyway" }).click();
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();
  expect(await heldHere(page, uid)).toEqual([]);
  await context.setOffline(false);
  await page.waitForTimeout(3_000);
  expect(await ids(uid, "workouts")).toHaveLength(2);
});

/** A value in Firestore's REST encoding, with the lists and times these documents need. */
const encoded = (value: unknown): object => {
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "number") return { integerValue: String(value) };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encoded) } };
  return { mapValue: { fields: fieldsOf(value as object) } };
};
const fieldsOf = (value: object) =>
  Object.fromEntries(Object.entries(value).map(([key, each]) => [key, encoded(each)]));
/** Writes a document as another device would, bypassing the rules and the page. */
async function put(path: string, data: object) {
  const response = await fetch(`http://127.0.0.1:8080/v1/${DATABASE}/${path}`, {
    method: "PATCH",
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ fields: fieldsOf(data) }),
  });
  if (!response.ok) throw new Error(`Firestore emulator answered ${response.status}`);
}

const NOW = Date.now();
const documents = {
  workouts: (name: string) => ({
    name,
    config: {
      mode: "tabata",
      prepareSeconds: 10,
      workSeconds: 20,
      restSeconds: 10,
      rounds: 8,
      sets: 1,
      setRestSeconds: 0,
    },
    createdAt: NOW - 1_000,
  }),
  routines: (name: string) => ({
    name,
    stages: [{ exercises: "Squat\t5\t\t\t\t" }],
    createdAt: NOW,
  }),
  history: (routine: string) => ({
    routine,
    exercises: "Squat\t5x50kg",
    finishedAt: NOW - 60_000,
    activeMs: 60_000,
  }),
};
const removalKeys = {
  workouts: "workoutRemovals",
  routines: "routineRemovals",
  history: "historyRemovals",
};

/** Goes offline once the app can be loaded again without a connection. */
async function goOffline(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.context().setOffline(true);
}
/** What an earlier visit that never reached Firestore leaves: an item removed, as it was then. */
const holdRemoval = (page: Page, uid: string, kind: Kind, id: string, was: object) =>
  page.evaluate(
    ({ who, key, item, version }) => {
      const since = localStorage.getItem("sportime.signedOut") ?? "";
      const draft = { id: item, removed: true, was: [version], at: Date.now(), since };
      localStorage.setItem(
        `sportime.outbox.${key}#${item}.${who}`,
        JSON.stringify({ id: item, draft }),
      );
    },
    { who: uid, key: removalKeys[kind], item: id, version: was },
  );

test("those removed on an earlier visit go once back online by themselves, but not one changed since (S3, D3)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("held"));
  const kinds = ["workouts", "routines", "history"] as const;
  for (const kind of kinds) {
    await put(`users/${uid}/${kind}/same`, documents[kind]("Same"));
    // It was called Before when it was removed: another device changed it since.
    await put(`users/${uid}/${kind}/changed`, documents[kind]("Changed"));
    await screens[kind].open(page);
    await expect(rows(page)).toHaveCount(2);
  }

  await goOffline(page);
  for (const kind of kinds) {
    await holdRemoval(page, uid, kind, "same", documents[kind]("Same"));
    await holdRemoval(page, uid, kind, "changed", documents[kind]("Before"));
  }
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  for (const kind of kinds) {
    await screens[kind].open(page);
    await expect(
      page.getByText(/^(Save your settings here|No routines yet|No finished workouts yet)/),
    ).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
  }
  // Proves it was offline: without that this test could not fail.
  await page.waitForTimeout(2_000);
  for (const kind of kinds) expect(await ids(uid, kind)).toEqual(["changed", "same"]);
  expect(await heldHere(page, uid)).toHaveLength(6);

  await context.setOffline(false);
  for (const kind of kinds) {
    await eventually(() => ids(uid, kind)).toEqual(["changed"]);
    await screens[kind].open(page);
    await expect(rows(page)).toHaveText([/Changed/]);
  }
  await expect.poll(() => heldHere(page, uid)).toEqual([]);
});

test("a received routine removed on an earlier visit goes with its copy, never received again (D5)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("received"));
  const sender = { uid: "bob", name: "Bob", email: "bob@example.com" };
  const { name, stages, createdAt } = documents.routines("Legs");
  await put(`users/${uid}/routines/x`, { name, stages, createdAt, receivedFrom: sender });
  await openRoutines(page);
  await expect(rows(page)).toHaveCount(1);
  await goOffline(page);
  await holdRemoval(page, uid, "routines", "x", { name, stages, createdAt, receivedFrom: sender });
  // Its copy, whose removal had failed when it was received.
  await put(`users/${uid}/inbox/x`, {
    fromUid: sender.uid,
    fromName: sender.name,
    fromEmail: sender.email,
    sentAt: new Date(createdAt),
    name,
    stages,
  });
  await page.reload();
  await openRoutines(page);
  await expect(page.getByText(/^No routines yet/)).toBeVisible();
  let seen = false;
  const watched = rows(page)
    .first()
    .waitFor({ timeout: 20_000 })
    .then(
      () => (seen = true),
      () => undefined,
    );
  await context.setOffline(false);
  await eventually(() => ids(uid, "inbox")).toEqual([]);
  await eventually(() => ids(uid, "routines")).toEqual([]);
  await watched;
  expect(seen).toBe(false);
  expect(await ids(uid, "routines")).toEqual([]);
  await expect.poll(() => heldHere(page, uid)).toEqual([]);
});

test("a removal held here is sent by another tab whose start-up ended (S3)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("tabs"));
  await put(`users/${uid}/workouts/x`, documents.workouts("Legs"));
  await openTab(page, "Saved");
  await expect(rows(page)).toHaveCount(1);
  // Only its storage matters, so it loads no app.
  const other = await context.newPage();
  await other.goto("/robots.txt");
  await holdRemoval(other, uid, "workouts", "x", documents.workouts("Legs"));
  await expect(rows(page)).toHaveCount(0);
  await eventually(() => ids(uid, "workouts")).toEqual([]);
  await expect.poll(() => heldHere(page, uid)).toEqual([]);
  await restoreNetwork(context);
});
