import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** The fake signed-in user's routines (see fakeAuthGateway and fakeRoutineLibrary). */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [
    {
      exercises: [
        { name: "Bench press", repsMin: 8, restSeconds: 90, weight: 60, weightUnit: "kg" },
      ],
    },
  ],
};

/** Seeds Push once per tab, so a reload keeps whatever the test changed since. */
async function seedPush(page: Page) {
  await page.addInitScript(
    ({ key, routine }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify([routine]));
        sessionStorage.setItem("seeded", "true");
      }
    },
    { key: ROUTINES_KEY, routine: PUSH },
  );
}

async function trainPush(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Routines", exact: true }).click();
  await page.getByRole("button", { name: /^\u2068Push\u2069 / }).click();
  await page.getByRole("button", { name: "Train \u2068Push\u2069" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Bench press" })).toBeVisible();
}

/** Finish, confirmed, then History with the session. */
async function finishAndSeeHistory(page: Page) {
  await page.getByRole("button", { name: "Finish" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Finish this training?" });
  await expect(dialog).toContainText("The sets you logged will be saved in History.");
  await dialog.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Push" })).toContainText(
    "1 exercise · 1 set",
  );
}

test("trains a routine: a set done starts its rest, and the finished session shows in History", async ({
  page,
}) => {
  await seedPush(page);
  await trainPush(page);

  await page.getByRole("textbox", { name: "Reps" }).fill("10");
  await page.getByRole("button", { name: "Set done" }).click();
  await expect(page.getByRole("list", { name: "Sets done" })).toHaveText("Set 1: 10 × 60 kg");
  await expect(page.getByRole("timer")).toHaveText(/^01:(30|29|28)$/);
  await page.getByRole("button", { name: "Skip rest" }).click();
  await expect(page.getByRole("timer")).toHaveCount(0);

  await finishAndSeeHistory(page);
});

test("resumes a training after a reload, where it was, and finishes it (T11, S13)", async ({
  page,
}) => {
  await seedPush(page);
  await trainPush(page);

  await page.getByRole("textbox", { name: "Reps" }).fill("10");
  await page.getByRole("button", { name: "Set done" }).click();
  await expect(page.getByRole("list", { name: "Sets done" })).toHaveText("Set 1: 10 × 60 kg");

  await page.reload();
  await expect(page.getByText("Resume your training of \u2068Push\u2069?")).toBeVisible();
  // Offered, never opened by itself.
  await expect(page.getByRole("heading", { level: 2, name: "Bench press" })).toHaveCount(0);
  await page.getByRole("button", { name: "Resume" }).click();

  await expect(page.getByRole("heading", { level: 2, name: "Bench press" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Sets done" })).toHaveText("Set 1: 10 × 60 kg");
  // Its rest is not resumed.
  await expect(page.getByRole("timer")).toHaveCount(0);

  await finishAndSeeHistory(page);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
  await expect(page.getByText(/^Resume your training/)).toHaveCount(0);
});

test.describe("in Spanish", () => {
  test.use({ locale: "es-AR" });

  test("the rest bar fits on a small phone, with Skip rest whole", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedPush(page);
    await page.goto("/");
    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Rutinas", exact: true }).click();
    await page.getByRole("button", { name: /^\u2068Push\u2069 / }).click();
    await page.getByRole("button", { name: "Entrenar \u2068Push\u2069" }).click();
    await page.getByRole("button", { name: "Serie hecha" }).click();

    const skip = page.getByRole("button", { name: "Saltar descanso" });
    await expect(skip).toBeVisible();
    const box = await skip.boundingBox();
    expect(box && box.x + box.width).toBeLessThanOrEqual(320);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
});
