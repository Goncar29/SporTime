import { expect, test, type Page } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  openTab,
  openedPage,
  queuedWrites,
  signInAs,
  storedWeightSteps,
  uniqueName,
  weightStepsOnDevice,
  writeStoredMany,
} from "./helpers";

test.beforeEach(clearEmulatorData);

const ISOLATE = (name: string) => `\u2068${name}\u2069`;
const EXERCISE = "Press banca";

const openProfileItem = async (page: Page, name: string) => {
  await openTab(page, "Profile");
  await page.getByRole("button", { name, exact: true }).click();
};
const train = async (page: Page) => {
  await openProfileItem(page, "Routines");
  await page.getByRole("button", { name: new RegExp(`^${ISOLATE("Push")} `) }).click();
  await page.getByRole("button", { name: `Train ${ISOLATE("Push")}` }).click();
};
const editStep = (page: Page) =>
  page.getByRole("button", { name: `Edit ${ISOLATE(EXERCISE)}'s weight step` });
const sheet = (page: Page) =>
  page.getByRole("dialog", { name: `Weight step of “${ISOLATE(EXERCISE)}”` });

test("a weight step edited in My exercises survives a reload, is used and changed in training, offline too, and goes back to the default (next-weight T3, D7, D8, D11)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("steps"));
  await writeStoredMany(uid, "history", [
    {
      id: "last",
      fields: {
        routine: "Push",
        exercises: `${EXERCISE}\t10x60kg 10x60kg`,
        finishedAt: Date.UTC(2025, 2, 1, 15),
        activeMs: 2_400_000,
      },
    },
  ]);
  await openProfileItem(page, "Routines");
  await page.getByRole("button", { name: "New routine" }).click();
  await page.getByRole("textbox", { name: "Routine name" }).fill("Push");
  await page.getByRole("button", { name: "Add stage" }).click();
  const exercise = page.getByRole("group", { name: "Exercise 1" });
  await exercise.getByLabel("Exercise name", { exact: true }).fill(EXERCISE);
  await exercise.getByRole("textbox", { name: "Reps" }).fill("8 - 10");
  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Routines" })).toBeVisible();

  // Edited in My exercises: it reaches the server, and another visit has it.
  await openProfileItem(page, "My exercises");
  const main = page.getByRole("main");
  await expect(main.getByRole("status")).toHaveText("1 exercise", { timeout: 60_000 });
  await editStep(page).click();
  await sheet(page).getByRole("textbox", { name: "Go up by" }).fill("1.5");
  await sheet(page).getByRole("button", { name: "Save" }).click();
  await expect(main.getByText("Your weight step: 1.5 kg")).toBeVisible();
  await eventually(() => storedWeightSteps(uid)).toEqual({ "press banca": "1.5kg" });
  await page.reload();
  await openProfileItem(page, "My exercises");
  await expect(main.getByText("Your weight step: 1.5 kg")).toBeVisible();

  // Used in training, and changed there offline: the suggestion follows at once.
  await train(page);
  await expect(page.getByRole("button", { name: "Use 8 × 61.5 kg" })).toBeVisible();
  await context.setOffline(true);
  await editStep(page).click();
  await expect(sheet(page).getByRole("textbox", { name: "Go up by" })).toHaveValue("1.5");
  await sheet(page).getByRole("textbox", { name: "Go up by" }).fill("5");
  await sheet(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Your weight step: 5 kg")).toBeVisible();
  // Proves it was offline: without that this test could not fail.
  await page.waitForTimeout(2_000);
  expect(await storedWeightSteps(uid)).toEqual({ "press banca": "1.5kg" });
  await context.setOffline(false);
  await eventually(() => storedWeightSteps(uid)).toEqual({ "press banca": "5kg" });
  await page.getByRole("button", { name: "Use 8 × 65 kg" }).click();
  await page.getByRole("button", { name: "Set done" }).click();
  await expect(page.getByRole("list", { name: "Sets done" })).toHaveText("Set 1: 8 × 65 kg");

  // Back to the default from the notice, which returns with the set undone.
  await page.getByRole("button", { name: "Undo last set" }).click();
  await editStep(page).click();
  await sheet(page).getByRole("button", { name: "Use the default" }).click();
  await expect(page.getByRole("button", { name: "Use 8 × 62.5 kg" })).toBeVisible();
  await expect(page.getByText("Weight step: 2.5 kg (default)")).toBeVisible();
  await eventually(() => storedWeightSteps(uid)).toEqual({});
  await eventually(() => queuedWrites(page)).toBe(0);
  await expect.poll(() => weightStepsOnDevice(page)).toEqual([]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
