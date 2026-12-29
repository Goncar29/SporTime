import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  idTokenFor,
  musclesOnDevice,
  openTab,
  openedPage,
  queuedWrites,
  readyOffline,
  restoreNetwork,
  saveWorkout,
  setMuscles,
  signInAs,
  stallNetwork,
  startButton,
  storedMuscles,
  uniqueName,
  writeStoredMany,
} from "./helpers";

test.beforeEach(clearEmulatorData);

const ISOLATE = (name: string) => `\u2068${name}\u2069`;

/** A routine session as the app stores it; nobody guesses Malabares. */
const PUSH = {
  routine: "Push",
  exercises: "Press banca\t8x50kg 6x50kg\nMalabares\t5",
  finishedAt: Date.UTC(2025, 2, 1, 15),
  activeMs: 2_400_000,
};

const muscles = (page: Page) => page.getByRole("region", { name: "Muscles worked" });
const intensity = (page: Page, muscle: string) =>
  muscles(page).getByRole("button", { name: muscle, exact: true }).first();

async function openSession(page: Page) {
  await expect(startButton(page)).toBeVisible();
  await openTab(page, "History");
  await page.getByRole("button", { name: new RegExp(`^Open ${ISOLATE("Push")}`) }).click();
  await expect(muscles(page)).toBeVisible();
}

/** Opens an exercise's sheet from the session's list. */
async function openSheet(page: Page, name: string) {
  await muscles(page).getByRole("button", { name: "Review this session's muscles" }).click();
  await page
    .getByRole("dialog", { name: "Review this session's muscles" })
    .getByRole("button", { name: `Edit ${ISOLATE(name)}'s muscles` })
    .click();
  return page.getByRole("dialog", { name: `Muscles of “${ISOLATE(name)}”` });
}

const choice = (sheet: Locator, muscle: string, option: "Primary" | "Secondary" | "No") =>
  sheet
    .getByRole("group", { name: muscle, exact: true })
    .getByRole("radio", { name: option, exact: true });

/** Marks muscles for Malabares from the session's list, by option, and goes back to the map. */
async function correct(page: Page, marks: Record<string, "Primary" | "Secondary" | "No">) {
  const sheet = await openSheet(page, "Malabares");
  for (const [muscle, option] of Object.entries(marks)) await choice(sheet, muscle, option).check();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Review this session's muscles" })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("a correction reaches the server and survives a reload; of two made offline only the last is stored (muscle-map D8, D9)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("muscles"));
  await writeStoredMany(uid, "history", [{ id: "push", fields: PUSH }]);
  await openSession(page);
  await expect(intensity(page, "Forearms")).toHaveAttribute("data-intensity", "0");
  await correct(page, { Forearms: "Primary", Calves: "Secondary" });
  await expect(intensity(page, "Forearms")).toHaveAttribute("data-intensity", "2");
  const first = { malabares: [["forearms"], ["calves"]] };
  await eventually(() => storedMuscles(uid)).toEqual(first);

  await page.reload();
  await openSession(page);
  await expect(intensity(page, "Forearms")).toHaveAttribute("data-intensity", "2");

  await context.setOffline(true);
  await correct(page, { Forearms: "No", Calves: "No", Biceps: "Primary" });
  await expect(intensity(page, "Biceps")).toHaveAttribute("data-intensity", "2");
  await correct(page, { Biceps: "Secondary", Abs: "Primary" });
  // The map shows the last one at once, with no answer from the server.
  await expect(intensity(page, "Abs")).toHaveAttribute("data-intensity", "2");
  await expect(intensity(page, "Biceps")).toHaveAttribute("data-intensity", "1");
  await expect(intensity(page, "Forearms")).toHaveAttribute("data-intensity", "0");
  await expect(muscles(page).getByRole("alert")).toHaveCount(0);
  expect(await queuedWrites(page)).toBeGreaterThan(0);
  // Proves it was offline: without that this test could not fail.
  await page.waitForTimeout(2_000);
  expect(await storedMuscles(uid)).toEqual(first);

  await context.setOffline(false);
  const last = { malabares: [["abs"], ["biceps"]] };
  await eventually(() => storedMuscles(uid)).toEqual(last);
  await eventually(() => queuedWrites(page)).toBe(0);
  // Nothing older arrives later.
  await page.waitForTimeout(3_000);
  expect(await storedMuscles(uid)).toEqual(last);
  await page.reload();
  await openSession(page);
  await expect(intensity(page, "Abs")).toHaveAttribute("data-intensity", "2");
  await expect(intensity(page, "Forearms")).toHaveAttribute("data-intensity", "0");
});

