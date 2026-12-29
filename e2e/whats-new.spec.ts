import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** What this device has seen of the help (feature-help D6). */
const HELP_KEY = "sportime.help";

const storedNews = (page: Page) =>
  page.evaluate(
    (key) => (JSON.parse(localStorage.getItem(key) ?? "null") as { news?: string[] } | null)?.news,
    HELP_KEY,
  );

/** When the fake signed-in account was created (see fakeAuthGateway; feature-help D7). */
const CREATED_AT_KEY = "sportime.fakeAuthCreatedAt";

/**
 * The fake account was created on that local day and time, as the app starts; and, once per tab,
 * this device has seen the What's new entries `seen`, or none when it is null (no record yet), and
 * dismissed `tips`, among which it keeps the welcome tour.
 */
async function startAs(
  page: Page,
  created: [year: number, monthIndex: number, day: number, hours: number],
  seen: string[] | null = null,
  tips: string[] = [],
) {
  await page.addInitScript(
    ({ createdKey, created, helpKey, seen, tips }) => {
      localStorage.setItem(createdKey, String(new Date(...created).getTime()));
      if (!sessionStorage.getItem("seeded")) {
        if (seen) localStorage.setItem(helpKey, JSON.stringify({ tips, news: seen }));
        sessionStorage.setItem("seeded", "true");
      }
    },
    { createdKey: CREATED_AT_KEY, created, helpKey: HELP_KEY, seen, tips },
  );
}

/** Nothing scrolls sideways on a 320 px phone. */
async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
}

test.describe("What's new and How to use, en español at 320 px (feature-help T3, T5, D4, D5, D7)", () => {
  test.use({ locale: "es-AR", viewport: { width: 320, height: 640 } });

  test("an account created on the entries' day sees no What's new, and nothing is marked", async ({
    page,
  }) => {
    await startAs(page, [2026, 11, 29, 12], [], ["welcome-tour"]);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await storedNews(page)).toEqual([]);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("an existing account sees every entry on a device that never saw any, once", async ({
    page,
  }) => {
    await startAs(page, [2026, 0, 15, 12]);
    await page.goto("/");
    const sheet = page.getByRole("dialog", { name: "Novedades" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { level: 3 })).toHaveText([
      "Comentarios",
      "Modo gimnasio",
      "Progreso y récords",
      "Subir el peso",
      "Mis ejercicios",
      "Superseries y circuitos",
      "Mapa muscular",
    ]);
    await noSidewaysScroll(page);
    const close = sheet.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await close.click();
    await expect(sheet).toHaveCount(0);
    expect(await storedNews(page)).toEqual([
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
    ]);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a device that missed only the next weight sees only it, and its help fits (next-weight T3)", async ({
    page,
  }) => {
    const before = [
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
    ];
    await startAs(page, [2026, 0, 15, 12], before);
    await page.goto("/");
    const sheet = page.getByRole("dialog", { name: "Novedades" });
    await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["Subir el peso"]);
    await noSidewaysScroll(page);
    await sheet.getByRole("button", { name: "Cómo funciona: Subir el peso" }).click();
    const help = page.getByRole("dialog", { name: "Subir el peso" });
    const close = help.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await noSidewaysScroll(page);
    await close.click();
    await sheet.getByRole("button", { name: "Cerrar" }).click();
    expect(await storedNews(page)).toEqual([...before, "2026-12-next-weight"]);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a device that saw the previous entry sees only the new one, and its help fits (progress-over-time T1)", async ({
    page,
  }) => {
    const before = [
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
    ];
    await startAs(page, [2026, 0, 15, 12], before);
    await page.goto("/");
    const sheet = page.getByRole("dialog", { name: "Novedades" });
    await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["Progreso y récords"]);
    await noSidewaysScroll(page);
    await sheet.getByRole("button", { name: "Cómo funciona: Progreso y récords" }).click();
    const help = page.getByRole("dialog", { name: "Progreso y récords" });
    const close = help.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await noSidewaysScroll(page);
    await close.click();
    await sheet.getByRole("button", { name: "Cerrar" }).click();
    expect(await storedNews(page)).toEqual([
      ...before,
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
    ]);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a device that saw the measures of Progress sees only the muscles by week, and its help fits (weekly-muscles D9)", async ({
    page,
  }) => {
    const before = [
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-progress-measures",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
    ];
    await startAs(page, [2026, 0, 15, 12], before);
    await page.goto("/");
    const sheet = page.getByRole("dialog", { name: "Novedades" });
    await expect(sheet.getByRole("listitem")).toHaveCount(1);
    await expect(sheet.getByRole("listitem")).toContainText(
      "Mira cuántas series tuvo cada músculo cada semana",
    );
    await noSidewaysScroll(page);
    await sheet.getByRole("button", { name: "Cómo funciona: Progreso y récords" }).click();
    const help = page.getByRole("dialog", { name: "Progreso y récords" });
    await expect(help).toContainText("«Músculos por semana»");
    const close = help.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await noSidewaysScroll(page);
    await close.click();
    await sheet.getByRole("button", { name: "Cerrar" }).click();
    expect(await storedNews(page)).toEqual([...before, "2026-12-weekly-muscles"]);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a device that saw every other entry sees only the gym mode, and its help fits (gym-mode D7)", async ({
    page,
  }) => {
    const before = [
      "2026-12-feedback",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
    ];
    await startAs(page, [2026, 0, 15, 12], before);
    await page.goto("/");
    const sheet = page.getByRole("dialog", { name: "Novedades" });
    await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["Modo gimnasio"]);
    await noSidewaysScroll(page);
    await sheet.getByRole("button", { name: "Cómo funciona: Modo gimnasio" }).click();
    const help = page.getByRole("dialog", { name: "Modo gimnasio" });
    await expect(help).toContainText("No puede bloquear los botones ni los gestos propios");
    const close = help.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await noSidewaysScroll(page);
    await close.click();
    await sheet.getByRole("button", { name: "Cerrar" }).click();
    expect(await storedNews(page)).toEqual([...before, "2026-12-gym-mode"]);
  });

  test("a returning device sees the entry it missed once; closed, it is gone after a reload", async ({
    page,
  }) => {
    // An account from before the entries, whose device saw all but one in an earlier version.
    await startAs(
      page,
      [2026, 0, 15, 12],
      [
        "2026-12-feedback",
        "2026-12-gym-mode",
        "2026-12-weekly-muscles",
        "2026-12-progress-measures",
        "2026-12-next-weight",
        "2026-12-my-exercises",
        "2026-12-muscle-map",
      ],
    );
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
    expect(await storedNews(page)).toEqual([
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-muscle-map",
      "2026-12-supersets",
    ]);

    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Profile → Novedades still lists every entry.
    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Novedades", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Novedades" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "Comentarios",
      "Modo gimnasio",
      "Progreso y récords",
      "Subir el peso",
      "Mis ejercicios",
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

  test("How to use lists the 18 topics and opens one", async ({ page }) => {
    await page.goto("/");
    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Cómo usar", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Cómo usar" })).toBeVisible();
    const topics = page.getByRole("main").getByRole("listitem");
    await expect(topics).toHaveCount(18);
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
