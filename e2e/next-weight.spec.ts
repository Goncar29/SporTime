import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** The fake signed-in user's data (see fakeRoutineLibrary, fakeHistoryLog and fakeWeightSteps). */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
const STEPS_KEY = "sportime.fakeWeightSteps.e2e-user";

const PRESS = { name: "Press banca", repsMin: 8, repsMax: 10, restSeconds: 90 };
const ROW = { name: "Remo con barra", repsMin: 10, restSeconds: 90 };

type Sets = { reps?: number; weight?: number; weightUnit?: "kg" | "lb" }[];

interface Seeded {
  exercises: object[];
  groups?: object[];
  /** The last session's sets, by exercise name. */
  last: Record<string, Sets>;
  steps?: { key: string; step: number; unit: "kg" | "lb" }[];
  /** How the weight steps are read (see createFakeExerciseSettings); at once by default. */
  read?: "loading" | "failed";
}

/** As long as a name can be, 40 characters. */
const LONGEST = "Press inclinado con mancuernas alternado";

/** Seeds a routine, Empuje, and its last session once per tab, then starts training it. */
async function train(page: Page, { exercises, groups, last, steps = [], read }: Seeded) {
  const stored: Record<string, string> = {
    [ROUTINES_KEY]: JSON.stringify([
      { id: "push", name: "Empuje", createdAt: 1, stages: [{ exercises }], groups },
    ]),
    [HISTORY_KEY]: JSON.stringify([
      {
        id: "s1",
        routine: "Empuje",
        exercises: Object.entries(last).map(([name, sets]) => ({ name, sets })),
        finishedAt: Date.now() - 86_400_000,
        activeMs: 60_000,
      },
    ]),
    [STEPS_KEY]: JSON.stringify(steps.map((step, index) => ({ ...step, id: `step${index}` }))),
    ...(read && { [`${STEPS_KEY}.read`]: read }),
  };
  await page.addInitScript((items) => {
    if (sessionStorage.getItem("seeded")) return;
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value);
    sessionStorage.setItem("seeded", "true");
  }, stored);
  await page.goto("/");
  await openTab(page, "Perfil");
  await page.getByRole("button", { name: "Rutinas", exact: true }).click();
  await page.getByRole("button", { name: /^\u2068Empuje\u2069 / }).click();
  await page.getByRole("button", { name: "Entrenar \u2068Empuje\u2069" }).click();
}

const kg = (weight: number, ...reps: number[]): Sets =>
  reps.map((each) => ({ reps: each, weight, weightUnit: "kg" }));

const fields = (page: Page) => ({
  reps: page.getByRole("textbox", { name: "Repeticiones" }),
  weight: page.getByRole("textbox", { name: "Peso", exact: true }),
  unit: page.getByRole("combobox", { name: "Unidad de peso" }),
});
const setDone = (page: Page) => page.getByRole("button", { name: "Serie hecha" });
const setsDone = (page: Page) => page.getByRole("list", { name: "Series hechas" });

test.use({ locale: "es-AR" });

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("suggests more weight, fills it in only when asked, and logs it as any set (next-weight S1-S4, S6, D5, D6)", async ({
    page,
  }) => {
    await train(page, {
      exercises: [PRESS, ROW],
      last: { "Press banca": [...kg(40, 12), ...kg(60, 10, 10, 10)] },
    });
    const { reps, weight, unit } = fields(page);
    const use = page.getByRole("button", { name: "Usar 8 × 62,5 kg" });
    await expect(page.getByText("Llegaste a 10 reps con 60 kg. Prueba 62,5 kg.")).toBeVisible();
    await expect(page.getByText("Incremento de peso: 2,5 kg (predeterminado)")).toBeVisible();
    await expect(reps).toHaveValue("10");
    await expect(weight).toHaveValue("60");
    // Without scrolling, with the suggestion shown.
    await expect(setDone(page)).toBeInViewport({ ratio: 1 });

    // A second tap on the same spot, which something else takes, logs nothing.
    const box = (await use.boundingBox())!;
    const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await page.touchscreen.tap(...spot);
    await expect(use).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2, name: "Press banca" })).toBeFocused();
    await page.touchscreen.tap(...spot);
    await expect(setsDone(page)).toHaveCount(0);
    await expect(reps).toHaveValue("8");
    await expect(weight).toHaveValue("62,5");
    await expect(unit).toHaveValue("kg");

    // Nothing was kept, so after a reload it is suggested again.
    await page.reload();
    await page.getByRole("button", { name: "Reanudar" }).click();
    await expect(weight).toHaveValue("60");
    await use.click();

    // Finishing then has nothing to log, and says so.
    await page.getByRole("button", { name: "Terminar" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("No anotaste ninguna serie");
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(weight).toHaveValue("62,5");

    await setDone(page).click();
    await expect(setsDone(page)).toHaveText("Serie 1: 8 × 62,5 kg");
    await expect(use).toHaveCount(0);
    await expect(weight).toHaveValue("62,5");
  });

  test("suggests it for each exercise of a superset in the first round (next-weight D1)", async ({
    page,
  }) => {
    await train(page, {
      exercises: [PRESS, ROW],
      groups: [{ stage: 0, first: 0, last: 1, rounds: 2, restSeconds: 60 }],
      last: { "Press banca": kg(60, 10, 10), "Remo con barra": kg(50, 10, 10) },
      steps: [{ key: "remo con barra", step: 1, unit: "kg" }],
    });
    const { weight } = fields(page);
    await page.getByRole("button", { name: "Usar 8 × 62,5 kg" }).click();
    await setDone(page).click();
    await expect(page.getByRole("heading", { level: 2, name: "A2 Remo con barra" })).toBeVisible();
    await expect(page.getByText("Tu incremento de peso: 1 kg")).toBeVisible();
    await expect(weight).toHaveValue("50");
    await page.getByRole("button", { name: "Usar 10 × 51 kg" }).click();
    await setDone(page).click();
    await expect(page.getByRole("heading", { level: 2, name: "A1 Press banca" })).toBeVisible();
    await expect(weight).toHaveValue("62,5");
    await expect(page.getByRole("button", { name: /^Usar / })).toHaveCount(0);
  });
});

