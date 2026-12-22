import { expect, test, type Page } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  openTab,
  openedPage,
  queuedWrites,
  signInAs,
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

/** Marks muscles for Malabares from the session's list, by option, and goes back to the map. */
async function correct(page: Page, marks: Record<string, "Primary" | "Secondary" | "No">) {
  await muscles(page).getByRole("button", { name: "Review this session's muscles" }).click();
  await page
    .getByRole("dialog", { name: "Review this session's muscles" })
    .getByRole("button", { name: `Edit ${ISOLATE("Malabares")}'s muscles` })
    .click();
  const sheet = page.getByRole("dialog", { name: `Muscles of “${ISOLATE("Malabares")}”` });
  for (const [muscle, option] of Object.entries(marks)) {
    await sheet
      .getByRole("group", { name: muscle, exact: true })
      .getByRole("radio", { name: option, exact: true })
      .check();
  }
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
