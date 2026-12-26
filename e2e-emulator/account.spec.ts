import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";
import {
  accountExists,
  cacheContains,
  markPage,
  reloaded,
  clearEmulatorData,
  eventually,
  finishStopwatch,
  googleButton,
  idTokenFor,
  leaveMusclesOnDevice,
  leaveWeightStepsOnDevice,
  musclesOnDevice,
  openBody,
  openTab,
  saveBodyDay,
  saveWorkout,
  savedButton,
  setMuscles,
  setWeightStep,
  signIn,
  signInAs,
  signOut,
  startButton,
  stored,
  storedBody,
  storedMuscles,
  storedNames,
  storedWeightSteps,
  uniqueName,
  weightStepsOnDevice,
} from "./helpers";

const deleteLink = (page: Page) => page.getByRole("button", { name: "Delete account" });
const confirmButton = (page: Page) => page.getByRole("button", { name: "Delete my account" });
const openDeleteDialog = async (page: Page) => {
  await openTab(page, "Profile");
  await deleteLink(page).click();
};
/** Accepts the dialog, opening it first when a failure or a return already closed it. */
async function acceptDeletion(page: Page) {
  if (!(await confirmButton(page).isVisible())) await openDeleteDialog(page);
  await confirmButton(page).click();
}

/** Holds requests until released, with `navigator.onLine` still true. */
function holdRequests(context: BrowserContext, pattern: RegExp) {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = context.route(pattern, async (route) => {
    await released;
    await route.fallback().catch(() => undefined);
  });
  return {
    ready,
    release: () => {
      release();
    },
  };
}

const markSignInAsOld = (page: Page) =>
  page.evaluate(() => {
    localStorage.setItem("sportime.test.staleSignIn", "true");
  });
const markSignInAsRecent = (page: Page) =>
  page.evaluate(() => {
    localStorage.removeItem("sportime.test.staleSignIn");
  });

async function pickAccount(popup: Page, email: string) {
  await popup.waitForLoadState();
  await popup.locator(".js-reuse-account", { hasText: email }).first().click();
}

const openedPage = async (page: Page) => {
  await page.goto("/");
  await page.waitForFunction(() => "signInForTest" in window);
  return page;
};

test.beforeEach(clearEmulatorData);

test("deleting removes everything the account held, and nobody else's data", async ({ page }) => {
  const other = await signIn(page, "other");
  await saveWorkout(page, "Not yours");
  await eventually(() => storedNames(other)).toEqual(["Not yours"]);
  await openBody(page, "en");
  await saveBodyDay(page, "2025-03-01", { "Weight (kg)": "60" });
  await eventually(async () => (await storedBody(other)).length).toBe(1);
  await signOut(page);

  const name = uniqueName("leaving");
  const uid = await signInAs(page, name);
  expect(await accountExists(uid)).toBe(true);
  await saveWorkout(page, "Synced");
  await finishStopwatch(page);
  await eventually(() => storedNames(uid)).toEqual(["Synced"]);
  await openBody(page, "en");
  await saveBodyDay(page, "2025-03-01", { "Weight (kg)": "80", "Waist (cm)": "81" });
  await saveBodyDay(page, "2025-03-02", { "Thigh (cm)": "58" });
  await eventually(async () => (await storedBody(uid)).length).toBe(2);
  // Proves the search below can find something: without this it could never fail.
  await expect.poll(() => cacheContains(page, "Synced")).toBe(true);
  await expect.poll(() => cacheContains(page, uid)).toBe(true);

  await openDeleteDialog(page);
  await markPage(page);
  await acceptDeletion(page);
  // The page reloads once this device's cache is cleared, after sign-in already shows.
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });

  expect(await storedNames(uid)).toEqual([]);
  expect(await stored(uid, "history")).toEqual([]);
  expect(await stored(uid, "bodyLog")).toEqual([]);
  expect(await accountExists(uid)).toBe(false);
  expect(await storedNames(other)).toEqual(["Not yours"]);
  expect(await storedBody(other)).toHaveLength(1);
  await expect.poll(() => cacheContains(page, "Synced")).toBe(false);
  // Not even the markers Firestore keeps for deleted or missing documents, whose paths name the
  // account: its documents, and the find-by-email entry erasing looks up (L30).
  await expect.poll(() => cacheContains(page, uid)).toBe(false);
  await expect.poll(() => cacheContains(page, `${name}@example.com`.toLowerCase())).toBe(false);
  const leftovers = await page.evaluate(() =>
    Object.keys(localStorage).filter(
      (key) => key.startsWith("sportime.outbox") || key === "sportime.session",
    ),
  );
  expect(leftovers).toEqual([]);
});

