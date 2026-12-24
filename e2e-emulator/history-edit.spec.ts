import { expect, test, type Page } from "@playwright/test";
import {
  cacheContains,
  clearEmulatorData,
  deleteStored,
  eventually,
  googleButton,
  idTokenFor,
  markPage,
  openTab,
  openedPage,
  queuedWrites,
  reloaded,
  requestAs,
  restoreNetwork,
  signInAs,
  stallNetwork,
  startButton,
  stored,
  storedIds,
  uniqueName,
  writeStoredMany,
  type WritableValue,
} from "./helpers";

test.beforeEach(clearEmulatorData);

/** A fixed past time, so "not in the future" never depends on when the tests run. */
const FINISHED_AT = Date.UTC(2025, 2, 1, 15);

/** A routine session as the app stores it: one exercise per line, its name, a tab, its sets. */
const LEGS = {
  routine: "Legs",
  exercises: "Bench press\t8x50kg 6x50kg\nSquat\t5x100kg",
  finishedAt: FINISHED_AT,
  activeMs: 2_400_000,
};

const TABATA = {
  config: {
    mode: "tabata",
    prepareSeconds: 10,
    workSeconds: 20,
    restSeconds: 10,
    rounds: 8,
    sets: 1,
    setRestSeconds: 0,
  },
  finishedAt: FINISHED_AT - 3_600_000,
  activeMs: 240_000,
  marks: 0,
};

/** Firestore's REST encoding, including maps, for hand-crafted writes. */
type Value =
  | { stringValue: string }
  | { integerValue: string }
  | { mapValue: { fields: Record<string, Value> } };

const encode = (value: WritableValue): Value =>
  typeof value === "string"
    ? { stringValue: value }
    : typeof value === "number"
      ? { integerValue: String(value) }
      : { mapValue: { fields: encodeAll(value) } };
const encodeAll = (fields: { [key: string]: WritableValue }) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encode(value)]));

const DATABASE = "projects/demo-sportime/databases/(default)/documents";

/**
 * Replaces a whole document as a signed-in user would, through the security rules, without the
 * `updatedAt` the body log's helper adds; `mustExist` makes it an update that never creates.
 * Answers the HTTP status.
 */
