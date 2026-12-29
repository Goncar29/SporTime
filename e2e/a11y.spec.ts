import { expect, test, type Locator, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** The fake signed-in user's history and routines (see fakeAuthGateway and the fake stores). */
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const DAY_MS = 86_400_000;

// The phone the audit used (L16).
test.use({ viewport: { width: 390, height: 844 } });

/** Seeds the stores once per tab. */
async function seed(page: Page, entries: Record<string, unknown>) {
  await page.addInitScript((seeded) => {
    if (!sessionStorage.getItem("seeded")) {
      for (const [key, value] of Object.entries(seeded)) {
        localStorage.setItem(key, JSON.stringify(value));
      }
      sessionStorage.setItem("seeded", "true");
    }
  }, entries);
}

async function open(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
}

/**
 * Tabs onto `target` while it sits at the bottom of the window, inside it but under the tab bar,
 * where the audit found it (L16): the page is scrolled there, the focus goes to the element before
 * it with Shift+Tab, then Tab brings it back to the target.
 */
async function tabOntoBottom(page: Page, target: Locator) {
  await target.evaluate((element: HTMLElement) => {
    const { bottom } = element.getBoundingClientRect();
    window.scrollTo(0, Math.max(0, window.scrollY + bottom + 2 - window.innerHeight));
    element.focus({ preventScroll: true });
  });
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
}

/** The focused element is shown whole above the fixed tab bar (WCAG 2.4.11). */
async function expectClearOfTabBar(page: Page, target: Locator) {
  const box = await target.boundingBox();
  const bar = await page.getByRole("navigation", { name: "Sections" }).boundingBox();
  expect(box).not.toBeNull();
  expect(bar).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(bar!.y);
}

const activeTag = (page: Page) => page.evaluate(() => document.activeElement?.tagName);

test("focus reached by keyboard is never hidden under the tab bar (T9 B1)", async ({ page }) => {
  const now = Date.now();
  await seed(page, {
    [HISTORY_KEY]: Array.from({ length: 8 }, (_, index) => ({
      id: `s${index}`,
      routine: "Push",
      exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
      finishedAt: now - index * DAY_MS,
      activeMs: 1_800_000,
    })),
  });
  await open(page);

  await openTab(page, "History");
  const deletes = page.getByRole("button", { name: /^Delete session of / });
  await expect(deletes).toHaveCount(8);
  await tabOntoBottom(page, deletes.last());
  await expectClearOfTabBar(page, deletes.last());

  await openTab(page, "Profile");
  const deleteAccount = page.getByRole("button", { name: "Delete account" });
  await tabOntoBottom(page, deleteAccount);
  await expectClearOfTabBar(page, deleteAccount);
});

test("names buttons by what they show, so saying it finds them (T9 B2, B3)", async ({ page }) => {
  await seed(page, {
    [ROUTINES_KEY]: [
      {
        id: "push",
        name: "Push",
        createdAt: 1,
        stages: [{ exercises: [{ name: "Bench press", repsMin: 8 }] }],
      },
    ],
  });
  await open(page);
  /** What the button shows, as one line. */
  const shown = async (button: Locator) => (await button.innerText()).replace(/\s+/g, " ").trim();

  await openTab(page, "Profile");
  await expect(page.getByRole("button", { name: /^EN\b/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^ES\b/ })).toBeVisible();

  await page.getByRole("button", { name: "Routines", exact: true }).click();
  const summary = page.getByRole("list", { name: "Routines" }).getByRole("button").first();
  await expect(summary).toHaveAccessibleName(await shown(summary));

  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Share SporTime" }).click();
  const address = `${new URL(page.url()).origin}/`;
  const copy = page.getByRole("button", { name: /Copy$/ });
  await expect(copy).toContainText(address);
  await expect(copy).toHaveAccessibleName(await shown(copy));
});

test("keyboard focus stays on the screen when the timer or the screen changes (T9 B4)", async ({
  page,
}) => {
  await open(page);
  const heading = (name: string) => page.getByRole("heading", { level: 1, name });
  /** Presses a button with Enter, with the focus on it. */
  const press = async (button: Locator) => {
    await button.focus();
    await page.keyboard.press("Enter");
  };

  await press(page.getByRole("button", { name: /^Start/ }));
  await expect.poll(() => activeTag(page)).toBe("H1");
  await press(page.getByRole("button", { name: "Pause" }));
  await expect(page.getByRole("button", { name: "Resume" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Pause" })).toBeFocused();
  await page.keyboard.press("Enter");
  await press(page.getByRole("button", { name: "Exit" }));
  await expect(heading("Sportime")).toBeFocused();

  await openTab(page, "Profile");
  await press(page.getByRole("button", { name: "Settings" }));
  await expect(heading("Settings")).toBeFocused();
  await press(page.getByRole("button", { name: "Back", exact: true }));
  await expect(heading("Profile")).toBeFocused();
  expect(await activeTag(page)).not.toBe("BODY");
});

test("keyboard focus stays on the screen when a workout or a rest ends by itself (T9 B4)", async ({
  page,
}) => {
  await seed(page, {
    [ROUTINES_KEY]: [
      {
        id: "push",
        name: "Push",
        createdAt: 1,
        stages: [{ exercises: [{ name: "Bench press", repsMin: 8, restSeconds: 30 }] }],
      },
    ],
  });
  await page.clock.install();
  await open(page);

  // A Tabata left running with the focus on Pause, which goes away when it finishes.
  await page.getByRole("button", { name: /^Tabata/ }).click();
  await page.getByRole("button", { name: /^Start/ }).click();
  await page.getByRole("button", { name: "Pause" }).focus();
  await page.clock.runFor(240_000);
  await expect(page.getByRole("heading", { level: 1, name: "Done!" })).toBeFocused();
  expect(await activeTag(page)).not.toBe("BODY");

  // Go again still starts over, and the focus stays on the screen.
  await page.getByRole("button", { name: "Go again" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Get ready" })).toBeFocused();
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Exit" }).click();

  // A rest left running with the focus on Skip rest, which goes away when it ends.
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Routines", exact: true }).click();
  await page.getByRole("button", { name: /^\u2068Push\u2069 / }).click();
  await page.getByRole("button", { name: "Train \u2068Push\u2069" }).click();
  await page.getByRole("button", { name: "Set done" }).click();
  await page.getByRole("button", { name: "Skip rest" }).focus();
  await page.clock.runFor(31_000);
  await expect(page.getByRole("button", { name: "Skip rest" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Bench press" })).toBeFocused();
  expect(await activeTag(page)).not.toBe("BODY");
});
