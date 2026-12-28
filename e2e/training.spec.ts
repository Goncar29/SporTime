import { expect, test, type Page } from "@playwright/test";
import { openProgress, openTab } from "./helpers";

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

test("shows the record to beat, celebrates a heavier set and lists the record in History (personal records T4, S1-S4)", async ({
  page,
}) => {
  await seedPush(page);
  const record = page.getByText(/^Record: /);
  const celebration = page.getByRole("status").filter({ hasText: "New record!" });
  const finish = async () => {
    await page.getByRole("button", { name: "Finish" }).click();
    await page
      .getByRole("alertdialog", { name: "Finish this training?" })
      .getByRole("button", { name: "Finish" })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
  };

  // The first time: nothing to beat, nothing celebrated.
  await trainPush(page);
  await expect(record).toHaveCount(0);
  await page.getByRole("textbox", { name: "Reps" }).fill("10");
  await page.getByRole("textbox", { name: "Weight", exact: true }).fill("60");
  await page.getByRole("button", { name: "Set done" }).click();
  await expect(page.getByRole("list", { name: "Sets done" })).toHaveText("Set 1: 10 × 60 kg");
  await expect(celebration).toHaveCount(0);
  await finish();

  // Again, heavier: the record to beat shows before the set, and the set beats it.
  await trainPush(page);
  await expect(record).toHaveText("Record: 60 kg · est. 1RM 80 kg");
  await page.getByRole("textbox", { name: "Reps" }).fill("10");
  await page.getByRole("textbox", { name: "Weight", exact: true }).fill("70");
  await page.getByRole("button", { name: "Set done" }).click();
  await expect(celebration).toHaveText("New record! Heaviest: 70 kg · Estimated 1RM: 93.3 kg");
  await expect(celebration).toBeVisible();
  await finish();

  await openProgress(page);
  const records = page.getByRole("region", { name: "Personal records" });
  await expect(records.getByRole("listitem")).toHaveText([
    /Bench press\s*Heaviest: 70 kg · Estimated 1RM: 93\.3 kg/,
  ]);
  // Every session was loaded, so no cut-off note.
  await expect(records.getByText(/last 100/)).toHaveCount(0);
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
  // Its rest goes on where it should be (gym-mode D5).
  await expect(page.getByRole("timer", { name: "Resting" })).toHaveText(/^01:(2|1)\d$/);
  await page.getByRole("button", { name: "Skip rest" }).click();
  await expect(page.getByRole("timer")).toHaveCount(0);

  await finishAndSeeHistory(page);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
  await expect(page.getByText(/^Resume your training/)).toHaveCount(0);
});

test("a rest that ended while the page was closed is not shown again (gym-mode D5)", async ({
  page,
}) => {
  await page.clock.install();
  await seedPush(page);
  await trainPush(page);
  await page.getByRole("button", { name: "Set done" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.goto("about:blank");
  await page.clock.fastForward(100_000);
  await page.goto("/");
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("list", { name: "Sets done" })).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.getByText("Rest over")).toHaveCount(0);
});

test.describe("in Spanish", () => {
  test.use({ locale: "es-AR" });

  for (const width of [320, 360, 390]) {
    test(`the rest bar keeps Skip rest whole, beside the clock, ${width} px wide`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 });
      await seedPush(page);
      await page.goto("/");
      await openTab(page, "Perfil");
      await page.getByRole("button", { name: "Rutinas", exact: true }).click();
      await page.getByRole("button", { name: /^⁨Push⁩ / }).click();
      await page.getByRole("button", { name: "Entrenar ⁨Push⁩" }).click();
      await page.getByRole("button", { name: "Serie hecha" }).click();

      const skip = await page.getByRole("button", { name: "Saltar descanso" }).boundingBox();
      const clock = await page.getByRole("timer").boundingBox();
      if (!skip || !clock) throw new Error("The rest bar is not shown");
      expect(skip.x + skip.width).toBeLessThanOrEqual(width);
      // On the same line: the button starts after the clock and overlaps its height.
      expect(skip.x).toBeGreaterThanOrEqual(clock.x + clock.width);
      expect(skip.y).toBeLessThan(clock.y + clock.height);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    });
  }
});
