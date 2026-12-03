import { expect, test } from "@playwright/test";
import { openTab } from "./helpers";

/** The fake signed-in user's routines (see fakeAuthGateway and fakeRoutineLibrary). */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Bench press", repsMin: 8 }] }],
};

test("duplicates a routine as a new one, and suggests the exercise names already used (T5, T6)", async ({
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
  await page.getByRole("button", { name: "Duplicate \u2068Push\u2069" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "New routine" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Routine name" })).toHaveValue("Push (copy)");

  // The exercise name offers the names already used, from a list the browser shows.
  await page.getByRole("button", { name: "Add stage" }).click();
  const names = page.getByRole("combobox", { name: "Exercise name" });
  await expect(names).toHaveCount(2);
  const listId = await names.last().getAttribute("list");
  expect(listId).toBeTruthy();
  await expect(page.locator(`datalist[id="${listId}"] option`)).toHaveAttribute(
    "value",
    "Bench press",
  );

  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Routines" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open \u2068Push (copy)\u2069" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open \u2068Push\u2069" })).toBeVisible();
});