test("a removal made offline survives a reload and is applied on reconnect, and so is one an earlier visit left held (muscle-map D12)", async ({
  page,
  context,
}) => {
  const name = uniqueName("muscles");
  const uid = await signInAs(await openedPage(page), name);
  await writeStoredMany(uid, "history", [{ id: "push", fields: PUSH }]);
  const { idToken } = await idTokenFor(name);
  await setMuscles(idToken, uid, "malabares", ["forearms"]);
  await setMuscles(idToken, uid, "press banca", ["calves"]);
  await openSession(page);
  await expect(intensity(page, "Calves")).toHaveAttribute("data-intensity", "4");
  await expect(intensity(page, "Forearms")).toHaveAttribute("data-intensity", "2");
  await readyOffline(page);

  await context.setOffline(true);
  const sheet = await openSheet(page, "Malabares");
  await sheet.getByRole("button", { name: "Use what the app detected" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await expect(intensity(page, "Forearms")).toHaveAttribute("data-intensity", "0");
  // What a page closed before Firestore could take the removal leaves on this device.
  const key = `sportime.outbox.exerciseMuscles#press banca.${uid}`;
  await page.evaluate((item) => {
    const draft = { key: "press banca", removed: true };
    localStorage.setItem(item, JSON.stringify({ id: "press banca", draft }));
  }, key);

  await page.reload();
  await openSession(page);
  // Both exercises go back to the app's guess, though this device's cache has their corrections.
  await expect(intensity(page, "Chest")).toHaveAttribute("data-intensity", "4");
  await expect(intensity(page, "Calves")).toHaveAttribute("data-intensity", "0");
  await expect(intensity(page, "Forearms")).toHaveAttribute("data-intensity", "0");
  // Only this device's copy answers, which has no correction here: saving could replace another's.
  const warning = page.getByText(/^Not connected to the server/);
  await openSheet(page, "Malabares");
  await expect(warning).toBeVisible();
  // Proves it was offline: without that this test could not fail.
  await page.waitForTimeout(2_000);
  expect(await storedMuscles(uid)).toEqual({
    malabares: [["forearms"], []],
    "press banca": [["calves"], []],
  });

  await context.setOffline(false);
  await eventually(() => storedMuscles(uid)).toEqual({});
  await eventually(() => queuedWrites(page)).toBe(0);
  await expect.poll(() => musclesOnDevice(page)).toEqual([]);
  await expect(warning).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForTimeout(3_000);
  expect(await storedMuscles(uid)).toEqual({});
  await expect(intensity(page, "Chest")).toHaveAttribute("data-intensity", "4");
  await expect(muscles(page).getByRole("alert")).toHaveCount(0);
});

test("another device with nothing cached edits over the stored correction, never over the guess (muscle-map D12)", async ({
  page,
  browser,
}) => {
  const name = uniqueName("muscles");
  const uid = await signInAs(await openedPage(page), name);
  await writeStoredMany(uid, "history", [{ id: "push", fields: PUSH }]);
  await openSession(page);
  let sheet = await openSheet(page, "Press banca");
  // The app guesses the chest, with triceps and shoulders.
  await expect(choice(sheet, "Chest", "Primary")).toBeChecked();
  await choice(sheet, "Chest", "No").check();
  await choice(sheet, "Triceps", "No").check();
  await choice(sheet, "Shoulders", "No").check();
  await choice(sheet, "Glutes", "Primary").check();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await eventually(() => storedMuscles(uid)).toEqual({ "press banca": [["glutes"], []] });

  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: "en-US",
  });
  try {
    const other = await context.newPage();
    await signInAs(await openedPage(other), name);
    await openSession(other);
    // Opened at once: whatever has been read by then, only what is stored can be edited.
    sheet = await openSheet(other, "Press banca");
    await expect(choice(sheet, "Glutes", "Primary")).toBeChecked();
    await expect(choice(sheet, "Chest", "No")).toBeChecked();
    await expect(sheet.getByText(/^Not connected to the server/)).toHaveCount(0);
    await choice(sheet, "Abs", "Secondary").check();
    await sheet.getByRole("button", { name: "Save", exact: true }).click();
    await eventually(() => storedMuscles(uid)).toEqual({ "press banca": [["glutes"], ["abs"]] });
    // The first device follows it.
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await expect(intensity(page, "Abs")).toHaveAttribute("data-intensity", "2", {
      timeout: 30_000,
    });
  } finally {
    await context.close();
  }
});

test("the sheet cannot be used while another tab signs out, and is as it was if that tab stays (muscle-map D12)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("muscles"));
  await writeStoredMany(uid, "history", [{ id: "push", fields: PUSH }]);
  const other = await context.newPage();
  await other.goto("/");
  await openSession(other);
  const sheet = await openSheet(other, "Malabares");
  await choice(sheet, "Forearms", "Primary").check();

  // Something left to send on a stalled network keeps the first tab signing out until it warns.
  await stallNetwork(context);
  await saveWorkout(page, "Stalled");
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(other.getByText("Signing out in another tab…")).toBeVisible();
  await expect(other.locator("[inert]").locator('[role="dialog"]')).toHaveCount(1);
  await other.keyboard.press("Enter");
  await other.keyboard.press("Escape");

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Stay" })
    .click({ timeout: 30_000 });
  await expect(other.getByText("Signing out in another tab…")).toHaveCount(0);
  await expect(choice(sheet, "Forearms", "Primary")).toBeChecked();
  await expect(choice(sheet, "Forearms", "Primary")).toBeFocused();
  expect(await storedMuscles(uid)).toEqual({});
  await restoreNetwork(context);
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await eventually(() => storedMuscles(uid)).toEqual({ malabares: [["forearms"], []] });
});
