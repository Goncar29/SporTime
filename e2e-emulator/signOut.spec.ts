import { expect, test, type Page } from "@playwright/test";
import {
  asksBeforeLeaving,
  cacheContains,
  clearEmulatorData,
  deleteAccount,
  eventually,
  finishStopwatch,
  googleButton,
  holdWrites,
  idTokenFor,
  leaveMusclesOnDevice,
  leaveWeightStepsOnDevice,
  markPage,
  musclesOnDevice,
  openTab,
  queuedWrites,
  reloaded,
  restoreNetwork,
  saveWorkout,
  savedButton,
  setWeightStep,
  signIn,
  signInAs,
  signOut,
  stallNetwork,
  startButton,
  stored,
  storedMuscles,
  storedNames,
  storedWeightSteps,
  uniqueName,
  weightStepsOnDevice,
} from "./helpers";

const openedPage = async (page: Page) => {
  await page.goto("/");
  await page.waitForFunction(() => "signInForTest" in window);
  return page;
};

const signOutButton = (page: Page) => page.getByRole("button", { name: "Sign out" });
const warning = (page: Page) => page.getByRole("alertdialog");

/** The account's outbox keys still in this browser's storage. */
const outboxKeys = (page: Page, uid: string) =>
  page.evaluate(
    (who) =>
      Object.keys(localStorage).filter(
        (key) => key.startsWith("sportime.outbox.") && key.endsWith(`.${who}`),
      ),
    uid,
  );

/** Text held anywhere on this device for the app: its Firestore cache or its own outbox. */
const deviceHolds = async (page: Page, text: string) =>
  (await cacheContains(page, text)) ||
  (await page.evaluate(
    (needle) => Object.values(localStorage).some((value) => value.includes(needle)),
    text,
  ));

const historyCount = async (uid: string) => (await stored(uid, "history")).length;

const otherTabNotice = (page: Page) => page.getByText("Signing out in another tab…");

/** Opens a second tab of the signed-in account, with a stopwatch running, to finish later. */
async function openTabWithStopwatch(page: Page) {
  const other = await page.context().newPage();
  await other.goto("/");
  await expect(startButton(other)).toBeVisible();
  await openTab(other, "Timer");
  await other.getByRole("button", { name: /^Stopwatch/ }).click();
  await startButton(other).click();
  await expect(other.getByRole("button", { name: "Finish" })).toBeVisible();
  return other;
}

/**
 * Finishes that stopwatch while the tab is blocked, as a press that lands just as another tab
 * starts signing out: the finished session is a change the tab now has to store.
 */
async function finishWhileBlocked(page: Page) {
  await expect(page.locator("[inert]").getByRole("button", { name: "Finish" })).toHaveCount(1);
  await page.getByRole("button", { name: "Finish" }).dispatchEvent("click");
  await expect(page.getByRole("button", { name: "New workout" })).toBeVisible();
}

test.beforeEach(clearEmulatorData);

test("signing out sends what is pending first, then erases the account from this device", async ({
  page,
  context,
}) => {
  const name = uniqueName("leaving");
  const uid = await signInAs(await openedPage(page), name);
  await page.evaluate(() => {
    localStorage.setItem("sportime.language", "en");
    localStorage.setItem("sportime.gymMode", "true");
  });
  await saveWorkout(page, "Kept");
  await finishStopwatch(page);
  await eventually(() => storedNames(uid)).toEqual(["Kept"]);
  await eventually(() => historyCount(uid)).toBe(1);
  // Proves the searches below can find the account's data: without this they could never fail.
  await expect.poll(() => cacheContains(page, uid)).toBe(true);

  // Slows the channel writes travel on, so this one is still pending when sign-out starts.
  await context.route(/\/Write\/channel/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    await route.fallback().catch(() => undefined);
  });
  await saveWorkout(page, "In flight");
  await openTab(page, "Saved");
  await expect(savedButton(page, "In flight")).toBeVisible();
  expect(await storedNames(uid)).toEqual(["Kept"]);

  await openTab(page, "Profile");
  await markPage(page);
  await signOutButton(page).click();
  await expect(page.getByRole("status")).toHaveText("Signing out…");
  await expect(signOutButton(page)).toBeDisabled();
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();

  expect(await storedNames(uid)).toEqual(["In flight", "Kept"]);
  expect(await historyCount(uid)).toBe(1);
  expect(await cacheContains(page, uid)).toBe(false);
  expect(await cacheContains(page, "Kept")).toBe(false);
  expect(await outboxKeys(page, uid)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("sportime.language"))).toBe("en");
  // The device's own choice, as the language (gym-mode S7).
  expect(await page.evaluate(() => localStorage.getItem("sportime.gymMode"))).toBe("true");

  await context.unroute(/\/Write\/channel/);
  await signInAs(page, name);
  await openTab(page, "Saved");
  await expect(savedButton(page, "Kept")).toBeVisible({ timeout: 30_000 });
  await expect(savedButton(page, "In flight")).toBeVisible();
  await openTab(page, "History");
  await expect(page.getByRole("listitem")).toHaveCount(1, { timeout: 30_000 });
});