for (const [width, height] of [
  [320, 640],
  [390, 664],
] as const) {
  test(`leaves Set done on a short screen, ${width} × ${height} (next-weight S4)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await train(page, { exercises: [PRESS], last: { "Press banca": kg(60, 10, 10) } });
    await expect(page.getByRole("button", { name: "Usar 8 × 62,5 kg" })).toBeInViewport({
      ratio: 1,
    });
    await expect(setDone(page)).toBeInViewport({ ratio: 1 });
  });
}

test("shows the fields it filled in, below a long last time (next-weight D6)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await train(page, {
    exercises: [{ ...PRESS, name: LONGEST, notes: "Baja lento y con control. ".repeat(4) }],
    last: { [LONGEST]: kg(100.5, ...Array<number>(20).fill(10)) },
  });
  await page.getByRole("button", { name: "Usar 8 × 103 kg" }).click();
  await expect(page.getByRole("heading", { level: 2, name: LONGEST })).toBeFocused();
  await expect(fields(page).weight).toHaveValue("103");
  await expect(fields(page).weight).toBeInViewport({ ratio: 1 });
  await expect(setsDone(page)).toHaveCount(0);
});

const cases = [
  {
    what: "the longest weights with one decimal and the user's step",
    seeded: {
      exercises: [{ name: LONGEST, repsMin: 998, repsMax: 999 }],
      last: { [LONGEST]: [{ reps: 999, weight: 899.9, weightUnit: "lb" }] },
      steps: [{ key: "press inclinado con mancuernas alternado", step: 99.9, unit: "lb" }],
    },
    step: "Tu incremento de peso: 99,9 lb",
    use: "Usar 998 × 999,8 lb",
  },
  {
    what: "1000 lb and steps that cannot be read",
    seeded: {
      exercises: [{ name: LONGEST, repsMin: 998, repsMax: 999 }],
      last: { [LONGEST]: [{ reps: 999, weight: 995, weightUnit: "lb" }] },
      read: "failed",
    },
    step: "Incremento de peso: 5 lb (predeterminado). Aún no pudimos leer el tuyo.",
    use: "Usar 998 × 1000 lb",
  },
] satisfies { what: string; seeded: Seeded; step: string; use: string }[];

for (const width of [320, 390]) {
  for (const { what, seeded, step, use } of cases) {
    test(`fits ${width} px with ${what} (next-weight S4)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 640 });
      await train(page, seeded);
      const button = page.getByRole("button", { name: use });
      const stepShown = page.getByText(step, { exact: true });
      await expect(stepShown).toBeVisible();
      for (const shown of [button, stepShown]) {
        await shown.scrollIntoViewIfNeeded();
        await expect(shown).toBeInViewport({ ratio: 1 });
        const box = (await shown.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      // Its text on one line, and nothing wider than the screen.
      expect((await button.boundingBox())!.height).toBeLessThan(60);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      // The notice, the fields and Set done fit together on a small screen.
      const from = (await page.getByText(/^Llegaste a /).boundingBox())!.y;
      const done = (await setDone(page).boundingBox())!;
      expect(done.y + done.height - from).toBeLessThan(640);
      const pressed = (await button.boundingBox())!;
      await button.click();
      await expect(fields(page).weight).toHaveValue(/^(999,8|1000)$/);
      // Set done moved up, clear of where the button was: a double tap logs nothing.
      const moved = (await setDone(page).boundingBox())!;
      expect(moved.y).toBeGreaterThan(pressed.y + pressed.height);
      await setDone(page).click();
      await expect(setsDone(page)).toHaveText(/^Serie 1: 998 × (999,8|1000) lb$/);
    });
  }
}