test("deleting removes the muscles set for exercises, sent or not, and nobody else's (muscle-map D10)", async ({
  page,
}) => {
  const other = await signInAs(await openedPage(page), uniqueName("other"));
  await setMuscles("owner", other, "press banca", ["deltoids"]);
  await signOut(page);
  const name = uniqueName("leaving");
  const uid = await signInAs(page, name);
  const owner = await idTokenFor(name);
  expect(owner.uid).toBe(uid);
  // Through the rules, as the app writes them.
  await setMuscles(owner.idToken, uid, "press banca", ["chest"], ["triceps"]);
  await setMuscles(owner.idToken, uid, "jalon al pecho", ["upperBack"]);
  expect(await storedMuscles(uid)).toEqual({
    "press banca": [["chest"], ["triceps"]],
    "jalon al pecho": [["upperBack"], []],
  });
  expect(await leaveMusclesOnDevice(page, uid)).toHaveLength(2);

  await openDeleteDialog(page);
  await markPage(page);
  await acceptDeletion(page);
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });

  expect(await accountExists(uid)).toBe(false);
  expect(await musclesOnDevice(page)).toEqual([]);
  expect(await stored(uid, "exerciseMuscles")).toEqual([]);
  expect(await storedMuscles(other)).toEqual({ "press banca": [["deltoids"], []] });
  // Nothing held here recreates one later.
  await page.waitForTimeout(3_000);
  expect(await stored(uid, "exerciseMuscles")).toEqual([]);
});

test("deleting removes the weight steps, sent or not, and nobody else's (next-weight D9)", async ({
  page,
}) => {
  const other = await signInAs(await openedPage(page), uniqueName("other"));
  await setWeightStep("owner", other, "press banca", 5);
  await signOut(page);
  const name = uniqueName("leaving");
  const uid = await signInAs(page, name);
  const { idToken } = await idTokenFor(name);
  // Through the rules, as the app writes them.
  await setWeightStep(idToken, uid, "press banca", 2.5);
  await setWeightStep(idToken, uid, "sentadilla", 10, "lb");
  expect(await storedWeightSteps(uid)).toEqual({ "press banca": "2.5kg", sentadilla: "10lb" });
  expect(await leaveWeightStepsOnDevice(page, uid)).toHaveLength(3);

  await openDeleteDialog(page);
  await markPage(page);
  await acceptDeletion(page);
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });

  expect(await accountExists(uid)).toBe(false);
  expect(await weightStepsOnDevice(page)).toEqual([]);
  expect(await stored(uid, "weightSteps")).toEqual([]);
  expect(await storedWeightSteps(other)).toEqual({ "press banca": "5kg" });
  // Nothing held here recreates one later.
  await page.waitForTimeout(3_000);
  expect(await stored(uid, "weightSteps")).toEqual([]);
});

test("deleting more than one batch of documents leaves nothing", async ({ page }) => {
  test.setTimeout(180_000);
  const uid = await signIn(page, "big");
  for (let start = 0; start < 850; start += 300) {
    const writes = Array.from({ length: Math.min(300, 850 - start) }, (_, index) => ({
      update: {
        name: `projects/demo-sportime/databases/(default)/documents/users/${uid}/workouts/w${start + index}`,
        fields: { name: { stringValue: "Seed" } },
      },
    }));
    const seeded = await fetch(
      "http://127.0.0.1:8080/v1/projects/demo-sportime/databases/(default)/documents:commit",
      {
        method: "POST",
        headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
        body: JSON.stringify({ writes }),
      },
    );
    if (!seeded.ok) throw new Error(await seeded.text());
  }
  expect((await stored(uid, "workouts")).length).toBeGreaterThan(0);

  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 120_000 });
  expect(await stored(uid, "workouts")).toEqual([]);
  expect(await accountExists(uid)).toBe(false);
});

