import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** What this device has seen of the help (feature-help D6). */
const HELP_KEY = "sportime.help";

const storedNews = (page: Page) =>
  page.evaluate(
    (key) => (JSON.parse(localStorage.getItem(key) ?? "null") as { news?: string[] } | null)?.news,
    HELP_KEY,
  );

/** Nothing scrolls sideways on a 320 px phone. */
async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
}

test.describe("What's new and How to use, en español at 320 px (feature-help T3, D4, D5)", () => {
  test.use({ locale: "es-AR", viewport: { width: 320, height: 640 } });

  test("a new install sees no What's new, and its entries are marked seen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => storedNews(page)).toEqual(["2026-12-supersets", "2026-12-muscle-map"]);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a returning device sees the entry it missed once; closed, it is gone after a reload", async ({
    page,
  }) => {
    // Seen the muscle map in an earlier version, once per tab, before the app loads.
    await page.addInitScript((key) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify({ tips: [], news: ["2026-12-muscle-map"] }));
        sessionStorage.setItem("seeded", "true");
      }
    }, HELP_KEY);
    await page.goto("/");
    const sheet = page.getByRole("dialog", { name: "Novedades" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("listitem")).toHaveCount(1);
    await expect(sheet.getByRole("heading", { level: 3 })).toHaveText("Superseries y circuitos");
    await noSidewaysScroll(page);

    // How it works opens the topic's help over it; Escape closes only the help.
    const howItWorks = sheet.getByRole("button", {
      name: "Cómo funciona: Superseries y circuitos",
    });
    await howItWorks.click();
    const help = page.getByRole("dialog", { name: "Superseries y circuitos" });
    await expect(help).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(help).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(howItWorks).toBeFocused();

    const close = sheet.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.click();
    await expect(sheet).toHaveCount(0);
    expect(await storedNews(page)).toEqual(["2026-12-muscle-map", "2026-12-supersets"]);

    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Profile → Novedades still lists every entry.
    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Novedades", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Novedades" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "Superseries y circuitos",
      "Mapa muscular",
    ]);
    await noSidewaysScroll(page);
    await page.getByRole("button", { name: "Cómo funciona: Mapa muscular" }).click();
    await expect(page.getByRole("dialog", { name: "Mapa muscular" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Perfil" })).toBeVisible();
  });

  test("How to use lists the 14 topics and opens one", async ({ page }) => {
    await page.goto("/");
    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Cómo usar", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Cómo usar" })).toBeVisible();
    const topics = page.getByRole("main").getByRole("listitem");
    await expect(topics).toHaveCount(14);
    await expect(topics.first()).toContainText("Timers");
    await expect(topics.last()).toContainText("Idioma");
    await noSidewaysScroll(page);

    const language = page.getByRole("button", { name: "Idioma", exact: true });
    await language.scrollIntoViewIfNeeded();
    await expect(language).toBeInViewport({ ratio: 1 });
    await language.click();
    const help = page.getByRole("dialog", { name: "Idioma" });
    await expect(help).toBeVisible();
    const close = help.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.click();
    await expect(help).toHaveCount(0);
    await expect(language).toBeFocused();
  });
});
