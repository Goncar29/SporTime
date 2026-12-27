import { expect, test, type Locator, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** Drags a finger up (`by` > 0, to see what is below) or down, a few pixels at a time. */
async function drag(page: Page, on: { x: number; y: number }, by: number) {
  const session = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y === undefined ? [] : [{ x: on.x, y }],
    });
  await touch("touchStart", on.y);
  const steps = 12;
  for (let step = 1; step <= steps; step += 1) {
    await touch("touchMove", on.y - (by * step) / steps);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
  }
  await touch("touchEnd");
  await session.detach();
}

const middleOf = async (locator: Locator) => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const pageScroll = (page: Page) => page.evaluate(() => window.scrollY);

/** The dialog is whole on screen; a finger reaches its end and its start, and never moves the page. */
async function scrollsByTouch(page: Page, dialog: Locator, last: Locator, close: Locator) {
  const { width, height } = page.viewportSize()!;
  const box = (await dialog.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  expect(box.x + box.width).toBeLessThanOrEqual(width);

  const before = await pageScroll(page);
  /** Said after each way a finger goes: going back would undo what the page moved. */
  const pageIsStill = async () => expect(await pageScroll(page)).toBe(before);
  const title = dialog.getByRole("heading").first();
  const { x, y } = await middleOf(dialog);
  // It opens at its start, whatever has the focus.
  await expect(title).toBeInViewport({ ratio: 1 });
  // More than enough for all of it, and then some: what is left over must not move the page.
  for (let times = 0; times < 9; times += 1) await drag(page, { x, y: y + 80 }, 180);
  await pageIsStill();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(close).toBeInViewport({ ratio: 1 });
  for (let times = 0; times < 9; times += 1) await drag(page, { x, y: y - 80 }, -180);
  await pageIsStill();
  await expect(title).toBeInViewport({ ratio: 1 });
  // On what is around the dialog too.
  await drag(page, { x: 6, y: height / 2 + 80 }, 180);
  await pageIsStill();
  await drag(page, { x: 6, y: height / 2 - 80 }, -180);
  await pageIsStill();
}

for (const viewport of [
  { width: 390, height: 664 },
  { width: 320, height: 480 },
]) {
  test.describe(`dialogs on a phone, ${viewport.width}x${viewport.height}`, () => {
    test.use({ locale: "es-AR", viewport, hasTouch: true, isMobile: true });

    test("What's new with many entries scrolls under the finger, and the page behind does not", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        localStorage.setItem(
          "sportime.fakeAuthCreatedAt",
          String(new Date(2026, 0, 15, 12).getTime()),
        );
      });
      await page.goto("/");
      const sheet = page.getByRole("dialog", { name: "Novedades" });
      const entries = sheet.getByRole("listitem");
      await expect(entries).not.toHaveCount(0);
      // Each entry is whole: none is cut by the list it is in.
      const cut = await sheet
        .getByRole("list")
        .evaluate((list) => list.scrollHeight - list.clientHeight);
      expect(cut).toBe(0);
      const close = sheet.getByRole("button", { name: "Cerrar" });
      await scrollsByTouch(page, sheet, entries.last().getByRole("button"), close);
      await close.tap();
      await expect(sheet).toHaveCount(0);
      // The page scrolls again.
      await drag(page, { x: 4, y: 300 }, 200);
      await expect.poll(() => pageScroll(page)).toBeGreaterThan(0);
    });

    test("so do a long help and a long warning", async ({ page }) => {
      await page.goto("/");
      await openTab(page, "Perfil");
      await page.getByRole("button", { name: "Eliminar cuenta" }).click();
      const warning = page.getByRole("alertdialog");
      const keep = warning.getByRole("button", { name: "Conservar mi cuenta" });
      await scrollsByTouch(page, warning, keep, keep);
      await keep.tap();
      await page.getByRole("button", { name: "Cómo usar" }).click();
      await page.getByRole("button", { name: /^Progreso y récords/ }).click();
      const help = page.getByRole("dialog", { name: "Progreso y récords" });
      const close = help.getByRole("button", { name: "Cerrar" });
      await scrollsByTouch(page, help, close, close);
    });
  });
}