/** The timers, training and rest in progress this device keeps, whose keys end with the account. */
const keptHere = (page: Page, uid: string) =>
  page.evaluate(
    (who) =>
      Object.entries(localStorage)
        .filter(([key]) => /^sportime\.(timer#|training\.|rest\.)/.test(key) && key.endsWith(who))
        .map(([key, value]) => ({ key, value: value as string })),
    uid,
  );

/** Starts a Tabata and closes the page; when it opens again, the timer ended an hour ago. */
async function closeWhileTimerEnds(page: Page, uid: string) {
  await openTab(page, "Timer");
  await page.getByRole("button", { name: /^Tabata/ }).click();
  await startButton(page).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  const [kept] = await keptHere(page, uid);
  if (!kept) throw new Error("The timer is not kept");
  await page.goto("about:blank");
  // The same as if it had started an hour and 4 minutes before.
  const run = JSON.parse(kept.value) as { session: { anchorAt: number } };
  run.session.anchorAt -= 3_840_000;
  return { key: kept.key, ended: JSON.stringify(run), endedAt: run.session.anchorAt + 240_000 };
}

test("a timer that ended while the app was closed is one session with its real time, though saved twice (gym-mode S6, D3)", async ({
  page,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("closed"));
  const { key, ended, endedAt } = await closeWhileTimerEnds(page, uid);
  const reopen = async () => {
    // As kept before the app closed: also what is left when it closes between saving and erasing.
    await page.goto("/");
    await page.evaluate(
      ([name, kept]) => {
        localStorage.setItem(name!, kept!);
      },
      [key, ended],
    );
    await page.reload();
    await expect(startButton(page)).toBeVisible({ timeout: 30_000 });
  };
  const question = page.getByRole("region", { name: /^Your Tabata finished (on .+ )?at/ });

  for (let times = 1; times <= 2; times += 1) {
    await reopen();
    await question.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("listitem")).toHaveCount(1, { timeout: 30_000 });
    await eventually(() => historyCount(uid)).toBe(1);
    await expect.poll(() => outboxKeys(page, uid)).toEqual([]);
    expect(await keptHere(page, uid)).toEqual([]);
    // Nothing was refused the second time either.
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
  const [session] = await stored(uid, "history");
  expect(session?.fields.finishedAt?.integerValue).toBe(String(endedAt));
  expect(session?.fields.activeMs?.integerValue).toBe("230000");
});

for (const [how, end] of [
  ["signing out", signOut],
  ["deleting the account", deleteAccount],
] as const) {
  test(`${how} erases every kept timer, the training and its rest from this device (gym-mode D1, D5, D11)`, async ({
    page,
  }) => {
    const uid = await signInAs(await openedPage(page), uniqueName("kept"));
    await openTab(page, "Timer");
    await page.getByRole("button", { name: /^Stopwatch/ }).click();
    await startButton(page).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await page.reload();
    // Another one, with the first still to be answered.
    await expect(startButton(page)).toBeVisible({ timeout: 30_000 });
    await startButton(page).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("region", { name: /^Resume your stopwatch\?/ })).toBeVisible({
      timeout: 30_000,
    });
    await page.evaluate((who) => {
      localStorage.setItem(`sportime.rest.${who}`, "{}");
      localStorage.setItem(`sportime.training.${who}`, "{}");
      localStorage.setItem(`sportime.timer#run.x.${who}`, "{}");
    }, uid);
    expect(await keptHere(page, uid)).toHaveLength(5);

    await end(page);

    // Only the one of another account, whose id ends the same.
    expect(await keptHere(page, uid)).toEqual([
      { key: `sportime.timer#run.x.${uid}`, value: "{}" },
    ]);
  });
}

test("a timer that runs in one tab is not offered in another until that one closes (gym-mode D6)", async ({
  page,
  context,
}) => {
  await signInAs(await openedPage(page), uniqueName("tabs"));
  await openTab(page, "Timer");
  await page.getByRole("button", { name: /^Stopwatch/ }).click();
  await startButton(page).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();

  const other = await context.newPage();
  await other.goto("/");
  await expect(startButton(other)).toBeVisible({ timeout: 30_000 });
  const offered = other.getByRole("region", { name: /^Resume your stopwatch\?/ });
  // Long enough for it to have come up.
  await other.waitForTimeout(2_000);
  await expect(offered).toHaveCount(0);
  await page.close();
  await expect(offered).toBeVisible();
});

test("nothing in progress is kept after a sign-out in another tab (gym-mode D12)", async ({
  page,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("elsewhere"));
  await page.evaluate((who) => {
    const exercises = [{ exercise: { name: "Bench press", restSeconds: 90 }, position: 1 }];
    const run = { routineId: "r1", routine: "Push", startedAt: Date.now(), exercises };
    localStorage.setItem(
      `sportime.training.${who}`,
      JSON.stringify({ ...run, current: 0, sets: [[]] }),
    );
  }, uid);
  await page.reload();
  await page.getByRole("button", { name: "Resume" }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Set done" }).click();
  expect(await keptHere(page, uid)).toHaveLength(2);
  // What the other tab leaves, before this one is told and reloads: a tab hears only of others.
  await page.evaluate((who) => {
    localStorage.setItem("sportime.signedOut", "elsewhere");
    for (const kind of ["training", "rest"]) localStorage.removeItem(`sportime.${kind}.${who}`);
  }, uid);
  await page.getByRole("button", { name: "Set done" }).click();
  await expect(page.getByRole("list", { name: "Sets done" }).getByRole("listitem")).toHaveCount(2);
  expect(await keptHere(page, uid)).toEqual([]);
});

test("signing out sends a held muscle correction first, then leaves none on this device (muscle-map D10)", async ({
  page,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("muscles"));
  expect(await leaveMusclesOnDevice(page, uid)).toHaveLength(2);
  expect(await storedMuscles(uid)).toEqual({});

  await signOut(page);

  expect(await storedMuscles(uid)).toEqual({ remo: [["upperBack"], ["biceps"]] });
  expect(await musclesOnDevice(page)).toEqual([]);
});

test("signing out sends a held weight step and a held removal first, then leaves none on this device (next-weight D9)", async ({
  page,
}) => {
  const name = uniqueName("steps");
  const uid = await signInAs(await openedPage(page), name);
  const { idToken } = await idTokenFor(name);
  await setWeightStep(idToken, uid, "press banca", 5);
  // The app reads them live, and keeps a copy here that signing out erases.
  await expect.poll(() => cacheContains(page, "weightSteps")).toBe(true);
  expect(await leaveWeightStepsOnDevice(page, uid)).toHaveLength(3);
  expect(await storedWeightSteps(uid)).toEqual({ "press banca": "5kg" });

  await signOut(page);

  expect(await storedWeightSteps(uid)).toEqual({ remo: "1.5lb" });
  expect(await weightStepsOnDevice(page)).toEqual([]);
  expect(await cacheContains(page, "weightSteps")).toBe(false);
});

test("a weight step held offline survives a reload and is sent on reconnect (next-weight D8)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("steps"));
  // The page reloads offline below, which only the service worker can serve.
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await leaveWeightStepsOnDevice(page, uid);
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  // Proves it was offline: without that this test could not fail.
  await page.waitForTimeout(2_000);
  expect(await storedWeightSteps(uid)).toEqual({});

  await context.setOffline(false);
  await eventually(() => storedWeightSteps(uid)).toEqual({ remo: "1.5lb" });
  // Only the refusal nobody has dismissed stays.
  await expect
    .poll(() => weightStepsOnDevice(page))
    .toEqual([`sportime.outbox.weightSteps.${uid}.refused`]);
});

test("offline, signing out warns, and Stay keeps the session and sends the change later", async ({
  page,
  context,
}) => {
  const uid = await signIn(page, "staying");
  await saveWorkout(page, "Online");
  await eventually(() => storedNames(uid)).toEqual(["Online"]);

  await context.setOffline(true);
  await saveWorkout(page, "Queued");
  await openTab(page, "Saved");
  await expect(savedButton(page, "Queued")).toBeVisible();

  await openTab(page, "Profile");
  await signOutButton(page).click();
  await expect(warning(page)).toBeVisible();
  await expect(warning(page).getByRole("heading")).toHaveText("Unsent changes");
  await expect(warning(page)).toHaveAccessibleDescription(
    "You have unsent changes. If you sign out now, they will be lost.",
  );
  await expect(warning(page).getByRole("button")).toHaveText(["Stay", "Sign out anyway"]);

  await warning(page).getByRole("button", { name: "Stay" }).click();
  await expect(warning(page)).toHaveCount(0);
  await expect(signOutButton(page)).toBeEnabled();
  expect(await page.evaluate(() => window.currentUidForTest())).toBe(uid);
  await openTab(page, "Saved");
  await expect(savedButton(page, "Queued")).toBeVisible();
  expect(await storedNames(uid)).toEqual(["Online"]);

  await context.setOffline(false);
  await eventually(() => storedNames(uid)).toEqual(["Online", "Queued"]);
  expect(await page.evaluate(() => window.currentUidForTest())).toBe(uid);
});

test("on a stalled network the warning comes after the time limit, in the app's language", async ({
  page,
  context,
}) => {
  const uid = await signIn(page, "stalled");
  await saveWorkout(page, "Online");
  await eventually(() => storedNames(uid)).toEqual(["Online"]);

  await stallNetwork(context);
  await saveWorkout(page, "Stalled");
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Español" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByRole("status")).toHaveText("Cerrando sesión…");

  await expect(warning(page)).toBeVisible({ timeout: 30_000 });
  await expect(warning(page)).toHaveAccessibleDescription(
    "Tienes cambios sin enviar. Si cierras sesión ahora, se perderán.",
  );
  await expect(warning(page).getByRole("button")).toHaveText(["Quedarme", "Cerrar sesión igual"]);

  await warning(page).getByRole("button", { name: "Quedarme" }).click();
  await expect(warning(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.currentUidForTest())).toBe(uid);
  await restoreNetwork(context);
  await eventually(() => storedNames(uid)).toEqual(["Online", "Stalled"]);
});

test("Sign out anyway discards the unsent changes and erases the account from this device", async ({
  page,
  context,
}) => {
  const name = uniqueName("discarding");
  const uid = await signInAs(await openedPage(page), name);
  // The page reloads offline below, which only the service worker can serve.
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await saveWorkout(page, "Synced");
  await eventually(() => storedNames(uid)).toEqual(["Synced"]);

  await context.setOffline(true);
  await saveWorkout(page, "Lost");
  await openTab(page, "Saved");
  await expect(savedButton(page, "Lost")).toBeVisible();
  await finishStopwatch(page);
  // Proves the searches below can find the unsent change: without this they could never fail.
  await expect.poll(() => deviceHolds(page, "Lost")).toBe(true);

  await openTab(page, "Profile");
  await signOutButton(page).click();
  await markPage(page);
  await warning(page).getByRole("button", { name: "Sign out anyway" }).click();
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();

  expect(await deviceHolds(page, "Lost")).toBe(false);
  expect(await cacheContains(page, uid)).toBe(false);
  expect(await outboxKeys(page, uid)).toEqual([]);

  await context.setOffline(false);
  await signInAs(page, name);
  await openTab(page, "Saved");
  await expect(savedButton(page, "Synced")).toBeVisible({ timeout: 30_000 });
  await expect(savedButton(page, "Lost")).toHaveCount(0);
  await page.waitForTimeout(3_000);
  expect(await storedNames(uid)).toEqual(["Synced"]);
  expect(await historyCount(uid)).toBe(0);
});

test("another open tab is blocked while one signs out, and usable again after Stay", async ({
  page,
  context,
}) => {
  const uid = await signIn(page, "blocked-tab");
  await saveWorkout(page, "Online");
  await eventually(() => storedNames(uid)).toEqual(["Online"]);
  const other = await context.newPage();
  await other.goto("/");
  await expect(startButton(other)).toBeVisible();

  // Something left to send on a stalled network keeps the first tab signing out until the warning.
  await stallNetwork(context);
  await saveWorkout(page, "Stalled");
  await openTab(page, "Profile");
  await signOutButton(page).click();
  await expect(page.getByText("Signing out…", { exact: true })).toBeVisible();

  const notice = other.getByText("Signing out in another tab…");
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute("role", "status");
  await expect(other.locator("[inert]").getByRole("button", { name: "Saved" })).toHaveCount(1);

  await expect(warning(page)).toBeVisible({ timeout: 30_000 });
  await warning(page).getByRole("button", { name: "Stay" }).click();
  await expect(warning(page)).toHaveCount(0);

  await expect(notice).toHaveCount(0);
  await expect(other.locator("[inert]")).toHaveCount(0);
  await openTab(other, "Saved");
  await expect(savedButton(other, "Online")).toBeVisible();
  expect(await other.evaluate(() => window.currentUidForTest())).toBe(uid);

  await restoreNetwork(context);
  await eventually(() => storedNames(uid)).toEqual(["Online", "Stalled"]);
});

test("a sign-out in another tab goes over a timer in gym mode, which is still locked after Stay (gym-mode S8)", async ({
  page,
  context,
}) => {
  const uid = await signIn(page, "gym-other-tab");
  await saveWorkout(page, "Online");
  await eventually(() => storedNames(uid)).toEqual(["Online"]);
  const other = await openTabWithStopwatch(page);
  await other.getByRole("button", { name: "Gym mode", exact: true }).click();
  const unlock = other.getByRole("button", { name: "Hold 1 s to unlock" });
  await expect(unlock).toBeVisible();

  // Something left to send on a stalled network keeps the first tab signing out until the warning.
  await stallNetwork(context);
  await saveWorkout(page, "Stalled");
  await openTab(page, "Profile");
  await signOutButton(page).click();
  const notice = otherTabNotice(other);
  await expect(notice).toBeVisible();
  // On top of it, and what is held there unlocks nothing.
  const box = (await notice.boundingBox())!;
  await other.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const onTop = await notice.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
  expect(onTop).toBe(true);
  await other.mouse.down();
  await other.waitForTimeout(1_300);
  await other.mouse.up();

  await expect(warning(page)).toBeVisible({ timeout: 30_000 });
  await warning(page).getByRole("button", { name: "Stay" }).click();
  await expect(notice).toHaveCount(0);
  await expect(unlock).toBeVisible();
  const { width, height } = other.viewportSize()!;
  await other.mouse.move(width / 2, height / 2);
  await other.mouse.down();
  await expect(other.getByRole("button", { name: "Finish" })).toBeVisible();
  await other.mouse.up();

  await restoreNetwork(context);
  await eventually(() => storedNames(uid)).toEqual(["Online", "Stalled"]);
});

test("a change made in another tab while one signs out is saved when that tab stays", async ({
  page,
  context,
}) => {
  const uid = await signIn(page, "stay-other-change");
  await saveWorkout(page, "Online");
  await eventually(() => storedNames(uid)).toEqual(["Online"]);
  const other = await openTabWithStopwatch(page);

  // Something left to send on a stalled network keeps this tab signing out until the warning.
  await stallNetwork(context);
  await saveWorkout(page, "Stalled");
  await openTab(page, "Profile");
  await signOutButton(page).click();
  await expect(otherTabNotice(other)).toBeVisible();

  await finishWhileBlocked(other);
  // It waits for the sign-out, only in that tab's memory, so leaving the tab would ask first.
  await expect.poll(() => asksBeforeLeaving(other)).toBe(true);
  expect(await historyCount(uid)).toBe(0);

  await expect(warning(page)).toBeVisible({ timeout: 30_000 });
  // The account stayed signed in, so the change was stored, and nothing is left to lose.
  await expect.poll(() => asksBeforeLeaving(other)).toBe(false);
  await warning(page).getByRole("button", { name: "Stay" }).click();
  await expect(otherTabNotice(other)).toHaveCount(0);
  await expect(other.getByRole("alert")).toHaveCount(0);

  await restoreNetwork(context);
  await eventually(() => historyCount(uid)).toBe(1);
  await eventually(() => storedNames(uid)).toEqual(["Online", "Stalled"]);
  expect(await other.evaluate(() => window.currentUidForTest())).toBe(uid);
  expect(await page.evaluate(() => window.currentUidForTest())).toBe(uid);
  await other.getByRole("button", { name: "New workout" }).click();
  await openTab(other, "History");
  await expect(other.getByRole("listitem")).toHaveCount(1);
});

test("a change made in another tab while one signs out is refused, with a message, when it signs out", async ({
  page,
  context,
}) => {
  const uid = await signIn(page, "refused-other-change");
  await saveWorkout(page, "Online");
  await eventually(() => storedNames(uid)).toEqual(["Online"]);
  const other = await openTabWithStopwatch(page);

  // This tab's own change waits for the server until the test lets it through.
  const writes = await holdWrites(context);
  await saveWorkout(page, "Sent late");
  // Proves the check of the device below can fail: the held write is queued there now.
  await expect.poll(() => queuedWrites(page)).toBeGreaterThan(0);
  await openTab(page, "Profile");
  await markPage(page);
  await markPage(other);
  await signOutButton(page).click();
  await expect(otherTabNotice(other)).toBeVisible();

  await finishWhileBlocked(other);
  await expect.poll(() => asksBeforeLeaving(other)).toBe(true);

  // The lost-change alert shows for only 4 s before the other tab reloads, so it is watched from
  // now on, not after this tab's own reload, which takes longer under memory pressure (L17).
  const lost = expect(
    other.getByRole("alert").filter({ hasText: "Couldn't save: you signed out in another tab." }),
  ).toBeVisible({ timeout: 30_000 });
  // Everything this tab had reaches the server, so it signs out while that change still waits.
  await writes.release();
  await lost;
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();

  // The app's own reload to the sign-in screen never asks.
  expect(await asksBeforeLeaving(other)).toBe(false);
  await reloaded(other);
  await expect(googleButton(other)).toBeVisible();

  expect(await storedNames(uid)).toEqual(["Online", "Sent late"]);
  await other.waitForTimeout(3_000);
  expect(await historyCount(uid)).toBe(0);
  expect(await outboxKeys(other, uid)).toEqual([]);
  expect(await queuedWrites(other)).toBe(0);
});

test("another open tab reloads to the sign-in screen when the account signs out", async ({
  page,
  context,
}) => {
  await signIn(page, "two-tabs");
  const other = await context.newPage();
  await other.goto("/");
  await expect(startButton(other)).toBeVisible();
  await markPage(other);

  await signOut(page);
  await reloaded(other);
  await expect(googleButton(other)).toBeVisible();
  await expect(other.getByRole("alert")).toHaveCount(0);
});
