import { expect, test } from "@playwright/test";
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

test("trains a routine: a set done starts its rest, and the finished session shows in History", async ({
  page,
}) => {
  await page.addInitScript(
    ({ key, routine }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify([routine]));
        sessionStorage.setItem("seeded", "true");
      }
    },
    { key: ROUTINES_KEY, routine: PUSH },
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();

  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Routines", exact: true }).click();
  await page.getByRole("button", { name: "Open \u2068Push\u2069" }).click();
  await page.getByRole("button", { name: "Train \u2068Push\u2069" }).click();

  await expect(page.getByRole("heading", { level: 2, name: "Bench press" })).toBeVisible();
  await page.getByRole("textbox", { name: "Reps" }).fill("10");
  await page.getByRole("button", { name: "Set done" }).click();
  await expect(page.getByRole("list", { name: "Sets done" })).toHaveText("Set 1: 10 × 60 kg");
  await expect(page.getByRole("timer")).toHaveText(/^01:(30|29|28)$/);
  await page.getByRole("button", { name: "Skip rest" }).click();
  await expect(page.getByRole("timer")).toHaveCount(0);

  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Push" })).toContainText(
    "1 exercise · 1 set",
  );
});