async function replaceAs(
  idToken: string,
  path: string,
  fields: { [key: string]: WritableValue },
  mustExist = false,
) {
  const response = await fetch(`http://127.0.0.1:8080/v1/${DATABASE}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          update: { name: `${DATABASE}/${path}`, fields: encodeAll(fields) },
          ...(mustExist ? { currentDocument: { exists: true } } : {}),
        },
      ],
    }),
  });
  return response.status;
}

/** What the server holds in a user's history, by id, as plain values. */
const storedHistory = async (uid: string) =>
  Object.fromEntries(
    (await stored(uid, "history")).map(({ name, fields }) => [
      name.split("/").pop() ?? "",
      Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [
          key,
          value.integerValue === undefined
            ? (value.stringValue ?? (value.mapValue ? "map" : "?"))
            : Number(value.integerValue),
        ]),
      ),
    ]),
  );

/** A session's date and time as the app writes it, in the browser's own locale and time zone. */
const dateTime = (page: Page, time: number) =>
  page.evaluate(
    (time) =>
      new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(time),
    time,
  );

const shown = (page: Page) => page.locator("main:visible");
const legsRow = async (page: Page) =>
  page.getByRole("button", {
    name: `Open \u2068Legs\u2069, ${await dateTime(page, FINISHED_AT)}`,
    exact: true,
  });
const firstWeight = (page: Page) =>
  page
    .getByRole("group", { name: "Exercise 1", exact: true })
    .getByRole("group", { name: "Set 1", exact: true })
    .getByRole("textbox", { name: "Weight" });
const firstWeights = (page: Page) =>
  page
    .getByRole("table", { name: "Exercises" })
    .locator("tbody tr")
    .first()
    .locator("td")
    .last()
    .locator("li");

/** Signs in a new account with Legs and a Tabata session on the server, and opens History. */
async function withSessions(page: Page, who: string) {
  const name = uniqueName(who);
  const uid = await signInAs(await openedPage(page), name);
  await writeStoredMany(uid, "history", [
    { id: "legs", fields: LEGS },
    { id: "tabata", fields: TABATA },
  ]);
  await openTab(page, "History");
  await expect(await legsRow(page)).toBeVisible({ timeout: 30_000 });
  return { name, uid };
}

/** Edits the first set's weight of the open session and confirms the save. */
async function editFirstWeight(page: Page, weight: string) {
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await firstWeight(page).fill(weight);
  await page.getByRole("button", { name: "Save changes" }).click();
  await page
    .getByRole("alertdialog", { name: "Save the changes to this session?" })
    .getByRole("button", { name: "Save changes" })
    .click();
}

test("an edit reaches the server and stays after a reload; another user and hand-crafted updates are refused (S1, S7, S10, D3)", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const me = await withSessions(page, "editor");
  await (await legsRow(page)).click();
  await editFirstWeight(page, "80");
  await expect(shown(page).getByText("Edited", { exact: true })).toBeVisible();
  await expect(firstWeights(page)).toHaveText(["80 kg", "50 kg"]);

  // The whole session, with when it was edited (D3).
  await eventually(async () => (await storedHistory(me.uid)).legs).toEqual({
    ...LEGS,
    exercises: "Bench press\t8x80kg 6x50kg\nSquat\t5x100kg",
    editedAt: expect.any(Number),
  });
  const saved = (await storedHistory(me.uid)).legs!;
  expect(saved.editedAt as number).toBeGreaterThanOrEqual(FINISHED_AT);

  // A reload reads it back from the account.
  await page.reload();
  await expect(startButton(page)).toBeVisible({ timeout: 30_000 });
  await openTab(page, "History");
  await (await legsRow(page)).click();
  await expect(shown(page).getByText("Edited", { exact: true })).toBeVisible();
  await expect(firstWeights(page)).toHaveText(["80 kg", "50 kg"]);

  const mine = `users/${me.uid}/history`;
  const legs = `${mine}/legs`;
  const editedAt = saved.editedAt as number;
  const fresh = { ...LEGS, exercises: "Bench press\t8x90kg", editedAt: editedAt + 1 };

  // Another signed-in user can neither read nor write it, by hand.
  const stranger = await idTokenFor(uniqueName("stranger"));
  expect(stranger.uid).not.toBe(me.uid);
  expect(await requestAs(stranger.idToken, "GET", legs)).toBe(403);
  expect(await requestAs(stranger.idToken, "GET", mine)).toBe(403);
  expect(await replaceAs(stranger.idToken, legs, fresh)).toBe(403);
  expect(await replaceAs(stranger.idToken, `${mine}/planted`, LEGS)).toBe(403);
  expect(await requestAs(stranger.idToken, "DELETE", legs)).toBe(403);
  // The stranger's token works for their own history: the refusals were the path's doing.
  expect(await replaceAs(stranger.idToken, `users/${stranger.uid}/history/own`, LEGS)).toBe(200);

  // Nor through the app: signed in on another browser, their History has none of my sessions.
  const strangerContext = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: "en-US",
  });
  try {
    const strangerPage = await strangerContext.newPage();
    await signInAs(await openedPage(strangerPage), uniqueName("stranger-app"));
    await openTab(strangerPage, "History");
    await expect(strangerPage.getByText("No finished workouts yet.")).toBeVisible({
      timeout: 30_000,
    });
    await expect(strangerPage.getByRole("button", { name: /^Open / })).toHaveCount(0);
  } finally {
    await strangerContext.close();
  }

  // My own token, through the rules, with hand-crafted updates.
  const owner = await idTokenFor(me.name);
  expect(owner.uid).toBe(me.uid);
  const refused: [string, string, { [key: string]: WritableValue }][] = [
    ["an edit keeping the stored editedAt", legs, { ...fresh, editedAt }],
    ["an edit without editedAt", legs, { ...LEGS, exercises: "Bench press\t8x90kg" }],
    ["an editedAt before finishedAt", legs, { ...fresh, editedAt: FINISHED_AT - 1 }],
    ["an added field", legs, { ...fresh, note: "hi" }],
    ["a routine turned into a timer", legs, TABATA],
    ["an edited timer", `${mine}/tabata`, { ...TABATA, marks: 5 }],
    ["a timer with editedAt", `${mine}/tabata`, { ...TABATA, editedAt: FINISHED_AT }],
    [
      "a timer turned into a routine",
      `${mine}/tabata`,
      { ...LEGS, finishedAt: TABATA.finishedAt, editedAt: FINISHED_AT },
    ],
  ];
  for (const [what, path, fields] of refused) {
    expect(await replaceAs(owner.idToken, path, fields), what).toBe(403);
  }
  // An update of a session that is not there never creates it.
  expect(await replaceAs(owner.idToken, `${mine}/ghost`, fresh, true)).not.toBe(200);
  const unchanged = {
    legs: saved,
    tabata: { config: "map", finishedAt: TABATA.finishedAt, activeMs: 240_000, marks: 0 },
  };
  expect(await storedHistory(me.uid)).toEqual(unchanged);

  // The same edit with a fresh editedAt is accepted, and the open page follows it.
  expect(await replaceAs(owner.idToken, legs, fresh)).toBe(200);
  expect((await storedHistory(me.uid)).legs).toEqual(fresh);
  await expect(firstWeights(page)).toHaveText(["90 kg"], { timeout: 30_000 });
});

test("an edit made offline shows at once and reaches the server once back online (S9, S10)", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const me = await withSessions(page, "offline-editor");
  await (await legsRow(page)).click();

  await context.setOffline(true);
  await editFirstWeight(page, "82,5");
  // Shown at once, offline.
  await expect(page.getByRole("status")).toHaveText("Changes saved.");
  await expect(shown(page).getByText("Edited", { exact: true })).toBeVisible();
  await expect(firstWeights(page)).toHaveText(["82.5 kg", "50 kg"]);
  await expect(page.getByRole("alert")).toHaveCount(0);
  // Not on the server yet: without this the test could not fail.
  await page.waitForTimeout(2_000);
  expect((await storedHistory(me.uid)).legs).toEqual(LEGS);
  expect(await queuedWrites(page)).toBeGreaterThan(0);

  await context.setOffline(false);
  await eventually(async () => (await storedHistory(me.uid)).legs).toEqual({
    ...LEGS,
    exercises: "Bench press\t8x82.5kg 6x50kg\nSquat\t5x100kg",
    editedAt: expect.any(Number),
  });
  await eventually(() => queuedWrites(page)).toBe(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  await page.reload();
  await expect(startButton(page)).toBeVisible({ timeout: 30_000 });
  await openTab(page, "History");
  await (await legsRow(page)).click();
  await expect(firstWeights(page)).toHaveText(["82.5 kg", "50 kg"]);
});

test("editing a session deleted on another device says it is gone and never recreates it (S9, S10)", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const me = await withSessions(page, "deleted");
  await (await legsRow(page)).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await firstWeight(page).fill("80");

  // Another device deletes it while this one edits.
  const [legs] = (await stored(me.uid, "history")).filter(({ name }) => name.endsWith("/legs"));
  await deleteStored(legs!.name);
  expect(await storedIds(me.uid, "history")).toEqual(["tabata"]);
  // Time for this page to hear of it.
  await page.waitForTimeout(3_000);

  await page.getByRole("button", { name: "Save changes" }).click();
  await page
    .getByRole("alertdialog", { name: "Save the changes to this session?" })
    .getByRole("button", { name: "Save changes" })
    .click();
  await expect(page.getByRole("alert")).toHaveText(
    "That workout no longer exists: it was deleted on another device.",
    { timeout: 30_000 },
  );
  // What was typed comes back.
  await expect(firstWeight(page)).toHaveValue("80");
  await eventually(() => queuedWrites(page)).toBe(0);
  await page.waitForTimeout(3_000);
  expect(await storedIds(me.uid, "history")).toEqual(["tabata"]);

  // Leaving the edit, the screen says the session is gone, with nothing to edit.
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(shown(page).getByText("This session is no longer in your history.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(await legsRow(page)).toHaveCount(0);

  await page.reload();
  await expect(startButton(page)).toBeVisible({ timeout: 30_000 });
  await openTab(page, "History");
  await expect(page.getByRole("button", { name: /^Open Tabata/ })).toBeVisible({
    timeout: 30_000,
  });
  await expect(await legsRow(page)).toHaveCount(0);
  expect(await storedIds(me.uid, "history")).toEqual(["tabata"]);
});

test("an edit the server never answered is reported lost when another tab signs out anyway (silent-data-loss S2.5)", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const me = await withSessions(page, "two-tab-editor");
  const other = await context.newPage();
  await other.goto("/");
  await openTab(other, "History");
  await (await legsRow(other)).click();

  // Stored on this device, so the detail shows it, but the server cannot answer it offline.
  await context.setOffline(true);
  await editFirstWeight(other, "82,5");
  await expect(firstWeights(other)).toHaveText(["82.5 kg", "50 kg"]);
  await expect.poll(() => queuedWrites(other)).toBeGreaterThan(0);

  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  // Not lost without asking: the sign-out sees the edit the other tab still has to send.
  const warning = page.getByRole("alertdialog");
  await expect(warning).toBeVisible({ timeout: 30_000 });
  await markPage(page);
  await markPage(other);
  // Watched from before the press: the message shows only until the other tab reloads.
  const lost = expect(
    other.getByRole("alert").filter({ hasText: "Couldn't save: you signed out in another tab." }),
  ).toBeVisible({ timeout: 30_000 });
  await warning.getByRole("button", { name: "Sign out anyway" }).click();
  await lost;
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();
  await reloaded(other);
  await expect(googleButton(other)).toBeVisible();
  expect(await cacheContains(other, me.uid)).toBe(false);

  await context.setOffline(false);
  await other.waitForTimeout(2_000);
  expect((await storedHistory(me.uid)).legs).toEqual(LEGS);
});

test("an edit of a session left held by an earlier visit is reported lost when another tab signs out anyway (silent-data-loss T2b)", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const uid = await signInAs(await openedPage(page), uniqueName("held-editor"));
  // Closed before Firestore could take it, so only the app's own storage holds it.
  await stallNetwork(context);
  const key = `sportime.outbox.routineSessions#legs.${uid}`;
  await page.evaluate(
    ([name, draft]) => {
      localStorage.setItem(name, JSON.stringify({ id: "legs", draft }));
    },
    [
      key,
      {
        routine: "Legs",
        exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 50, weightUnit: "kg" }] }],
        finishedAt: FINISHED_AT,
        activeMs: 2_400_000,
      },
    ] as const,
  );
  const other = await context.newPage();
  await other.goto("/");
  await openTab(other, "History");
  await (await legsRow(other)).click();
  await editFirstWeight(other, "82,5");
  await expect(firstWeights(other)).toHaveText(["82.5 kg"]);
  await expect(other.getByRole("alert")).toHaveCount(0);
  expect(await other.evaluate((name) => localStorage.getItem(name), key)).toContain("82.5");

  // The start-up ends without a connection: Firestore takes the edit, and no server answers it.
  await context.setOffline(true);
  await restoreNetwork(context);
  await expect
    .poll(() => other.evaluate((name) => localStorage.getItem(name), key), { timeout: 90_000 })
    .toBeNull();
  expect(await queuedWrites(other)).toBeGreaterThan(0);

  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  const warning = page.getByRole("alertdialog");
  await expect(warning).toBeVisible({ timeout: 30_000 });
  await markPage(page);
  await markPage(other);
  const lost = expect(
    other.getByRole("alert").filter({ hasText: "Couldn't save: you signed out in another tab." }),
  ).toBeVisible({ timeout: 30_000 });
  await warning.getByRole("button", { name: "Sign out anyway" }).click();
  await lost;
  await reloaded(page);
  await reloaded(other);
  await expect(googleButton(other)).toBeVisible();
  expect(await cacheContains(other, uid)).toBe(false);

  await context.setOffline(false);
  await other.waitForTimeout(2_000);
  expect(await storedHistory(uid)).toEqual({});
});