test("deletion needs a connection and touches nothing without one", async ({ page, context }) => {
  const uid = await signIn(page, "offline");
  await saveWorkout(page, "Synced");
  await eventually(() => storedNames(uid)).toEqual(["Synced"]);
  await context.setOffline(true);
  await saveWorkout(page, "Queued");
  await openTab(page, "Saved");
  await expect(savedButton(page, "Queued")).toBeVisible();

  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(page.getByRole("alert")).toContainText("connection", { timeout: 5_000 });
  expect(await storedNames(uid)).toEqual(["Synced"]);
  expect(await accountExists(uid)).toBe(true);

  await context.setOffline(false);
  await acceptDeletion(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3_000);
  expect(await storedNames(uid)).toEqual([]);
});

test("a write still on its way when deletion starts is not left behind", async ({
  page,
  context,
}) => {
  const uid = await signIn(page, "leaving");
  await saveWorkout(page, "First");
  await eventually(() => storedNames(uid)).toEqual(["First"]);

  // Holds only the channel writes travel on, so listing documents still answers at once.
  await context.route(/\/Write\/channel/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.fallback();
  });
  await saveWorkout(page, "Still on its way");
  await openTab(page, "Saved");
  await expect(savedButton(page, "Still on its way")).toBeVisible();
  // Proves the hold works: without it this test could not fail.
  expect(await storedNames(uid)).toEqual(["First"]);
  await openDeleteDialog(page);
  await acceptDeletion(page);

  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(5_000);
  expect(await storedNames(uid)).toEqual([]);
  expect(await accountExists(uid)).toBe(false);
});

test("after a reported failure, nothing the user saves later gets deleted", async ({
  page,
  context,
}) => {
  test.setTimeout(200_000);
  const uid = await signIn(page, "keeping");
  await saveWorkout(page, "Before");
  await eventually(() => storedNames(uid)).toEqual(["Before"]);

  const hold = holdRequests(context, /\/Write\/channel/);
  await hold.ready;
  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("alert")).toContainText("may still exist");
  expect(await accountExists(uid)).toBe(true);

  await saveWorkout(page, "After keeping");
  hold.release();
  await context.unroute(/\/Write\/channel/);

  await eventually(async () => await storedNames(uid)).toContain("After keeping");
  await page.waitForTimeout(10_000);
  expect(await storedNames(uid)).toContain("After keeping");
  expect(await accountExists(uid)).toBe(true);
});

test("another open tab keeps working after an account is deleted", async ({ page, context }) => {
  await signIn(page, "leaving");
  const other = await context.newPage();
  await other.goto("/");
  await expect(startButton(other)).toBeVisible();

  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
  await expect(googleButton(other)).toBeVisible({ timeout: 30_000 });

  const uid = await signInAs(other, uniqueName("next"));
  await saveWorkout(other, "From the other tab");
  await finishStopwatch(other);
  await eventually(() => storedNames(uid)).toEqual(["From the other tab"]);
  await eventually(async () => (await stored(uid, "history")).length).toBe(1);
});

test("another open tab is held while the account is deleted, and nothing it saves is left behind", async ({
  page,
  context,
}) => {
  const uid = await signIn(page, "leaving");
  await saveWorkout(page, "First");
  await eventually(() => storedNames(uid)).toEqual(["First"]);
  const other = await context.newPage();
  await other.goto("/");
  await expect(startButton(other)).toBeVisible();

  // Holds the deletes, so the deletion stays between erasing and removing the account.
  const hold = holdRequests(context, /\/Write\/channel/);
  await hold.ready;
  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(page.getByText("Deleting…")).toBeVisible();
  await expect(other.getByText("Deleting the account in another tab…")).toBeVisible({
    timeout: 30_000,
  });

  hold.release();
  await context.unroute(/\/Write\/channel/);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
  await expect(googleButton(other)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3_000);
  expect(await accountExists(uid)).toBe(false);
  expect(await storedNames(uid)).toEqual([]);
  expect(await stored(uid, "history")).toEqual([]);
  const leftovers = await other.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith("sportime.outbox")),
  );
  expect(leftovers).toEqual([]);
});

