import { expect, test, type Locator, type Page } from "@playwright/test";
import { openProgress, openTab } from "./helpers";

/** The fake signed-in user's routines and history (see fakeAuthGateway and the fake stores). */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Bench press", repsMin: 8, restSeconds: 90, weight: 60 }] }],
};
const SESSION = {
  id: "s1",
  routine: "Push",
  exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
  finishedAt: Date.UTC(2026, 11, 1, 10),
  activeMs: 1_800_000,
};

/** Seeds Push and one trained session once per tab, before the app loads. */
async function seed(page: Page) {
  await page.addInitScript(
    ({ routinesKey, routines, historyKey, sessions }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(routinesKey, JSON.stringify(routines));
        localStorage.setItem(historyKey, JSON.stringify(sessions));
        sessionStorage.setItem("seeded", "true");
      }
    },
    { routinesKey: ROUTINES_KEY, routines: [PUSH], historyKey: HISTORY_KEY, sessions: [SESSION] },
  );
}

const help = (page: Page, title: string) =>
  page.getByRole("button", { name: `Ayuda: ${title}`, exact: true });

const overlap = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The screen's "?" is whole within 320 px, nothing scrolls sideways, and it covers neither the
 * screen's title nor any of `controls`.
 */
async function fitsBeside(page: Page, button: Locator, controls: Locator[] = []) {
  await expect(button).toBeInViewport({ ratio: 1 });
  const box = (await button.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const control of [page.getByRole("heading", { level: 1 }), ...controls]) {
    const other = (await control.boundingBox())!;
    expect(other.x + other.width).toBeLessThanOrEqual(320);
    expect(overlap(box, other)).toBe(false);
  }
}

test.describe("en español, at 320 px (feature-help T4, S4, D2)", () => {
  test.use({ locale: "es-AR", viewport: { width: 320, height: 640 } });

  test("each screen's \u00ab?\u00bb sits by its title, covers nothing and opens its help", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/");
    const start = page.getByRole("button", { name: /^Iniciar/ });
    await expect(start).toBeVisible();
    await fitsBeside(page, help(page, "Timers"), [
      start,
      page.getByRole("button", { name: "Tabata" }),
    ]);
    await start.click();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Ayuda: / })).toHaveCount(0);
    await page.getByRole("button", { name: "Pausa" }).click();
    await page.getByRole("button", { name: "Salir" }).click();

    await openTab(page, "Guardados");
    await fitsBeside(page, help(page, "Entrenamientos guardados"));

    await openTab(page, "Historial");
    await fitsBeside(page, help(page, "Historial y calendario"));
    await openProgress(page);
    await fitsBeside(page, help(page, "Progreso y récords"));

    await openTab(page, "Perfil");
    await fitsBeside(page, help(page, "Tus datos"));
    // The longest help, on a short phone: it scrolls inside and Close is reachable.
    await help(page, "Tus datos").click();
    const dialog = page.getByRole("dialog", { name: "Tus datos" });
    const close = dialog.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(help(page, "Tus datos")).toBeFocused();

    await page.getByRole("button", { name: "Configuración", exact: true }).click();
    await fitsBeside(page, help(page, "Sonido y voz"), [
      page.getByRole("button", { name: "Volver" }),
    ]);
    await page.getByRole("button", { name: "Volver" }).click();

    await page.getByRole("button", { name: /^Contactos/ }).click();
    await fitsBeside(page, help(page, "Contactos y compartir"), [
      page.getByRole("button", { name: "Volver" }),
    ]);
    await page.getByRole("button", { name: "Volver" }).click();

    await page.getByRole("button", { name: "Rutinas", exact: true }).click();
    await fitsBeside(page, help(page, "Rutinas"), [page.getByRole("button", { name: "Volver" })]);
    await page.getByRole("button", { name: "Nueva rutina" }).click();
    await fitsBeside(page, help(page, "Rutinas y Superseries y circuitos"));
    await page.getByRole("button", { name: "Cancelar" }).click();

    await page.getByRole("button", { name: /^\u2068Push\u2069 / }).click();
    await page.getByRole("button", { name: "Entrenar \u2068Push\u2069" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Bench press" })).toBeVisible();
    const training = help(page, "Entrenar una rutina");
    await fitsBeside(page, training, [page.getByRole("button", { name: "Salir" })]);
    await page.getByRole("button", { name: "Serie hecha" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    // Still in the header while resting, off the countdown and Skip rest.
    await fitsBeside(page, training, [
      page.getByRole("timer"),
      page.getByRole("button", { name: "Saltar descanso" }),
    ]);
  });
});
