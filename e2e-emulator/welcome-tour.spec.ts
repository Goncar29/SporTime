import { expect, test } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  openTab,
  openedPage,
  signInAsNew,
  signOut,
  startButton,
  stored,
  uniqueName,
} from "./helpers";

test.beforeEach(clearEmulatorData);

test("a new account goes from sign-in, through the tour and a reload, to its first routine saved (welcome-tour S1-S4)", async ({
  page,
}) => {
  const uid = await signInAsNew(await openedPage(page), uniqueName("new"));
  const tour = page.getByRole("dialog");
  await expect(tour).toHaveAccessibleName("Welcome to SporTime");
  await expect(tour).toHaveAccessibleDescription("Step 1 of 4");
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour).toHaveAccessibleName("Timers");

  // Reloaded in the middle, it was not left: the account's date, which the kept session does not
  // have, arrives again from the provider, and the tour starts again.
  await page.reload();
  await expect(tour).toHaveAccessibleName("Welcome to SporTime");
  for (const title of ["Timers", "Routines", "History and calendar"]) {
    await tour.getByRole("button", { name: "Next" }).click();
    await expect(tour).toHaveAccessibleName(title);
  }
  await tour.getByRole("button", { name: "Create my first routine" }).click();
  await expect(tour).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "New routine" })).toBeFocused();
  await page.getByRole("textbox", { name: "Routine name" }).fill("Empuje");
  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(page.getByRole("list", { name: "Routines" }).getByRole("listitem")).toHaveCount(1);
  await eventually(async () =>
    (await stored(uid, "routines")).map(({ fields }) => fields.name?.stringValue),
  ).toEqual(["Empuje"]);

  // Seen: it does not come back, for this account or for another new one on this device.
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  await page.waitForFunction(() => window.currentUidForTest() !== null);
  await expect(tour).toHaveCount(0);
  // Signing out goes through Profile, which the tour would cover.
  await signOut(page);
  await signInAsNew(page, uniqueName("second"));
  await openTab(page, "Profile");
  await expect(page.getByRole("button", { name: "Welcome tour" })).toBeVisible();
  await expect(tour).toHaveCount(0);
});