test("a removal refused for an old sign-in asks again, then finishes", async ({ page }) => {
  const who = uniqueName("tooold");
  const uid = await signInAs(await openedPage(page), who);
  await saveWorkout(page, "W");
  await eventually(() => storedNames(uid)).toEqual(["W"]);
  let refusals = 1;
  await page.route(/accounts:delete/, async (route) => {
    if (refusals-- > 0) {
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: 400, message: "CREDENTIAL_TOO_OLD_LOGIN_AGAIN" } }),
      });
    } else {
      await route.fallback();
    }
  });

  await openDeleteDialog(page);
  const [popup] = await Promise.all([page.waitForEvent("popup"), acceptDeletion(page)]);
  await pickAccount(popup, `${who}@example.com`);

  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
  expect(await accountExists(uid)).toBe(false);
});

test("a lost answer is never reported as 'your account is still here'", async ({ page }) => {
  const uid = await signIn(page, "lost");
  await saveWorkout(page, "W");
  await eventually(() => storedNames(uid)).toEqual(["W"]);
  await page.route(/accounts:delete/, async (route) => {
    await route.fetch();
    await route.abort("connectionreset");
  });

  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 40_000 });
  expect(await accountExists(uid)).toBe(false);
  await expect(page.getByRole("alert")).toContainText("may still exist");
  await expect(page.getByRole("alert")).not.toContainText("is still here");

  await page.unroute(/accounts:delete/);
  await saveWorkout(page, "Saved in between");
  await eventually(() => storedNames(uid)).toContain("Saved in between");

  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 30_000 });
  // The provider's answer for a removed account is the same as for an expired session.
  await expect(page.getByRole("alert")).toContainText("session ended");
  expect(await storedNames(uid)).toEqual([]);
  await expect.poll(() => cacheContains(page, "Saved in between")).toBe(false);
  await expect.poll(() => cacheContains(page, '"W"')).toBe(false);
});

const failRemovalBeforeItArrives = (page: Page) =>
  page.route(/accounts:delete/, (route) => route.abort("connectionreset"));

test("a failed removal never reaching the server does not skip the confirmation later", async ({
  page,
}) => {
  const who = uniqueName("alive");
  const uid = await signInAs(await openedPage(page), who);
  await failRemovalBeforeItArrives(page);
  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 40_000 });
  expect(await accountExists(uid)).toBe(true);
  await page.unroute(/accounts:delete/);

  await saveWorkout(page, "Made later");
  await eventually(() => storedNames(uid)).toEqual(["Made later"]);
  await markSignInAsOld(page);
  await openDeleteDialog(page);
  const [popup] = await Promise.all([page.waitForEvent("popup"), acceptDeletion(page)]);
  await popup.waitForLoadState();
  expect(await storedNames(uid)).toEqual(["Made later"]);
  await popup.close();
  await expect(deleteLink(page)).toBeEnabled({ timeout: 30_000 });
  expect(await storedNames(uid)).toEqual(["Made later"]);
  expect(await accountExists(uid)).toBe(true);
});

for (const answer of ["TOKEN_EXPIRED", "INVALID_ID_TOKEN"]) {
  test(`${answer} after a failed removal never reads as a finished deletion`, async ({ page }) => {
    const uid = await signInAs(await openedPage(page), uniqueName("alive"));
    await failRemovalBeforeItArrives(page);
    await openDeleteDialog(page);
    await acceptDeletion(page);
    await expect(page.getByRole("alert")).toBeVisible({ timeout: 40_000 });
    await page.unroute(/accounts:delete/);

    await page.route(/accounts:delete/, (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: 400, message: answer } }),
      }),
    );
    await acceptDeletion(page);
    await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("alert")).toContainText("session ended");
    expect(await accountExists(uid)).toBe(true);
  });
}

