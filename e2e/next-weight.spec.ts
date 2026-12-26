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

/** The step in the notice, which is the button that edits it. */
const editStep = (page: Page, name: string) =>
  page.getByRole("button", { name: `Editar el incremento de peso de \u2068${name}\u2069` });
const stepSheet = (page: Page, name: string) =>
  page.getByRole("dialog", { name: `Incremento de peso de «\u2068${name}\u2069»` });

test.describe("editing the step from the notice (next-weight T3, D11)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("a new step changes the suggestion at once and is kept; a double tap on what opens or closes the sheet does nothing else", async ({
    page,
  }) => {
    await train(page, {
      exercises: [ROW, PRESS],
      last: { "Press banca": kg(60, 10, 10), "Remo con barra": kg(50, 9) },
    });
    // A rest is running while the next exercise's step is edited.
    await setDone(page).click();
    await page.getByRole("button", { name: "Siguiente ejercicio" }).click();
    const { reps, weight, unit } = fields(page);
    await reps.fill("7");
    await weight.fill("55");
    const edit = editStep(page, "Press banca");
    const sheet = stepSheet(page, "Press banca");
    const amount = sheet.getByRole("textbox", { name: "Cuánto subir" });
    const doubleTap = async (control: ReturnType<typeof setDone>) => {
      const box = (await control.boundingBox())!;
      const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
      await page.touchscreen.tap(...spot);
      await page.touchscreen.tap(...spot);
    };

    await doubleTap(edit);
    await expect(sheet).toBeVisible();
    await expect(amount).toBeFocused();
    await expect(amount).toHaveValue("2,5");
    await amount.fill("0");
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet.getByRole("alert")).toContainText("Usa un número mayor que 0");
    await amount.fill("5");
    await doubleTap(sheet.getByRole("button", { name: "Guardar" }));
    await expect(sheet).toHaveCount(0);
    await expect(edit).toBeFocused();
    await expect(page.getByText("Tu incremento de peso: 5 kg")).toBeVisible();
    await expect(page.getByRole("button", { name: "Usar 8 × 65 kg" })).toBeVisible();
    // Past the moment a second tap could take to act.
    await page.waitForTimeout(500);
    await expect(edit).toBeFocused();
    await expect(setsDone(page)).toHaveCount(0);
    await expect(reps).toHaveValue("7");
    await expect(weight).toHaveValue("55");
    await expect(unit).toHaveValue("kg");
    await expect(page.getByRole("timer")).toBeVisible();

    await page.reload();
    await page.getByRole("button", { name: "Reanudar" }).click();
    await expect(page.getByText("Tu incremento de peso: 5 kg")).toBeVisible();
    await edit.click();
    await sheet.getByRole("button", { name: "Usar el predeterminado" }).click();
    await expect(page.getByRole("button", { name: "Usar 8 × 62,5 kg" })).toBeVisible();
    await expect(page.getByText("Incremento de peso: 2,5 kg (predeterminado)")).toBeVisible();
  });

  test("what is under the sheet's Save is never pressed, wherever it is (next-weight T3)", async ({
    page,
  }) => {
    await train(page, { exercises: [PRESS], last: { "Press banca": kg(60, 10, 10) } });
    // Set done right under Save, whatever the size of the phone.
    await editStep(page, "Press banca").click();
    const save = stepSheet(page, "Press banca").getByRole("button", { name: "Guardar" });
    const box = (await save.boundingBox())!;
    const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
    // Past the moment after it opened, in which it takes no tap either.
    await page.waitForTimeout(500);
    await setDone(page).evaluate((button, [x, y]) => {
      Object.assign(button.style, {
        position: "fixed",
        left: `${x - 60}px`,
        top: `${y - 32}px`,
        width: "120px",
      });
    }, spot);
    await page.touchscreen.tap(...spot);
    await page.touchscreen.tap(...spot);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(setsDone(page)).toHaveCount(0);
    // It is only for that moment.
    await page.touchscreen.tap(...spot);
    await expect(setsDone(page)).toHaveText("Serie 1: 10 × 60 kg");
  });
});

for (const width of [320, 390]) {
  test(`the step is big enough to tap and its sheet fits ${width} px, with the longest name and every notice (next-weight T3)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 });
    await train(page, {
      exercises: [{ ...PRESS, name: LONGEST }],
      last: { [LONGEST]: kg(100.5, 10) },
      steps: [{ key: LONGEST.toLowerCase(), step: 99.9, unit: "lb" }],
    });
    const edit = editStep(page, LONGEST);
    await edit.scrollIntoViewIfNeeded();
    const target = (await edit.boundingBox())!;
    expect(target.height).toBeGreaterThanOrEqual(48);
    expect(target.width).toBeGreaterThanOrEqual(48);
    expect(target.x + target.width).toBeLessThanOrEqual(width);
    await edit.click();
    const sheet = stepSheet(page, LONGEST);
    await expect(
      sheet.getByText(
        /^Con pesos en kg ahora se usa el predeterminado, 2,5 kg: el tuyo es 99,9 lb/,
      ),
    ).toBeVisible();
    await sheet.getByRole("textbox", { name: "Cuánto subir" }).fill("100,1");
    await page.evaluate((key) => {
      const steps = JSON.parse(localStorage.getItem(key)!) as { step: number }[];
      localStorage.setItem(key, JSON.stringify(steps.map((step) => ({ ...step, step: 7 }))));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STEPS_KEY);
    await expect(sheet.getByRole("alert")).toContainText("cambió mientras editabas");
    const sizes = await sheet.evaluate((dialog) => ({
      overflow: dialog.scrollWidth - dialog.clientWidth,
      page: document.documentElement.scrollWidth,
      right: dialog.getBoundingClientRect().right,
    }));
    expect(sizes.overflow).toBeLessThanOrEqual(0);
    expect(sizes.page).toBeLessThanOrEqual(width);
    expect(sizes.right).toBeLessThanOrEqual(width);
    const save = sheet.getByRole("button", { name: "Guardar" });
    await expect(save).toBeInViewport({ ratio: 1 });
    expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  });
}
