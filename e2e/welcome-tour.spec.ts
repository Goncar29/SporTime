import { expect, test, type Locator, type Page } from "@playwright/test";
import { openTab } from "./helpers";

const TEXTS = {
  en: {
    locale: "en-US",
    steps: ["Welcome to SporTime", "Timers", "Routines", "History and calendar"],
    said: (step: number) => `Step ${step} of 4`,
    skip: "Skip",
    back: "Back",
    next: "Next",
    create: "Create my first routine",
    leave: "Go to the app",
    profile: "Profile",
    item: "Welcome tour",
    guide: "How to use",
    start: /^Start/,
    newRoutine: "New routine",
    routineName: "Routine name",
    save: "Save routine",
    routines: "Routines",
  },
  es: {
    locale: "es-AR",
    steps: ["Te damos la bienvenida a SporTime", "Timers", "Rutinas", "Historial y calendario"],
    said: (step: number) => `Paso ${step} de 4`,
    skip: "Saltar",
    back: "Atrás",
    next: "Siguiente",
    create: "Crear mi primera rutina",
    leave: "Ir a la app",
    profile: "Perfil",
    item: "Recorrido de bienvenida",
    guide: "Cómo usar",
    start: /^Iniciar/,
    newRoutine: "Nueva rutina",
    routineName: "Nombre de la rutina",
    save: "Guardar rutina",
    routines: "Rutinas",
  },
} as const;

/** The fake account was created on 2026-12-29 at noon, 12 days before the browser's clock. */
async function startAsNew(page: Page) {
  await page.clock.setFixedTime(new Date(2027, 0, 10, 12));
  await page.addInitScript(() => {
    localStorage.setItem(
      "sportime.fakeAuthCreatedAt",
      String(new Date(2026, 11, 29, 12).getTime()),
    );
  });
  await page.goto("/");
}

/** The whole step is on screen with nothing to scroll, and no button is smaller than another. */
async function fits(page: Page, tour: Locator, viewport: { width: number; height: number }) {
  const box = (await tour.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  expect(await tour.evaluate((each) => each.scrollHeight - each.clientHeight)).toBe(0);
  expect(await tour.evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    viewport.width,
  );
  for (const button of await tour.getByRole("button").all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const { width, height } = (await button.boundingBox())!;
    expect(height).toBe(48);
    expect(width).toBeGreaterThanOrEqual(48);
  }
}

for (const language of ["en", "es"] as const) {
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 390, height: 844 },
  ]) {
    const t = TEXTS[language];
    test.describe(`the welcome tour, ${language} at ${viewport.width} px (welcome-tour T1)`, () => {
      test.use({ locale: t.locale, viewport, contextOptions: { reducedMotion: "reduce" } });

      test("each step fits, takes the focus and says which it is; it ends in the first routine, once", async ({
        page,
      }) => {
        await startAsNew(page);
        const tour = page.getByRole("dialog");
        for (const [index, title] of t.steps.entries()) {
          await expect(tour).toHaveAccessibleName(title);
          await expect(tour).toHaveAccessibleDescription(t.said(index + 1));
          await expect(tour.getByRole("heading", { name: title })).toBeFocused();
          await fits(page, tour, viewport);
          // Nothing moves, for whoever asked for less motion or not.
          expect(await tour.evaluate((each) => each.getAnimations({ subtree: true }).length)).toBe(
            0,
          );
          if (index < 3) await tour.getByRole("button", { name: t.next }).click();
        }
        await expect(tour.getByRole("button")).toHaveText([t.back, t.leave, t.create]);
        await tour.getByRole("button", { name: t.create }).click();
        await expect(tour).toHaveCount(0);
        await expect(page.getByRole("heading", { level: 1, name: t.newRoutine })).toBeFocused();
        await page.getByRole("textbox", { name: t.routineName }).fill("Empuje");
        await page.getByRole("button", { name: t.save }).click();
        await expect(
          page.getByRole("list", { name: t.routines }).getByRole("listitem"),
        ).toHaveCount(1);

        await page.reload();
        await expect(page.getByRole("button", { name: t.start })).toBeVisible();
        await expect(tour).toHaveCount(0);
      });

      for (const reducedMotion of ["no-preference", "reduce"] as const) {
        test.describe(`by touch, motion: ${reducedMotion}`, () => {
          test.use({ hasTouch: true, contextOptions: { reducedMotion } });

          test("a double tap on Next never leaves from the last step (S4)", async ({ page }) => {
            await startAsNew(page);
            const tour = page.getByRole("dialog");
            const next = tour.getByRole("button", { name: t.next });
            await next.click();
            await next.click();
            const box = (await next.boundingBox())!;
            const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
            await page.touchscreen.tap(...spot);
            await page.touchscreen.tap(...spot);
            await expect(tour).toHaveAccessibleName(t.steps[3]);
            // Past the moment a second tap could take to act.
            await page.waitForTimeout(500);
            await expect(tour.getByRole("heading", { name: t.steps[3] })).toBeFocused();
            await tour.getByRole("button", { name: t.leave }).tap();
            await expect(tour).toHaveCount(0);
          });
        });
      }

      test("the keyboard alone goes through it, and Escape skips it for good", async ({ page }) => {
        await startAsNew(page);
        const tour = page.getByRole("dialog");
        // It opens by itself, and hears the keyboard a moment after it is drawn, with its title focused.
        const first = tour.getByRole("heading", { name: t.steps[0] });
        await expect(first).toBeFocused();
        // Skip, then Next; and from Next back to Skip, never out of the dialog.
        await page.keyboard.press("Tab");
        await expect(tour.getByRole("button", { name: t.skip })).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(tour.getByRole("button", { name: t.next })).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(tour.getByRole("button", { name: t.skip })).toBeFocused();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Enter");
        await expect(tour.getByRole("heading", { name: t.steps[1] })).toBeFocused();
        // Backwards from the title too.
        await page.keyboard.press("Shift+Tab");
        await expect(tour.getByRole("button", { name: t.next })).toBeFocused();

        // A reload in the middle is not leaving it.
        await page.reload();
        await expect(first).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(tour).toHaveCount(0);
        await page.reload();
        await expect(page.getByRole("button", { name: t.start })).toBeVisible();
        await expect(tour).toHaveCount(0);

        // Profile shows it again, from an item like the one beside it, and gets the focus back.
        await openTab(page, t.profile);
        const item = page.getByRole("button", { name: t.item });
        const guide = (await page.getByRole("button", { name: t.guide }).boundingBox())!;
        const box = (await item.boundingBox())!;
        expect([box.x, box.width, box.height]).toEqual([guide.x, guide.width, guide.height]);
        await item.click();
        await expect(tour).toHaveAccessibleName(t.steps[0]);
        await tour.getByRole("button", { name: t.skip }).click();
        await expect(tour).toHaveCount(0);
        await expect(item).toBeFocused();
        await expect(page.getByRole("heading", { level: 1, name: t.profile })).toBeVisible();
      });
    });
  }
}