test("a retry skips asking the provider only while the sign-in is provably recent", async ({
  page,
}) => {
  // Real time cannot pass in a test, and the stale sign-in flag returns before this logic.
  await page.addInitScript(() => {
    const real = performance.now.bind(performance);
    const shifted = window as unknown as { clockShift: number };
    shifted.clockShift = 0;
    performance.now = () => real() + shifted.clockShift;
  });
  await signInAs(await openedPage(page), uniqueName("window"));
  let refreshes = 0;
  await page.route(/securetoken\.googleapis\.com/, (route) => {
    refreshes++;
    return route.fallback();
  });
  await failRemovalBeforeItArrives(page);
  await openDeleteDialog(page);
  await acceptDeletion(page);
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 40_000 });
  expect(refreshes).toBe(1);

  await acceptDeletion(page);
  await expect(deleteLink(page)).toBeEnabled({ timeout: 40_000 });
  expect(refreshes).toBe(1);

  await page.evaluate(() => {
    (window as unknown as { clockShift: number }).clockShift = 5 * 60 * 1_000;
  });
  await acceptDeletion(page);
  await expect(deleteLink(page)).toBeEnabled({ timeout: 40_000 });
  expect(refreshes).toBe(2);
});

const refuseRemovalAsStale = (page: Page) =>
  page.route(/accounts:delete/, (route) =>
    route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: 400, message: "CREDENTIAL_TOO_OLD_LOGIN_AGAIN" } }),
    }),
  );

test("an unfinished confirmation after erasing says the data is gone and the account is not", async ({
  page,
}) => {
  const stranger = uniqueName("stranger");
  await signInAs(await openedPage(page), stranger);
  await signOut(page);
  const who = uniqueName("halfway");
  const uid = await signInAs(page, who);
  await saveWorkout(page, "W");
  await eventually(() => storedNames(uid)).toEqual(["W"]);
  await refuseRemovalAsStale(page);
  await openDeleteDialog(page);

  // Cancelled.
  let [popup] = await Promise.all([page.waitForEvent("popup"), acceptDeletion(page)]);
  await popup.waitForLoadState();
  await popup.close();
  await expect(page.getByRole("alert")).toContainText("already erased", { timeout: 30_000 });
  expect(await storedNames(uid)).toEqual([]);
  expect(await accountExists(uid)).toBe(true);

  // Wrong account.
  [popup] = await Promise.all([page.waitForEvent("popup"), acceptDeletion(page)]);
  await pickAccount(popup, `${stranger}@example.com`);
  await expect(page.getByRole("alert")).toContainText("already erased", { timeout: 30_000 });
  await expect(page.getByRole("alert")).toContainText("same Google account");
  expect(await accountExists(uid)).toBe(true);

  // Cancelling the check that comes first on a retry must not hide what already happened.
  await markSignInAsOld(page);
  [popup] = await Promise.all([page.waitForEvent("popup"), acceptDeletion(page)]);
  await popup.waitForLoadState();
  await popup.close();
  await expect(deleteLink(page)).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByRole("alert")).toContainText("already erased");

  await markSignInAsRecent(page);
  await page.unroute(/accounts:delete/);
  await acceptDeletion(page);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
  expect(await accountExists(uid)).toBe(false);
});

