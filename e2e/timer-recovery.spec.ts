import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** Where the fake signed-in user's timer in progress is kept (see fakeAuthGateway). */
const KEY = "sportime.timer.e2e-user";
const kept = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);

/** A Wednesday, on the device's clock. */
const at = (time: string) => new Date(`2026-06-10T${time}`);

async function startTimer(page: Page, mode: RegExp, start = /^Start/) {
  await page.goto("/");
  await page.getByRole("button", { name: mode }).click();
  await page.getByRole("button", { name: start }).click();
}
const sessions = (page: Page) => page.getByRole("main").getByRole("listitem");
const phase = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });

test("a running timer comes back where it should be after the page is closed (gym-mode S4, S10)", async ({
  page,
}) => {
  await page.clock.install({ time: at("18:38:00") });
  await startTimer(page, /^Tabata/);
  await page.clock.fastForward(31_000);
  await page.reload();

  const offer = page.getByRole("region", { name: /^Resume your Tabata\? It is at 00:2\d\.$/ });
  await expect(offer).toBeVisible();
  // Offered, never opened by itself.
  await expect(page.getByRole("timer")).toHaveCount(0);
  await offer.getByRole("button", { name: "Resume" }).click();
  await expect(phase(page, "Rest")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText(/^00:0\d$/);
  await expect(offer).toHaveCount(0);

  // It goes on and is recorded as always, once.
  await page.clock.runFor(215_000);
  await expect(page.getByRole("region", { name: "Workout complete" })).toContainText("03:50");
  expect(await kept(page)).toBeNull();
  await page.getByRole("button", { name: "New workout" }).click();
  await openTab(page, "History");
  await expect(sessions(page)).toHaveCount(1);
});

test("a paused timer stays paused while the page is closed", async ({ page }) => {
  await page.clock.install({ time: at("18:38:00") });
  await startTimer(page, /^Stopwatch/);
  await page.clock.fastForward(65_000);
  await page.getByRole("button", { name: "Pause" }).click();
  const time = await page.getByRole("timer").textContent();
  await page.clock.fastForward("02:00:00");
  await page.reload();
  await expect(page.getByText(`Resume your stopwatch? It is paused at ${time}.`)).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(phase(page, "Paused")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText(time!);
});

test("one that ended while closed is asked about, and saved once with its real time (gym-mode S6)", async ({
  page,
}) => {
  await page.clock.install({ time: at("18:38:00") });
  await startTimer(page, /^Tabata/);
  // Closed, not only out of sight, while it ends.
  await page.goto("about:blank");
  await page.clock.fastForward("01:20:00");
  await page.goto("/");

  const question = page.getByRole("region", {
    name: /^Your Tabata finished at 6:42\sPM\. Save it to your history\?$/,
  });
  await expect(question).toBeVisible();
  // With the keyboard alone.
  await question.getByRole("button", { name: "Don't save" }).focus();
  await page.keyboard.press("Tab");
  await expect(question.getByRole("button", { name: "Save", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(phase(page, "History")).toBeFocused();
  await expect(sessions(page)).toHaveCount(1);
  await expect(sessions(page)).toContainText(/Jun 10, 2026, 6:42\sPM/);
  await expect(question).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
  await expect(question).toHaveCount(0);
  await openTab(page, "History");
  await expect(sessions(page)).toHaveCount(1);
});

test("a timer running in a tab is offered in another only once that tab closes (gym-mode D6)", async ({
  page,
  context,
}) => {
  await startTimer(page, /^Stopwatch/);
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("button", { name: /^Start/ })).toBeVisible();
  // The offer would show at once: long enough to tell.
  await other.waitForTimeout(1_000);
  const offer = other.getByRole("region", { name: /^Resume your stopwatch\?/ });
  await expect(offer).toHaveCount(0);

  await page.close();
  await expect(offer).toBeVisible();
  await offer.getByRole("button", { name: "Resume" }).click();
  await expect(other.getByRole("timer")).toBeVisible();
});

test("signing out erases the kept timer from this device (gym-mode D1)", async ({ page }) => {
  await startTimer(page, /^Stopwatch/);
  expect(await kept(page)).not.toBeNull();
  await page.reload();
  await expect(page.getByRole("region", { name: /^Resume your stopwatch/ })).toBeVisible();
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await expect.poll(() => kept(page).catch(() => "loading")).toBeNull();
});

test.describe("in Spanish", () => {
  test.use({ locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });

  for (const width of [320, 390]) {
    test(`the offer and the question fit ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 640 });
      await page.clock.install({ time: new Date("2026-06-10T18:38:00-03:00") });
      const fits = () =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      const inside = async (names: string[]) => {
        for (const name of names) {
          const box = await page
            .getByRole("region", { name: /timer de intervalos/ })
            .getByRole("button", { name, exact: true })
            .boundingBox();
          if (!box) throw new Error(`${name} is not shown`);
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
      };

      // The longest name of a timer.
      await startTimer(page, /^Intervalos/, /^Iniciar/);
      await page.clock.fastForward(30_000);
      await page.reload();
      await expect(
        page.getByText(/^¿Retomar tu timer de intervalos\? Va por 00:2\d\.$/),
      ).toBeVisible();
      expect(await fits()).toBe(true);
      await inside(["Descartar", "Reanudar"]);

      await page.clock.fastForward("24:00:00");
      await page.reload();
      await expect(
        page.getByText(
          /^Tu timer de intervalos terminó el 10 de junio a las 18:4\d\. ¿Guardarlo en el historial\?$/,
        ),
      ).toBeVisible();
      expect(await fits()).toBe(true);
      await inside(["No guardar", "Guardar"]);
    });
  }
});
