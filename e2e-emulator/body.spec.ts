import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  holdWrites,
  idTokenFor,
  openBody,
  openedPage,
  queuedWrites,
  requestAs,
  saveBodyDay,
  signInAs,
  storedBody,
  uniqueName,
  writeAs,
  type RawValue,
} from "./helpers";

// Fixed past days, so the app's "no future dates" never depends on when the tests run.
const DAY = "2025-03-01";
const OTHER_DAY = "2025-03-02";
const THIRD_DAY = "2025-03-03";

const entries = (page: Page) => page.getByRole("list", { name: "Entries" }).getByRole("listitem");
const entryFor = (page: Page, text: string) => entries(page).filter({ hasText: text });

/** Signs in a new account and opens My body; answers its name and uid. */
async function signedInOnBody(page: Page, who: string) {
  const name = uniqueName(who);
  const uid = await signInAs(await openedPage(page), name);
  await openBody(page, "en");
  await expect(page.getByRole("heading", { level: 1, name: "My body" })).toBeVisible();
  return { name, uid };
}

/** Another device of the same account: its own browser context, signed in as `name`. */
async function anotherDevice(browser: Browser, name: string) {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: "en-US",
  });
  const page = await context.newPage();
  await signInAs(await openedPage(page), name);
  await openBody(page, "en");
  await expect(page.getByRole("heading", { level: 1, name: "My body" })).toBeVisible();
  return { context, page };
}

test.beforeEach(clearEmulatorData);

test("another signed-in user can neither read nor write my body log, and hand-crafted entries are refused (L8 a, D4)", async ({
  page,
}) => {
  const me = await signedInOnBody(page, "owner");
  await saveBodyDay(page, DAY, { "Weight (kg)": "80" });
  await eventually(() => storedBody(me.uid)).toEqual([{ id: DAY, date: DAY, weightG: 80_000 }]);

  const stranger = await idTokenFor(uniqueName("stranger"));
  expect(stranger.uid).not.toBe(me.uid);
  const mine = `users/${me.uid}/bodyLog`;
  const valid: Record<string, RawValue> = {
    date: { stringValue: OTHER_DAY },
    weightG: { integerValue: "70000" },
  };
  expect(await requestAs(stranger.idToken, "GET", `${mine}/${DAY}`)).toBe(403);
  expect(await requestAs(stranger.idToken, "GET", mine)).toBe(403);
  expect(await writeAs(stranger.idToken, `${mine}/${OTHER_DAY}`, valid)).toBe(403);
  expect(
    await writeAs(stranger.idToken, `${mine}/${DAY}`, {
      date: { stringValue: DAY },
      weightG: { integerValue: "90000" },
    }),
  ).toBe(403);
  expect(await requestAs(stranger.idToken, "DELETE", `${mine}/${DAY}`)).toBe(403);
  expect(await storedBody(me.uid)).toEqual([{ id: DAY, date: DAY, weightG: 80_000 }]);

  // My own token, through the rules, with hand-crafted entries.
  const owner = await idTokenFor(me.name);
  expect(owner.uid).toBe(me.uid);
  const refused: [string, Record<string, RawValue>][] = [
    ["an extra field", { ...valid, note: { stringValue: "hi" } }],
    ["a float", { date: { stringValue: OTHER_DAY }, weightG: { doubleValue: 70_000.5 } }],
    [
      "a weight under 20 kg",
      { date: { stringValue: OTHER_DAY }, weightG: { integerValue: "19999" } },
    ],
    [
      "a weight over 400 kg",
      { date: { stringValue: OTHER_DAY }, weightG: { integerValue: "400001" } },
    ],
    ["a length under 10 cm", { date: { stringValue: OTHER_DAY }, waistMm: { integerValue: "99" } }],
    [
      "a length over 300 cm",
      { date: { stringValue: OTHER_DAY }, thighMm: { integerValue: "3001" } },
    ],
    ["no value", { date: { stringValue: OTHER_DAY } }],
    ["a date other than its id", { ...valid, date: { stringValue: DAY } }],
    ["a weight as text", { date: { stringValue: OTHER_DAY }, weightG: { stringValue: "70000" } }],
  ];
  for (const [what, fields] of refused) {
    expect(await writeAs(owner.idToken, `${mine}/${OTHER_DAY}`, fields), what).toBe(403);
  }
  // A day id that is no date, with a matching date field.
  expect(
    await writeAs(owner.idToken, `${mine}/2025-13-01`, {
      date: { stringValue: "2025-13-01" },
      weightG: { integerValue: "70000" },
    }),
  ).toBe(403);
  expect(await storedBody(me.uid)).toEqual([{ id: DAY, date: DAY, weightG: 80_000 }]);

  // The same request, well-formed, is accepted: the refusals above were the content's doing.
  expect(await writeAs(owner.idToken, `${mine}/${OTHER_DAY}`, valid)).toBe(200);
  expect(await storedBody(me.uid)).toEqual([
    { id: OTHER_DAY, date: OTHER_DAY, weightG: 70_000 },
    { id: DAY, date: DAY, weightG: 80_000 },
  ]);
  // And the page shows it, so it reads only its own account's log.
  await expect(entryFor(page, "Mar 2, 2025")).toContainText("Weight 70 kg");
  // The stranger's own log is theirs to write.
  expect(await writeAs(stranger.idToken, `users/${stranger.uid}/bodyLog/${OTHER_DAY}`, valid)).toBe(
    200,
  );
});