for (const answer of ["TOKEN_EXPIRED", "INVALID_ID_TOKEN"]) {
  const refuse = (route: Route) =>
    route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: 400, message: answer } }),
    });

  test(`${answer} when removing never reads as a finished deletion`, async ({ page }) => {
    const who = uniqueName("expired");
    const uid = await signInAs(await openedPage(page), who);
    await saveWorkout(page, "W");
    await eventually(() => storedNames(uid)).toEqual(["W"]);
    await page.route(/accounts:delete/, refuse);

    await openDeleteDialog(page);
    await acceptDeletion(page);

    await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("alert")).toContainText("session ended");
    expect(await accountExists(uid)).toBe(true);

    await page.unroute(/accounts:delete/);
    await signInAs(page, who);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await openDeleteDialog(page);
    await acceptDeletion(page);
    await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await accountExists(uid)).toBe(false);
  });

  test(`${answer} when checking the sign-in erases nothing and says so`, async ({ page }) => {
    const who = uniqueName("expired");
    const uid = await signInAs(await openedPage(page), who);
    await saveWorkout(page, "W");
    await eventually(() => storedNames(uid)).toEqual(["W"]);
    await page.route(/securetoken\.googleapis\.com/, refuse);

    await openDeleteDialog(page);
    await acceptDeletion(page);

    await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("alert")).toContainText("session ended");
    expect(await accountExists(uid)).toBe(true);
    expect(await storedNames(uid)).toEqual(["W"]);
  });
}

test("an old sign-in is confirmed first: cancelling or the wrong account delete nothing", async ({
  page,
}) => {
  const stranger = uniqueName("stranger");
  await signInAs(await openedPage(page), stranger);
  await signOut(page);
  const who = uniqueName("old");
  const uid = await signInAs(page, who);
  await saveWorkout(page, "W");
  await eventually(() => storedNames(uid)).toEqual(["W"]);
  await markSignInAsOld(page);
  await openDeleteDialog(page);

  let [popup] = await Promise.all([page.waitForEvent("popup"), acceptDeletion(page)]);
  await popup.waitForLoadState();
  await popup.close();
  await expect(deleteLink(page)).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await storedNames(uid)).toEqual(["W"]);

  [popup] = await Promise.all([page.waitForEvent("popup"), acceptDeletion(page)]);
  await pickAccount(popup, `${stranger}@example.com`);
  await expect(page.getByRole("alert")).toContainText("same Google account", { timeout: 30_000 });
  await expect(page.getByRole("alert")).not.toContainText("may already be gone");
  expect(await storedNames(uid)).toEqual(["W"]);
  expect(await accountExists(uid)).toBe(true);

  [popup] = await Promise.all([page.waitForEvent("popup"), acceptDeletion(page)]);
  await pickAccount(popup, `${who}@example.com`);
  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
  expect(await storedNames(uid)).toEqual([]);
  expect(await accountExists(uid)).toBe(false);
});

async function startRedirectDeletion(page: Page) {
  const who = uniqueName("redirect");
  const uid = await signInAs(await openedPage(page), who);
  await saveWorkout(page, "W");
  await eventually(() => storedNames(uid)).toEqual(["W"]);
  await markSignInAsOld(page);
  // A blocked popup falls back to a redirect, the route phones and installed apps use.
  await page.evaluate(() => {
    window.open = () => null;
  });
  await acceptDeletion(page);
  await page.waitForURL(/emulator\/auth\/handler/, { timeout: 30_000 });
  return { who, uid };
}

test("after Google re-confirms through a redirect, the deletion finishes by itself", async ({
  page,
}) => {
  const { who, uid } = await startRedirectDeletion(page);
  // Google just re-confirmed, so the sign-in is recent before the app loads and resumes.
  await page.addInitScript(() => {
    localStorage.removeItem("sportime.test.staleSignIn");
  });
  await page
    .locator(".js-reuse-account", { hasText: `${who}@example.com` })
    .first()
    .click();

  await expect(googleButton(page)).toBeVisible({ timeout: 60_000 });
  await eventually(() => accountExists(uid)).toBe(false);
  expect(await storedNames(uid)).toEqual([]);
});

test("coming back from Google without choosing deletes nothing, then or later", async ({
  page,
}) => {
  const { uid } = await startRedirectDeletion(page);
  await page.goBack();

  await expect(startButton(page)).toBeVisible({ timeout: 60_000 });
  await page.reload();
  await expect(startButton(page)).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3_000);
  expect(await accountExists(uid)).toBe(true);
  expect(await storedNames(uid)).toEqual(["W"]);
  await openTab(page, "Profile");
  await expect(deleteLink(page)).toBeEnabled();
});
