import { expect, test, type Page } from "@playwright/test";
import { openBody } from "./helpers";

/** The fake signed-in user's body log (see fakeBodyLog). */
const BODY_KEY = "sportime.fakeBody.e2e-user";
/** kg/cm or lb/in on this device (D3). */
const UNITS_KEY = "sportime.bodyUnits";

/** Buenos Aires is UTC-3 all year, so "today" and every day below are exact (S4, D2). */
const TIME_ZONE = "America/Argentina/Buenos_Aires";
/** Pinned in the browser: 2026-12-09 12:00 in Buenos Aires, so today is 2026-12-09. */
const NOW = Date.UTC(2026, 11, 9, 15, 0);

interface Entry {
  date: string;
  weightG?: number;
  waistMm?: number;
  chestMm?: number;
  hipsMm?: number;
  armMm?: number;
  thighMm?: number;
}

/** Pins the clock and seeds the body log (with the fake's ids) and units once, before the app loads. */
const seed = async (
  page: Page,
  { body = [], units }: { body?: readonly Entry[]; units?: "metric" | "imperial" } = {},
) => {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(
    ({ key, body, unitsKey, units }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify(body));
        if (units) localStorage.setItem(unitsKey, units);
        sessionStorage.setItem("seeded", "true");
      }
    },
    {
      key: BODY_KEY,
      body: body.map((entry, index) => ({ ...entry, id: `seed-${index}` })),
      unitsKey: UNITS_KEY,
      units,
    },
  );
};

/** What the fake store really holds, by day, without the fake's ids. */
const storedBody = (page: Page) =>
  page.evaluate((key) => {
    const items = JSON.parse(localStorage.getItem(key) ?? "[]") as (Entry & { id: string })[];
    return items
      .map(({ id: _id, ...entry }) => entry)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, BODY_KEY);

const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const dateField = (page: Page, name = "Fecha") => page.getByLabel(name, { exact: true });
const entries = (page: Page, name = "Registros") =>
  page.getByRole("list", { name }).getByRole("listitem");
const chart = (page: Page) => page.getByRole("img");

async function openPage(page: Page, language: "en" | "es" = "es") {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: language === "es" ? /^Iniciar/ : /^Start/ }),
  ).toBeVisible();
  await openBody(page, language);
  await expect(
    page.getByRole("heading", { level: 1, name: language === "es" ? "Mi cuerpo" : "My body" }),
  ).toBeVisible();
}

test.use({ timezoneId: TIME_ZONE });