test("offline, a saved, edited and deleted day reach the server as the last state (L8 b, S8)", async ({
  page,
  context,
}) => {
  const me = await signedInOnBody(page, "offline");
  await saveBodyDay(page, OTHER_DAY, { "Weight (kg)": "75" });
  await eventually(() => storedBody(me.uid)).toEqual([
    { id: OTHER_DAY, date: OTHER_DAY, weightG: 75_000 },
  ]);

  const held = await holdWrites(context);
  await saveBodyDay(page, DAY, { "Weight (kg)": "81" });
  await expect(entryFor(page, "Mar 1, 2025")).toContainText("Weight 81 kg");
  await page.getByRole("button", { name: "Edit the entry for Mar 1, 2025" }).click();
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue(DAY);
  await saveBodyDay(page, DAY, { "Weight (kg)": "82", "Waist (cm)": "90" });
  await expect(entryFor(page, "Mar 1, 2025")).toContainText("Weight 82 kg · Waist 90 cm");
  await page.getByRole("button", { name: "Delete the entry for Mar 2, 2025" }).click();
  await page
    .getByRole("alertdialog", { name: "Delete the entry for Mar 2, 2025?" })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(entries(page)).toHaveCount(1);
  // Proves the hold works: without it this test could not fail.
  await page.waitForTimeout(2_000);
  expect(await storedBody(me.uid)).toEqual([{ id: OTHER_DAY, date: OTHER_DAY, weightG: 75_000 }]);
  expect(await queuedWrites(page)).toBeGreaterThan(0);

  await held.release();
  await eventually(() => storedBody(me.uid)).toEqual([
    { id: DAY, date: DAY, weightG: 82_000, waistMm: 900 },
  ]);
  await eventually(() => queuedWrites(page)).toBe(0);
  // Nothing resurrected or lost later.
  await page.waitForTimeout(3_000);
  expect(await storedBody(me.uid)).toEqual([{ id: DAY, date: DAY, weightG: 82_000, waistMm: 900 }]);
  await page.reload();
  await openBody(page, "en");
  await expect(entries(page)).toHaveCount(1);
  await expect(entryFor(page, "Mar 1, 2025")).toContainText("Weight 82 kg · Waist 90 cm");
});

test("two devices saving the same day: the later save wins and nothing is dropped (L8 c, R4)", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const me = await signedInOnBody(page, "twice");
  const other = await anotherDevice(browser, me.name);
  try {
    await saveBodyDay(page, DAY, { "Weight (kg)": "70" });
    await eventually(() => storedBody(me.uid)).toEqual([{ id: DAY, date: DAY, weightG: 70_000 }]);
    await expect(entryFor(other.page, "Mar 1, 2025")).toContainText("Weight 70 kg");

    await saveBodyDay(other.page, DAY, { "Weight (kg)": "71" });
    await eventually(() => storedBody(me.uid)).toEqual([{ id: DAY, date: DAY, weightG: 71_000 }]);
    await expect(entryFor(page, "Mar 1, 2025")).toContainText("Weight 71 kg", { timeout: 30_000 });

    // This page goes offline knowing 71 kg; the other device then saves 72 kg.
    await page.context().setOffline(true);
    await saveBodyDay(other.page, DAY, { "Weight (kg)": "72" });
    await eventually(() => storedBody(me.uid)).toEqual([{ id: DAY, date: DAY, weightG: 72_000 }]);
    // Saved later here, with the very values this page's cache still holds: it must still be sent.
    await saveBodyDay(page, DAY, { "Weight (kg)": "71" });
    // Meanwhile each device saves a day of its own.
    await saveBodyDay(page, OTHER_DAY, { "Waist (cm)": "80" });
    await saveBodyDay(other.page, THIRD_DAY, { "Thigh (cm)": "60" });
    await eventually(() => storedBody(me.uid)).toEqual([
      { id: THIRD_DAY, date: THIRD_DAY, thighMm: 600 },
      { id: DAY, date: DAY, weightG: 72_000 },
    ]);

    await page.context().setOffline(false);
    const final = [
      { id: THIRD_DAY, date: THIRD_DAY, thighMm: 600 },
      { id: OTHER_DAY, date: OTHER_DAY, waistMm: 800 },
      { id: DAY, date: DAY, weightG: 71_000 },
    ];
    await eventually(() => storedBody(me.uid)).toEqual(final);
    await eventually(() => queuedWrites(page)).toBe(0);
    await page.waitForTimeout(3_000);
    expect(await storedBody(me.uid)).toEqual(final);
    // Both devices end showing the server's state.
    for (const shown of [page, other.page]) {
      await expect(entries(shown)).toHaveCount(3, { timeout: 30_000 });
      await expect(entryFor(shown, "Mar 1, 2025")).toContainText("Weight 71 kg", {
        timeout: 30_000,
      });
    }
  } finally {
    await other.context.close();
  }
});
