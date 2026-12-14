import { expect, test, type Locator, type Page } from "@playwright/test";
import { openPlates, openTab } from "./helpers";

/** The fake signed-in user's routines (see fakeAuthGateway and fakeRoutineLibrary). */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [
    {
      exercises: [
        { name: "Bench press", repsMin: 8, restSeconds: 90, weight: 60, weightUnit: "kg" },
      ],
    },
  ],
};

/** Seeds Push once per tab, so a reload keeps whatever the test changed since. */
async function seedPush(page: Page) {
  await page.addInitScript(
    ({ key, routine }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify([routine]));
        sessionStorage.setItem("seeded", "true");
      }
    },
    { key: ROUTINES_KEY, routine: PUSH },
  );
}

/** Opens the app and trains Push, in Spanish. */
async function trainPush(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
  await openTab(page, "Perfil");
  await page.getByRole("button", { name: "Rutinas", exact: true }).click();
  await page.getByRole("button", { name: /^\u2068Push\u2069 / }).click();
  await page.getByRole("button", { name: "Entrenar \u2068Push\u2069" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Bench press" })).toBeVisible();
}

/** The button whole on screen, within `width` px. */
async function expectWhole(button: Locator, width: number) {
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeInViewport({ ratio: 1 });
  const box = await button.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width);
}

const scrollWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

const PLATES_FOR_SET = "Discos para la serie 1 de \u2068Bench press\u2069";

test.describe("en español", () => {
  test.use({ locale: "es-AR" });

  test("the Profile calculator loads the bar, offers the nearest loads and keeps your plates (plate calculator T4, S1-S6, S8, D1-D5)", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();

    await openPlates(page, "es");
    await expect(
      page.getByRole("heading", { level: 1, name: "Calculadora de discos" }),
    ).toBeVisible();
    const units = page.getByRole("group", { name: "Unidad de peso" });
    await expect(units.getByRole("button", { name: "kg", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Defaults: the 20 kg bar and every standard plate (S3, S4, D1).
    await expect(page.getByRole("radio", { name: "20 kg", exact: true })).toBeChecked();
    for (const plate of ["25", "20", "15", "10", "5", "2,5", "1,25"]) {
      await expect(page.getByRole("checkbox", { name: `${plate} kg`, exact: true })).toBeChecked();
    }

    // An exact load: the list per side and the drawing's text alternative (S8, D5).
    const target = page.getByRole("textbox", { name: "Peso total" });
    await target.fill("100");
    await expect(page.getByText("Por lado: 25 + 15", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Barra cargada con 100 kg: 25 + 15 por lado" }),
    ).toBeVisible();

    // An unreachable weight: the nearest below and above (S6).
    await target.fill("61");
    await expect(
      page.getByText("Ese peso no se puede cargar exacto con tus discos."),
    ).toBeVisible();
    await expect(page.getByText("Más cerca por debajo: 60 kg", { exact: true })).toBeVisible();
    await expect(page.getByText("Más cerca por arriba: 62,5 kg", { exact: true })).toBeVisible();
    await expect(page.getByText("Por lado: 20", { exact: true })).toBeVisible();
    await expect(page.getByText("Por lado: 20 + 1,25", { exact: true })).toBeVisible();
    // The Profile page only shows the plates; Use is offered while training.
    await expect(page.getByRole("button", { name: /^Usar / })).toHaveCount(0);

    // Only 15 and 10 kg left: 60 loads 10 + 10 per side (S4, D2).
    for (const plate of ["25", "20", "5", "2,5", "1,25"]) {
      await page.getByRole("checkbox", { name: `${plate} kg`, exact: true }).uncheck();
    }
    await target.fill("60");
    await expect(page.getByText("Por lado: 10 + 10", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Barra cargada con 60 kg: 10 + 10 por lado" }),
    ).toBeVisible();

    // The marked plates are kept on this device (S4, D3).
    await page.reload();
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await openPlates(page, "es");
    for (const plate of ["25", "20", "5", "2,5", "1,25"]) {
      await expect(
        page.getByRole("checkbox", { name: `${plate} kg`, exact: true }),
      ).not.toBeChecked();
    }
    for (const plate of ["15", "10"]) {
      await expect(page.getByRole("checkbox", { name: `${plate} kg`, exact: true })).toBeChecked();
    }

    // lb: the 45 lb bar and its own plates (S2, S3, D1).
    await units.getByRole("button", { name: "lb", exact: true }).click();
    await expect(units.getByRole("button", { name: "lb", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("radio", { name: "45 lb", exact: true })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "45 lb", exact: true })).toBeChecked();
    await page.getByRole("textbox", { name: "Peso total" }).fill("135");
    await expect(page.getByText("Por lado: 45", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Barra cargada con 135 lb: 45 por lado" }),
    ).toBeVisible();
  });

  test("while training, Plates opens with the set's weight and Use fills it (plate calculator T4, S1, S2, S7, D4)", async ({
    page,
  }) => {
    await seedPush(page);
    await trainPush(page);

    const weight = page.getByRole("textbox", { name: "Peso", exact: true });
    await weight.fill("61");
    const plates = page.getByRole("button", { name: PLATES_FOR_SET, exact: true });
    await expect(plates).toHaveText("Discos");

    // Escape closes it and leaves the weight as it was.
    await plates.click();
    const dialog = page.getByRole("dialog", { name: PLATES_FOR_SET });
    await expect(dialog.getByRole("textbox", { name: "Peso total" })).toHaveValue("61");
    await expect(dialog.getByRole("textbox", { name: "Peso total" })).toBeFocused();
    await expect(
      dialog.getByText("Barra: 20 kg. Puedes cambiarla, y tus discos, en Perfil."),
    ).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Usar 60 kg", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(weight).toHaveValue("61");
    await expect(plates).toBeFocused();

    // Use fills the set's weight with the load, and the set can be done.
    await plates.click();
    await dialog.getByRole("button", { name: "Usar 62,5 kg", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(weight).toHaveValue("62,5");
    await expect(page.getByRole("combobox", { name: "Unidad de peso" })).toHaveValue("kg");
    await page.getByRole("textbox", { name: "Repeticiones" }).fill("8");
    await page.getByRole("button", { name: "Serie hecha" }).click();
    await expect(page.getByRole("list", { name: "Series hechas" })).toHaveText(
      "Serie 1: 8 × 62,5 kg",
    );
  });

  test("the Profile calculator and the training dialog fit in 320 px (plate calculator T4, S1, S8)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await seedPush(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();

    await openPlates(page, "es");
    await page.getByRole("textbox", { name: "Peso total" }).fill("61");
    await expect(page.getByText("Más cerca por arriba: 62,5 kg", { exact: true })).toBeVisible();
    for (const name of ["Volver", "kg", "lb"]) {
      await expectWhole(page.getByRole("button", { name, exact: true }), 320);
    }
    for (const plate of ["25", "1,25"]) {
      await expectWhole(page.getByRole("checkbox", { name: `${plate} kg`, exact: true }), 320);
    }
    for (const drawing of await page.getByRole("img", { name: /^Barra cargada/ }).all()) {
      const box = await drawing.boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    }
    expect(await scrollWidth(page)).toBeLessThanOrEqual(320);

    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Rutinas", exact: true }).click();
    await page.getByRole("button", { name: /^\u2068Push\u2069 / }).click();
    await page.getByRole("button", { name: "Entrenar \u2068Push\u2069" }).click();
    await page.getByRole("textbox", { name: "Peso", exact: true }).fill("61");
    const plates = page.getByRole("button", { name: PLATES_FOR_SET, exact: true });
    await expectWhole(plates, 320);
    await plates.click();
    const dialog = page.getByRole("dialog", { name: PLATES_FOR_SET });
    await expect(dialog).toBeVisible();
    for (const name of ["Usar 60 kg", "Usar 62,5 kg", "Cancelar"]) {
      await expectWhole(dialog.getByRole("button", { name, exact: true }), 320);
    }
    expect(await scrollWidth(page)).toBeLessThanOrEqual(320);
  });
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("the Plate calculator speaks English (plate calculator T4, D5)", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();

    await openPlates(page, "en");
    await expect(page.getByRole("heading", { level: 1, name: "Plate calculator" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "20 kg", exact: true })).toBeChecked();
    const target = page.getByRole("textbox", { name: "Total weight" });
    await target.fill("100");
    await expect(page.getByText("Per side: 25 + 15", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Bar loaded to 100 kg: 25 + 15 per side" }),
    ).toBeVisible();
    await target.fill("61");
    await expect(
      page.getByText("That weight can't be loaded exactly with your plates."),
    ).toBeVisible();
    await expect(page.getByText("Nearest below: 60 kg", { exact: true })).toBeVisible();
    await expect(page.getByText("Nearest above: 62.5 kg", { exact: true })).toBeVisible();
    await expect(page.getByText("Per side: 20 + 1.25", { exact: true })).toBeVisible();

    await page
      .getByRole("group", { name: "Weight unit" })
      .getByRole("button", { name: "lb", exact: true })
      .click();
    await expect(page.getByRole("radio", { name: "45 lb", exact: true })).toBeChecked();
    await target.fill("135");
    await expect(page.getByText("Per side: 45", { exact: true })).toBeVisible();
    await expect(page.getByText("Bar", { exact: true })).toBeVisible();
    await expect(page.getByText("Plates you have", { exact: true })).toBeVisible();
  });
});