test.describe("en español", () => {
  test.use({ locale: "es-AR" });

  test("Mi cuerpo saves a day, replaces it, edits and deletes entries (S1, S3-S5, S7)", async ({
    page,
  }) => {
    await seed(page);
    await openPage(page);
    await expect(page.getByText(/^Todavía no hay registros/)).toBeVisible();
    // Today by default, and no later day can be chosen (S4).
    await expect(dateField(page)).toHaveValue("2026-12-09");
    await expect(dateField(page)).toHaveAttribute("max", "2026-12-09");

    await field(page, "Peso (kg)").fill("80,5");
    await field(page, "Cintura (cm)").fill("81,3");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect
      .poll(() => storedBody(page))
      .toEqual([{ date: "2026-12-09", weightG: 80_500, waistMm: 813 }]);
    await expect(page.getByRole("status")).toHaveText("Se guardó el registro del 9 dic 2026.");
    await expect(entries(page)).toHaveCount(1);
    await expect(entries(page).first()).toContainText("9 dic 2026");
    await expect(entries(page).first()).toContainText("Peso 80,5 kg · Cintura 81,3 cm");
    // One entry is a single point: the chart says it in words.
    await expect(chart(page)).toHaveCount(0);
    await expect(page.getByText(/^Un solo registro: 80,5 kg/)).toBeVisible();

    // A past day (S4) gives the chart a line.
    await dateField(page).fill("2026-12-01");
    await field(page, "Peso (kg)").fill("82");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect
      .poll(() => storedBody(page))
      .toEqual([
        { date: "2026-12-09", weightG: 80_500, waistMm: 813 },
        { date: "2026-12-01", weightG: 82_000 },
      ]);
    await expect(chart(page)).toHaveAccessibleName("Peso: de 82 kg a 80,5 kg en 2 registros");
    await expect(chart(page).locator("circle")).toHaveCount(2);
    // Newest first.
    await expect(entries(page).nth(0)).toContainText("9 dic 2026");
    await expect(entries(page).nth(1)).toContainText("1 dic 2026");

    // The same day again replaces the whole entry (S3, D2): one entry, the waist is gone.
    await expect(dateField(page)).toHaveValue("2026-12-09");
    await field(page, "Peso (kg)").fill("79");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Se reemplazó el registro del 9 dic 2026.");
    await expect
      .poll(() => storedBody(page))
      .toEqual([
        { date: "2026-12-09", weightG: 79_000 },
        { date: "2026-12-01", weightG: 82_000 },
      ]);
    await expect(entries(page)).toHaveCount(2);
    await expect(entries(page).first()).toContainText("Peso 79 kg");
    await expect(entries(page).first()).not.toContainText("Cintura");
    await expect(chart(page)).toHaveAccessibleName("Peso: de 82 kg a 79 kg en 2 registros");

    // Edit loads the day into the form (S7).
    await page.getByRole("button", { name: "Editar el registro del 1 dic 2026" }).click();
    await expect(
      page.getByRole("heading", { name: "Editando el registro del 1 dic 2026" }),
    ).toBeVisible();
    await expect(dateField(page)).toHaveValue("2026-12-01");
    await expect(field(page, "Peso (kg)")).toHaveValue("82,0");
    await expect(field(page, "Cintura (cm)")).toHaveValue("");
    await field(page, "Peso (kg)").fill("81");
    await field(page, "Muslo (cm)").fill("58,1");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect
      .poll(() => storedBody(page))
      .toEqual([
        { date: "2026-12-09", weightG: 79_000 },
        { date: "2026-12-01", weightG: 81_000, thighMm: 581 },
      ]);
    await expect(entries(page)).toHaveCount(2);

    // Delete asks first; Cancel keeps the entry (S7).
    const deleteFirst = page.getByRole("button", { name: "Eliminar el registro del 1 dic 2026" });
    await deleteFirst.click();
    const dialog = page.getByRole("alertdialog", { name: "¿Eliminar el registro del 1 dic 2026?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await storedBody(page)).toHaveLength(2);
    await deleteFirst.click();
    await dialog.getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect.poll(() => storedBody(page)).toEqual([{ date: "2026-12-09", weightG: 79_000 }]);
    await expect(entries(page)).toHaveCount(1);
    await expect(entries(page).first()).toContainText("9 dic 2026");
    await expect(chart(page)).toHaveCount(0);
  });

  test("lb/in shows values converted and saves typed values converted once (S2, D1, D3)", async ({
    page,
  }) => {
    await seed(page, { body: [{ date: "2026-12-08", weightG: 80_500, thighMm: 581 }] });
    await openPage(page);
    await expect(entries(page).first()).toContainText("Peso 80,5 kg · Muslo 58,1 cm");

    const units = page.getByRole("group", { name: "Unidades" });
    await units.getByRole("button", { name: "lb/in" }).click();
    await expect(units.getByRole("button", { name: "lb/in" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(entries(page).first()).toContainText("Peso 177,5 lb · Muslo 22,9 in");
    await expect(field(page, "Peso (lb)")).toBeVisible();
    await expect(field(page, "Cintura (in)")).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), UNITS_KEY)).toBe("imperial");

    await field(page, "Peso (lb)").fill("177,4");
    await field(page, "Cintura (in)").fill("32");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect
      .poll(() => storedBody(page))
      .toEqual([
        { date: "2026-12-09", weightG: 80_467, waistMm: 813 },
        { date: "2026-12-08", weightG: 80_500, thighMm: 581 },
      ]);
    await expect(entries(page).first()).toContainText("Peso 177,4 lb · Cintura 32 in");

    // The preference stays on this device after a reload.
    await page.reload();
    await openBody(page, "es");
    await expect(entries(page).first()).toContainText("Peso 177,4 lb");
  });

  test("switching units and saving untouched edge values keeps them exactly (L8 d, D1)", async ({
    page,
  }) => {
    const EDGES: Entry[] = [
      { date: "2026-12-08", weightG: 20_000, waistMm: 100, chestMm: 3_000 },
      { date: "2026-12-07", weightG: 400_000, hipsMm: 3_000, armMm: 100, thighMm: 100 },
    ];
    await seed(page, { body: EDGES });
    await openPage(page);
    const units = page.getByRole("group", { name: "Unidades" });
    const save = page.getByRole("button", { name: "Guardar", exact: true });

    // Edited in kg/cm, switched to lb/in, saved untouched.
    await page.getByRole("button", { name: "Editar el registro del 8 dic 2026" }).click();
    await expect(field(page, "Peso (kg)")).toHaveValue("20,0");
    await units.getByRole("button", { name: "lb/in" }).click();
    await expect(field(page, "Peso (lb)")).toHaveValue("44,1");
    // 100 mm reads "3,9 in", which typed would be 99 mm and out of range (L4).
    await expect(field(page, "Cintura (in)")).toHaveValue("3,9");
    await expect(field(page, "Pecho (in)")).toHaveValue("118,1");
    await save.click();
    await expect(page.getByText(/^Escribe/)).toHaveCount(0);
    await expect.poll(() => storedBody(page)).toEqual(EDGES);
    // The save went through: the form is no longer editing that day.
    await expect(page.getByRole("heading", { name: /^Editando/ })).toHaveCount(0);

    // Edited in lb/in, switched to kg/cm and back, saved untouched.
    await page.getByRole("button", { name: "Editar el registro del 7 dic 2026" }).click();
    await expect(field(page, "Peso (lb)")).toHaveValue("881,8");
    await expect(field(page, "Brazo (in)")).toHaveValue("3,9");
    await units.getByRole("button", { name: "kg/cm" }).click();
    await expect(field(page, "Peso (kg)")).toHaveValue("400,0");
    await expect(field(page, "Cadera (cm)")).toHaveValue("300,0");
    await expect(field(page, "Brazo (cm)")).toHaveValue("10,0");
    await units.getByRole("button", { name: "lb/in" }).click();
    await expect(field(page, "Muslo (in)")).toHaveValue("3,9");
    await save.click();
    await expect(page.getByText(/^Escribe/)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /^Editando/ })).toHaveCount(0);
    await expect.poll(() => storedBody(page)).toEqual(EDGES);

    // Edited and saved in kg/cm after switching back.
    await units.getByRole("button", { name: "kg/cm" }).click();
    await page.getByRole("button", { name: "Editar el registro del 8 dic 2026" }).click();
    await save.click();
    await expect(page.getByRole("heading", { name: /^Editando/ })).toHaveCount(0);
    await expect.poll(() => storedBody(page)).toEqual(EDGES);
    await expect(entries(page).nth(0)).toContainText("Peso 20 kg · Cintura 10 cm · Pecho 300 cm");
  });

  test("a future, impossible or empty date is refused with a message and saves nothing (L8 e, S4)", async ({
    page,
  }) => {
    await seed(page);
    await openPage(page);
    const save = page.getByRole("button", { name: "Guardar", exact: true });
    await field(page, "Peso (kg)").fill("80");

    const refused = async (message: string) => {
      await save.click();
      await expect(page.getByText(message, { exact: true })).toBeVisible();
      await expect(dateField(page)).toHaveAttribute("aria-invalid", "true");
      await expect(field(page, "Peso (kg)")).toHaveValue("80");
      // Give a stray write the time to land.
      await page.waitForTimeout(300);
      expect(await storedBody(page)).toEqual([]);
      await expect(entries(page)).toHaveCount(0);
    };

    // The form does not let the browser enforce `max`, so the app must.
    await dateField(page).fill("2026-12-10");
    await refused("Elige hoy o una fecha anterior.");

    await dateField(page).fill("");
    await refused("Elige una fecha válida.");

    // Set by script: the browser itself turns an impossible date into an empty one.
    await dateField(page).evaluate((input: HTMLInputElement) => {
      // The prototype's setter, so React sees a change it did not make itself.
      Reflect.set(HTMLInputElement.prototype, "value", "2026-02-30", input);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await refused("Elige una fecha válida.");

    // A tampered page: the field turned into plain text accepts anything typed.
    await dateField(page).evaluate((input: HTMLInputElement) => {
      input.type = "text";
    });
    for (const [typed, message] of [
      ["2026-02-30", "Elige una fecha válida."],
      ["2026-13-01", "Elige una fecha válida."],
      ["9 dic 2026", "Elige una fecha válida."],
      ["2027-01-01", "Elige hoy o una fecha anterior."],
    ] as const) {
      await dateField(page).fill(typed);
      await refused(message);
    }

    // The same form with a real day saves, so the refusals above were the date's doing.
    await dateField(page).fill("2026-02-28");
    await save.click();
    await expect.poll(() => storedBody(page)).toEqual([{ date: "2026-02-28", weightG: 80_000 }]);
  });

  test("the measure and 30 d / 90 d / Todo change the plotted points (S6, D5)", async ({
    page,
  }) => {
    await seed(page, {
      body: [
        { date: "2026-06-01", weightG: 85_000, waistMm: 850, chestMm: 1_000 },
        { date: "2026-10-01", weightG: 82_000, waistMm: 820 },
        // Exactly 30 days before 2026-12-09: inside 30 d.
        { date: "2026-11-09", weightG: 81_000 },
        { date: "2026-11-08", thighMm: 600 },
        { date: "2026-12-08", weightG: 80_000, waistMm: 800 },
      ],
    });
    await openPage(page);
    const measure = page.getByRole("combobox", { name: "Medida" });
    const period = page.getByRole("group", { name: "Periodo" });
    const plotted = async (name: string, points: number) => {
      await expect(chart(page)).toHaveAccessibleName(name);
      await expect(chart(page).locator("circle")).toHaveCount(points);
    };

    // Only measured values can be chosen; Todo is the default.
    await expect(measure.getByRole("option")).toHaveText(["Peso", "Cintura", "Pecho", "Muslo"]);
    await expect(measure).toHaveValue("weight");
    await expect(period.getByRole("button", { name: "Todo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await plotted("Peso: de 85 kg a 80 kg en 4 registros", 4);
    await period.getByRole("button", { name: "90 d" }).click();
    await plotted("Peso: de 82 kg a 80 kg en 3 registros", 3);
    await period.getByRole("button", { name: "30 d" }).click();
    await plotted("Peso: de 81 kg a 80 kg en 2 registros", 2);

    await measure.selectOption({ label: "Cintura" });
    // One point in the range: no line, said in words.
    await expect(chart(page)).toHaveCount(0);
    await expect(page.getByText(/^Un solo registro: 80 cm/)).toBeVisible();
    await period.getByRole("button", { name: "90 d" }).click();
    await plotted("Cintura: de 82 cm a 80 cm en 2 registros", 2);
    await period.getByRole("button", { name: "Todo" }).click();
    await plotted("Cintura: de 85 cm a 80 cm en 3 registros", 3);

    await measure.selectOption({ label: "Pecho" });
    await period.getByRole("button", { name: "30 d" }).click();
    await expect(chart(page)).toHaveCount(0);
    await expect(
      page.getByText("No hay registros de esta medida en este periodo.", { exact: true }),
    ).toBeVisible();

    // 2026-11-08 is 31 days back: outside 30 d, inside 90 d.
    await measure.selectOption({ label: "Muslo" });
    await expect(page.getByText("No hay registros de esta medida en este periodo.")).toBeVisible();
    await period.getByRole("button", { name: "90 d" }).click();
    await expect(page.getByText(/^Un solo registro: 60 cm/)).toBeVisible();

    // The chart follows the preferred units.
    await measure.selectOption({ label: "Peso" });
    await page
      .getByRole("group", { name: "Unidades" })
      .getByRole("button", { name: "lb/in" })
      .click();
    await plotted("Peso: de 180,8 lb a 176,4 lb en 3 registros", 3);
  });

  test("Mi cuerpo fits in 320 px, with a chart and with every field showing an error (L8 g)", async ({
    page,
  }) => {
    await seed(page, {
      body: [
        { date: "2026-12-01", weightG: 82_000, waistMm: 820 },
        { date: "2026-12-08", weightG: 80_000, waistMm: 800, thighMm: 600 },
      ],
    });
    await page.setViewportSize({ width: 320, height: 640 });
    await openPage(page);
    await expect(chart(page)).toBeVisible();

    const fits = async (names: readonly (string | RegExp)[]) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      );
      for (const name of names) {
        const button = page.getByRole("button", { name, exact: true });
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 1 });
        const box = (await button.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
      }
    };
    const buttons = [
      "Volver",
      "Ayuda: Mi cuerpo",
      "kg/cm",
      "lb/in",
      "30 d",
      "90 d",
      "Todo",
      "Guardar",
      "Editar el registro del 8 dic 2026",
      "Eliminar el registro del 8 dic 2026",
      "Editar el registro del 1 dic 2026",
      "Eliminar el registro del 1 dic 2026",
    ];
    await fits(buttons);
    const chartBox = (await chart(page).boundingBox())!;
    expect(chartBox.x + chartBox.width).toBeLessThanOrEqual(320);

    await dateField(page).fill("2026-12-10");
    const typed = {
      "Peso (kg)": "9999",
      "Cintura (cm)": "abc",
      "Pecho (cm)": "1,25",
      "Cadera (cm)": "5",
      "Brazo (cm)": "300,1",
      "Muslo (cm)": "-5",
    };
    for (const [name, value] of Object.entries(typed)) await field(page, name).fill(value);
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(dateField(page)).toHaveAttribute("aria-invalid", "true");
    for (const name of Object.keys(typed)) {
      await expect(field(page, name)).toHaveAttribute("aria-invalid", "true");
    }
    const errors = page.locator("p").filter({ hasText: /^(Elige|Escribe)/ });
    await expect(errors).toHaveCount(7);
    for (const error of await errors.all()) {
      const box = (await error.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    await fits(buttons);
    expect(await storedBody(page)).toHaveLength(2);
  });
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("My body has English labels, messages and chart text (S5, S6)", async ({ page }) => {
    await seed(page, { body: [{ date: "2026-12-01", weightG: 82_000 }] });
    await openPage(page, "en");
    for (const name of [
      "Weight (kg)",
      "Waist (cm)",
      "Chest (cm)",
      "Hips (cm)",
      "Arm (cm)",
      "Thigh (cm)",
    ]) {
      await expect(field(page, name)).toBeVisible();
    }
    await expect(dateField(page, "Date")).toHaveValue("2026-12-09");
    await expect(page.getByRole("heading", { name: "New entry" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Units" })).toBeVisible();

    await dateField(page, "Date").fill("2026-12-10");
    await field(page, "Weight (kg)").fill("abc");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Choose today or an earlier date.", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Enter a number with up to one decimal, like 80.5.", { exact: true }),
    ).toBeVisible();

    await dateField(page, "Date").fill("2026-12-09");
    await field(page, "Weight (kg)").fill("80.5");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect
      .poll(() => storedBody(page))
      .toEqual([
        { date: "2026-12-09", weightG: 80_500 },
        { date: "2026-12-01", weightG: 82_000 },
      ]);
    await expect(entries(page, "Entries").first()).toContainText("Dec 9, 2026");
    await expect(entries(page, "Entries").first()).toContainText("Weight 80.5 kg");
    await expect(page.getByRole("heading", { name: "Over time" })).toBeVisible();
    await expect(chart(page)).toHaveAccessibleName("Weight: from 82 kg to 80.5 kg in 2 entries");
    const period = page.getByRole("group", { name: "Period" });
    await expect(period.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("combobox", { name: "Measure" })).toHaveValue("weight");

    await page.getByRole("button", { name: "Delete the entry for Dec 1, 2026" }).click();
    await page
      .getByRole("alertdialog", { name: "Delete the entry for Dec 1, 2026?" })
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect.poll(() => storedBody(page)).toEqual([{ date: "2026-12-09", weightG: 80_500 }]);
  });
});
