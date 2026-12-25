import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  googleButton,
  markPage,
  openTab,
  openedPage,
  queuedWrites,
  reloaded,
  signInAs,
  startButton,
  stored,
  uniqueName,
} from "./helpers";

/**
 * A saved workout, a routine or a session edited here before Firestore can take the edit is held on
 * this device, and an edit that cannot be made is told (durable-edits S2-S4, D3-D5), in a real
 * browser, where a stalled network holds up Auth's start-up for a while.
 */
test.beforeEach(clearEmulatorData);
test.describe.configure({ timeout: 180_000 });

type Kind = "workouts" | "routines" | "history";
const EMULATOR_CALLS = /127\.0\.0\.1:(8080|9099)/;
const DATABASE = "projects/demo-sportime/databases/(default)/documents";
const NOW = Date.now();

/** A value in Firestore's REST encoding, with the lists these documents need. */
const encoded = (value: unknown): object => {
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "number") return { integerValue: String(value) };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encoded) } };
  return { mapValue: { fields: fieldsOf(value as object) } };
};
const fieldsOf = (value: object) =>
  Object.fromEntries(Object.entries(value).map(([key, each]) => [key, encoded(each)]));
const request = async (path: string, init: RequestInit) => {
  const response = await fetch(`http://127.0.0.1:8080/v1/${DATABASE}/${path}`, {
    ...init,
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`Firestore emulator answered ${response.status}`);
};
/** Writes or deletes a document as another device would, bypassing the rules and the page. */
const put = (path: string, data: object) =>
  request(path, { method: "PATCH", body: JSON.stringify({ fields: fieldsOf(data) }) });
const erase = (path: string) => request(path, { method: "DELETE" });

const config = {
  mode: "tabata",
  prepareSeconds: 10,
  workSeconds: 20,
  restSeconds: 10,
  rounds: 8,
  sets: 1,
  setRestSeconds: 0,
};
const rows = (page: Page) => page.getByRole("listitem");

/** How each kind is stored, held on the device, opened and edited: Legs becomes Arms, 50 kg 60. */
const kinds: Record<
  Kind,
  {
    outbox: string;
    edits: string;
    stored: (name: string, weight?: number) => object;
    draft: object;
    open: (page: Page) => Promise<void>;
    edit: (page: Page) => Promise<void>;
    /** What of the item shows whether it is edited. */
    tells: (page: Page, edited: boolean) => Promise<void>;
    /** The same in the document the server has. */
    field: string;
    before: string;
    after: string;
  }
> = {
  workouts: {
    outbox: "workouts",
    edits: "workoutEdits",
    stored: (name) => ({ name, config, createdAt: NOW - 1_000 }),
    draft: { name: "Legs", config, createdAt: NOW - 1_000 },
    open: (page) => openTab(page, "Saved"),
    async edit(page) {
      await page.getByRole("button", { name: "Edit Legs" }).click();
      await page.getByRole("textbox", { name: "Workout name" }).fill("Arms");
      await page.getByRole("button", { name: "Save changes" }).click();
      await openTab(page, "Saved");
    },
    tells: (page, edited) => expect(rows(page)).toHaveText([edited ? /Arms/ : /Legs/]),
    field: "name",
    before: "Legs",
    after: "Arms",
  },
  routines: {
    outbox: "routines",
    edits: "routineEdits",
    stored: (name) => ({
      name,
      stages: [{ exercises: "Squat\t5\t\t\t\t" }],
      createdAt: NOW - 1_000,
    }),
    draft: {
      name: "Legs",
      stages: [{ exercises: [{ name: "Squat", repsMin: 5 }] }],
      createdAt: NOW - 1_000,
    },
    async open(page) {
      await openTab(page, "Profile");
      await page.getByRole("button", { name: /^Routines/ }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Routines" })).toBeVisible();
    },
    async edit(page) {
      await page.getByRole("button", { name: /^Edit .*Legs/ }).click();
      await page.getByRole("textbox", { name: "Routine name" }).fill("Arms");
      await page.getByRole("button", { name: "Save changes" }).click();
    },
    tells: (page, edited) => expect(rows(page)).toHaveText([edited ? /Arms/ : /Legs/]),
    field: "name",
    before: "Legs",
    after: "Arms",
  },
  history: {
    outbox: "routineSessions",
    edits: "historyEdits",
    stored: (routine, weight = 50) => ({
      routine,
      exercises: `Squat\t5x${String(weight)}kg`,
      finishedAt: NOW - 60_000,
      activeMs: 60_000,
    }),
    draft: {
      routine: "Legs",
      exercises: [{ name: "Squat", sets: [{ reps: 5, weight: 50, weightUnit: "kg" }] }],
      finishedAt: NOW - 60_000,
      activeMs: 60_000,
    },
    open: (page) => openTab(page, "History"),
    async edit(page) {
      await page.getByRole("button", { name: /^Open .*Legs/ }).click();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await page.getByRole("textbox", { name: "Weight" }).fill("60");
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Save changes" }).click();
      await page.getByRole("button", { name: "Back", exact: true }).click();
    },
    async tells(page, edited) {
      await expect(rows(page)).toHaveCount(1);
      await page.getByRole("button", { name: "Progress" }).click();
      await expect(page.getByText(edited ? "60 kg" : "50 kg").first()).toBeVisible();
      await page.getByRole("button", { name: "Sessions" }).click();
    },
    field: "exercises",
    before: "Squat\t5x50kg",
    after: "Squat\t5x60kg",
  },
};
const everyKind = ["workouts", "routines", "history"] as const;

/** What the server has of the item, by the field that tells; null when it is gone. */
const onServer = async (uid: string, kind: Kind) => {
  const found = (await stored(uid, kind)).find(({ name }) => name.endsWith("/x")) as
    | { fields?: Record<string, { stringValue?: string }> }
    | undefined;
  return found ? found.fields?.[kinds[kind].field]?.stringValue : null;
};
/** The keys of what waits on this device, without the account's id. */
const heldHere = (page: Page, uid: string) =>
  page.evaluate(
    (who) =>
      Object.keys(localStorage)
        .filter((name) => name.startsWith("sportime.outbox.") && name.endsWith(who))
        .map((name) => name.slice("sportime.outbox.".length, -who.length - 1)),
    uid,
  );

/**
 * An item saved on an earlier visit, which another tab sent since, edited on a page whose start-up
 * stalls: Firestore has told it nothing yet.
 */
async function editedWhileStalled(page: Page, kind: Kind) {
  const uid = await signInAs(await openedPage(page), uniqueName(kind));
  await expect.poll(() => queuedWrites(page)).toBe(0);
  const { outbox, draft, open, edit, tells } = kinds[kind];
  const key = `sportime.outbox.${outbox}#x.${uid}`;
  await page.route(EMULATOR_CALLS, () => undefined);
  await page.evaluate(
    ([name, held]) => {
      localStorage.setItem(name, JSON.stringify({ id: "x", draft: held }));
    },
    [key, draft] as const,
  );
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  await open(page);
  await tells(page, false);
  // As that tab leaves it.
  await put(`users/${uid}/${kind}/x`, kinds[kind].stored("Legs"));
  await page.evaluate((name) => {
    localStorage.removeItem(name);
  }, key);
  await edit(page);
  await tells(page, true);
  expect(await onServer(uid, kind)).toBe(kinds[kind].before);
  return uid;
}
const reopened = async (page: Page, context: BrowserContext, kind: Kind) => {
  await page.close();
  const later = await context.newPage();
  await later.goto("/");
  await kinds[kind].open(later);
  return later;
};

for (const kind of everyKind) {
  test(`one of ${kind} edited during a stalled start-up keeps the edit after closing the app (S2)`, async ({
    page,
    context,
  }) => {
    const uid = await editedWhileStalled(page, kind);
    const later = await reopened(page, context, kind);
    await eventually(() => onServer(uid, kind)).toBe(kinds[kind].after);
    await kinds[kind].tells(later, true);
    await expect.poll(() => heldHere(later, uid)).toEqual([]);
    await later.reload();
    await kinds[kind].open(later);
    await kinds[kind].tells(later, true);
    await expect(later.getByRole("alert")).toHaveCount(0);
    expect(await onServer(uid, kind)).toBe(kinds[kind].after);
  });

  test(`one of ${kind} edited so and changed elsewhere since stays as changed, and the edit is told once (S4)`, async ({
    page,
    context,
  }) => {
    const uid = await editedWhileStalled(page, kind);
    await put(`users/${uid}/${kind}/x`, kinds[kind].stored("Other", 70));
    const later = await reopened(page, context, kind);
    const notice = later.getByRole("alert");
    await expect(notice).toHaveText(
      /^We couldn't save your changes to .*Legs.*: it was changed elsewhere meanwhile, and that version stays\./,
      { timeout: 60_000 },
    );
    await expect(rows(later)).toHaveText([/Other/]);
    await later.reload();
    await kinds[kind].open(later);
    await expect(notice).toHaveCount(1);
    await later.getByRole("button", { name: /^Dismiss the notice for .*Legs/ }).click();
    await expect(notice).toHaveCount(0);
    expect(await heldHere(later, uid)).toEqual([]);
    await later.reload();
    await kinds[kind].open(later);
    await expect(rows(later)).toHaveText([/Other/]);
    await expect(notice).toHaveCount(0);
    expect(await onServer(uid, kind)).toMatch(kind === "history" ? /70kg/ : /Other/);
  });
}

/** Goes offline once the app can be loaded again without a connection. */
async function goOffline(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.context().setOffline(true);
}

test("one edited offline is Firestore's alone: nothing of it is kept, told or made again later (D8)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("queued"));
  await put(`users/${uid}/workouts/x`, kinds.workouts.stored("Legs"));
  await kinds.workouts.open(page);
  await kinds.workouts.tells(page, false);
  await goOffline(page);
  await kinds.workouts.edit(page);
  await expect.poll(() => queuedWrites(page)).toBe(1);
  expect(await heldHere(page, uid)).toEqual([]);
  // It is sent by a visit that ends right then.
  await page.close();
  const sender = await context.newPage();
  await sender.goto("/");
  await expect(startButton(sender)).toBeVisible();
  await context.setOffline(false);
  await eventually(() => onServer(uid, "workouts")).toBe("Arms");
  // Until then Firestore itself would send it again on the next visit, as in any version.
  await expect.poll(() => queuedWrites(sender)).toBe(0);
  await sender.close();
  // Another device goes back to the version before, which stays.
  await put(`users/${uid}/workouts/x`, kinds.workouts.stored("Legs"));
  const later = await context.newPage();
  await later.goto("/");
  await kinds.workouts.open(later);
  await kinds.workouts.tells(later, false);
  await later.waitForTimeout(4_000);
  expect(await onServer(uid, "workouts")).toBe("Legs");
  await erase(`users/${uid}/workouts/x`);
  await expect(rows(later)).toHaveCount(0);
  await later.reload();
  await kinds.workouts.open(later);
  await later.waitForTimeout(3_000);
  await expect(later.getByRole("alert")).toHaveCount(0);
});

for (const kind of ["workouts", "routines"] as const) {
  test(`one of ${kind} edited while held, sent by a page closed before it dropped it, is edited again (D4, D5)`, async ({
    page,
    context,
  }) => {
    const { outbox, draft, stored: document, open } = kinds[kind];
    const uid = await signInAs(await openedPage(page), uniqueName("again"));
    await put(`users/${uid}/${kind}/x`, document("Legs"));
    await open(page);
    await expect(rows(page)).toHaveText([/Legs/]);
    await goOffline(page);
    // As that page left it: Legs replaced Before while it was held.
    await page.evaluate(
      ([name, held]) => {
        localStorage.setItem(name, JSON.stringify(held));
      },
      [
        `sportime.outbox.${outbox}#x.${uid}`,
        { id: "x", draft, was: [{ ...draft, name: "Before" }] },
      ] as const,
    );
    const later = await reopened(page, context, kind);
    await kinds[kind].edit(later);
    await kinds[kind].tells(later, true);
    await context.setOffline(false);
    await eventually(() => onServer(uid, kind)).toBe("Arms");
    await later.waitForTimeout(3_000);
    await expect(later.getByRole("alert")).toHaveCount(0);
    await kinds[kind].tells(later, true);
    expect(await heldHere(later, uid)).toEqual([]);
  });
}

test("an edit held here is sent by another tab whose start-up ended, and a later sign-out finds nothing lost (S3)", async ({
  page,
  context,
}) => {
  const uid = await editedWhileStalled(page, "workouts");
  const other = await context.newPage();
  await other.goto("/");
  await kinds.workouts.open(other);
  await eventually(() => onServer(uid, "workouts")).toBe("Arms");
  await expect.poll(() => heldHere(page, uid)).toEqual([]);
  // Still stalled, this page shows it all the same.
  await kinds.workouts.tells(page, true);
  await expect.poll(() => queuedWrites(other)).toBe(0);
  await markPage(page);
  await openTab(other, "Profile");
  await other.getByRole("button", { name: "Sign out" }).click();
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();
  await expect(other.getByRole("alertdialog")).toHaveCount(0);
});

test("signing out with an edit held here warns, and signing out anyway leaves nothing here (S3, D2)", async ({
  page,
  context,
}) => {
  const uid = await editedWhileStalled(page, "history");
  expect(await heldHere(page, uid)).toEqual(["historyEdits#x"]);
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  const warning = page.getByRole("alertdialog");
  await expect(warning).toHaveAccessibleDescription(/unsent/, { timeout: 60_000 });
  await context.setOffline(true);
  await page.unroute(EMULATOR_CALLS);
  await markPage(page);
  await warning.getByRole("button", { name: "Sign out anyway" }).click();
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();
  expect(await heldHere(page, uid)).toEqual([]);
  await context.setOffline(false);
  await page.waitForTimeout(3_000);
  expect(await onServer(uid, "history")).toBe(kinds.history.before);
});
