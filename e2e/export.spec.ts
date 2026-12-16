import { readFile } from "node:fs/promises";
import { expect, test, type Download, type Page } from "@playwright/test";
import { openExport } from "./helpers";

/** The fake signed-in user's history (see fakeAuthGateway and fakeHistoryLog). */
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
/** The fake signed-in user's body log (see fakeBodyLog). */
const BODY_KEY = "sportime.fakeBody.e2e-user";

/**
 * Every test runs in Buenos Aires (UTC-3 all year, no daylight saving), so the CSV's and JSON's
 * local times and offsets are exact strings (D2, D3).
 */
const TIME_ZONE = "America/Argentina/Buenos_Aires";

/** The export's moment, pinned in the browser: 2026-12-09 12:00 in Buenos Aires (D4). */
const NOW = Date.UTC(2026, 11, 9, 15, 0);

/** 2026-12-09 10:30:00.123 in Buenos Aires; the milliseconds show only in the JSON (D3). */
const ROUTINE_AT = Date.UTC(2026, 11, 9, 13, 30) + 123;
/** 2026-12-09 08:00 in Buenos Aires. */
const TIMER_AT = Date.UTC(2026, 11, 9, 11, 0);

/** Starts with `=` and holds `;` and `"`: a spreadsheet must neither run it nor split it (D1). */
const HOSTILE = '=SUMA(1;2) "Pecho"';

const ROUTINE_SESSION = {
  id: "routine-1",
  routine: HOSTILE,
  exercises: [
    {
      name: "Press banca",
      sets: [
        { reps: 8, weight: 62.5, weightUnit: "kg" },
        { reps: 10, weight: 135, weightUnit: "lb" },
      ],
    },
    // A set with only reps, and one with nothing logged, keep their rows (D2).
    { name: "Dominadas", sets: [{ reps: 12 }, {}] },
  ],
  finishedAt: ROUTINE_AT,
  activeMs: 1_800_400,
};

const TIMER_SESSION = {
  id: "timer-1",
  config: {
    mode: "tabata",
    prepareSeconds: 10,
    workSeconds: 20,
    restSeconds: 10,
    rounds: 8,
    sets: 1,
    setRestSeconds: 0,
  },
  finishedAt: TIMER_AT,
  activeMs: 240_000,
  marks: 3,
};

/** Seeded oldest first, so the export's newest-first order is its own doing. */
const SESSIONS = [TIMER_SESSION, ROUTINE_SESSION];

/** Stored oldest first, with the fake's ids, so the export's newest-first order is its own doing. */
const BODY = [
  { id: "b1", date: "2026-11-30", waistMm: 813 },
  { id: "b2", date: "2026-12-08", weightG: 80_500, thighMm: 581 },
];

/**
 * Pins the browser's clock at NOW and seeds the history, and optionally the body log and the
 * unit preference, once, before the app loads.
 */
const seed = async (
  page: Page,
  sessions: readonly object[] = SESSIONS,
  { body = [], units }: { body?: readonly object[]; units?: string } = {},
) => {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(
    ({ key, sessions, bodyKey, body, units }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify(sessions));
        localStorage.setItem(bodyKey, JSON.stringify(body));
        if (units) localStorage.setItem("sportime.bodyUnits", units);
        sessionStorage.setItem("seeded", "true");
      }
    },
    { key: HISTORY_KEY, sessions, bodyKey: BODY_KEY, body, units },
  );
};

/** Clicks a download button and returns the file the browser saved, by name and bytes. */
const downloadFrom = async (page: Page, button: string) => {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: button, exact: true }).click(),
  ]);
  return { name: download.suggestedFilename(), bytes: await bytesOf(download) };
};

const bytesOf = async (download: Download) => {
  const path = await download.path();
  return readFile(path);
};

const BOM = [0xef, 0xbb, 0xbf];

test.use({ timezoneId: TIME_ZONE });

test.describe("en español", () => {
  test.use({ locale: "es-AR" });

  test("Exportar mis datos downloads the whole history as CSV and JSON (data-export T4, S1-S3, S5, S6, D1-D4, D7)", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();

    await openExport(page, "es");
    await expect(page.getByRole("heading", { level: 1, name: "Exportar mis datos" })).toBeVisible();
    await expect(page.getByText(/necesitas conexión/)).toBeVisible();

    const csv = await downloadFrom(page, "Descargar CSV");
    expect(csv.name).toBe("sportime-2026-12-09.csv");
    expect([...csv.bytes.subarray(0, 3)]).toEqual(BOM);
    expect(csv.bytes.toString("utf8")).toBe(
      "\uFEFF" +
        [
          "Fecha,Tipo,Nombre,Ejercicio,Serie,Repeticiones,Peso,Unidad,Duración (s)",
          `2026-12-09T10:30:00-03:00,Rutina,"'=SUMA(1;2) ""Pecho""",Press banca,1,8,"62,5",kg,1800`,
          `2026-12-09T10:30:00-03:00,Rutina,"'=SUMA(1;2) ""Pecho""",Press banca,2,10,135,lb,1800`,
          `2026-12-09T10:30:00-03:00,Rutina,"'=SUMA(1;2) ""Pecho""",Dominadas,1,12,,,1800`,
          `2026-12-09T10:30:00-03:00,Rutina,"'=SUMA(1;2) ""Pecho""",Dominadas,2,,,,1800`,
          "2026-12-09T08:00:00-03:00,Timer,Tabata,,,,,,240",
        ].join("\r\n") +
        "\r\n",
    );
    await expect(page.getByRole("status")).toHaveText("Se exportaron 2 sesiones.");

    const json = await downloadFrom(page, "Descargar JSON");
    expect(json.name).toBe("sportime-2026-12-09.json");
    const text = json.bytes.toString("utf8");
    // Pretty-printed with two spaces (D3).
    expect(text.startsWith('{\n  "app": "SporTime",\n  "version": 2,\n')).toBe(true);
    expect(JSON.parse(text)).toEqual({
      app: "SporTime",
      version: 2,
      exportedAt: "2026-12-09T12:00:00.000-03:00",
      sessions: [
        {
          id: "routine-1",
          type: "routine",
          finishedAt: "2026-12-09T10:30:00.123-03:00",
          finishedAtMs: ROUTINE_AT,
          activeMs: 1_800_400,
          routine: HOSTILE,
          exercises: ROUTINE_SESSION.exercises,
        },
        {
          id: "timer-1",
          type: "timer",
          finishedAt: "2026-12-09T08:00:00.000-03:00",
          finishedAtMs: TIMER_AT,
          activeMs: 240_000,
          marks: 3,
          config: TIMER_SESSION.config,
        },
      ],
      body: [],
    });
    await expect(page.getByRole("status")).toHaveText(
      "Se exportaron 2 sesiones y 0 registros de medidas.",
    );
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("Descargar medidas (CSV) and the JSON carry the body log (body log T4, S9, D7)", async ({
    page,
  }) => {
    await seed(page, [], { body: BODY });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();

    await openExport(page, "es");
    await expect(page.getByText(/El JSON incluye también tu peso y tus medidas/)).toBeVisible();
    const csv = await downloadFrom(page, "Descargar medidas (CSV)");
    expect(csv.name).toBe("sportime-cuerpo-2026-12-09.csv");
    expect([...csv.bytes.subarray(0, 3)]).toEqual(BOM);
    expect(csv.bytes.toString("utf8")).toBe(
      "\uFEFF" +
        [
          "Fecha,Peso (kg),Cintura (cm),Pecho (cm),Cadera (cm),Brazo (cm),Muslo (cm)",
          '2026-12-08,"80,5",,,,,"58,1"',
          '2026-11-30,,"81,3",,,,',
        ].join("\r\n") +
        "\r\n",
    );
    await expect(page.getByRole("status")).toHaveText("Se exportaron 2 registros de medidas.");

    const json = await downloadFrom(page, "Descargar JSON");
    expect(json.name).toBe("sportime-2026-12-09.json");
    expect(JSON.parse(json.bytes.toString("utf8"))).toEqual({
      app: "SporTime",
      version: 2,
      exportedAt: "2026-12-09T12:00:00.000-03:00",
      sessions: [],
      body: [
        { date: "2026-12-08", weightG: 80_500, weightKg: 80.5, thighMm: 581, thighCm: 58.1 },
        { date: "2026-11-30", waistMm: 813, waistCm: 81.3 },
      ],
    });
    await expect(page.getByRole("status")).toHaveText(
      "Se exportaron 0 sesiones y 2 registros de medidas.",
    );
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("an empty history downloads nothing and says so (data-export T4, D7)", async ({ page }) => {
    await seed(page, []);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    const downloads: Download[] = [];
    page.on("download", (download) => downloads.push(download));

    await openExport(page, "es");
    await page.getByRole("button", { name: "Descargar CSV", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("No hay sesiones para exportar.");
    await page.getByRole("button", { name: "Descargar JSON", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("No hay sesiones ni medidas para exportar.");
    await page.getByRole("button", { name: "Descargar medidas (CSV)", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("No hay medidas para exportar.");
    // A download would have started by now; give a late one the chance to show up.
    await page.waitForTimeout(1_000);
    expect(downloads).toHaveLength(0);
  });

  test("the Export page fits in 320 px (data-export T4, D7)", async ({ page }) => {
    await seed(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();

    await openExport(page, "es");
    await downloadFrom(page, "Descargar CSV");
    await expect(page.getByRole("status")).toHaveText("Se exportaron 2 sesiones.");
    for (const name of ["Volver", "Descargar CSV", "Descargar JSON", "Descargar medidas (CSV)"]) {
      const button = page.getByRole("button", { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      const box = await button.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("Export my data writes a comma-separated CSV with English headers (data-export T4, S6, D1)", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();

    await openExport(page, "en");
    await expect(page.getByRole("heading", { level: 1, name: "Export my data" })).toBeVisible();
    const csv = await downloadFrom(page, "Download CSV");
    expect(csv.name).toBe("sportime-2026-12-09.csv");
    expect(csv.bytes.toString("utf8")).toBe(
      "\uFEFF" +
        [
          "Date,Type,Name,Exercise,Set,Reps,Weight,Unit,Duration (s)",
          `2026-12-09T10:30:00-03:00,Routine,"'=SUMA(1;2) ""Pecho""",Press banca,1,8,62.5,kg,1800`,
          `2026-12-09T10:30:00-03:00,Routine,"'=SUMA(1;2) ""Pecho""",Press banca,2,10,135,lb,1800`,
          `2026-12-09T10:30:00-03:00,Routine,"'=SUMA(1;2) ""Pecho""",Dominadas,1,12,,,1800`,
          `2026-12-09T10:30:00-03:00,Routine,"'=SUMA(1;2) ""Pecho""",Dominadas,2,,,,1800`,
          "2026-12-09T08:00:00-03:00,Timer,Tabata,,,,,,240",
        ].join("\r\n") +
        "\r\n",
    );
    await expect(page.getByRole("status")).toHaveText("Exported 2 sessions.");
  });

  test("Download measurements (CSV) writes lb and in when that is the preference (body log T4, S9, D7)", async ({
    page,
  }) => {
    await seed(page, [], { body: BODY, units: "imperial" });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();

    await openExport(page, "en");
    const csv = await downloadFrom(page, "Download measurements (CSV)");
    expect(csv.name).toBe("sportime-body-2026-12-09.csv");
    expect(csv.bytes.toString("utf8")).toBe(
      "\uFEFF" +
        [
          "Date,Weight (lb),Waist (in),Chest (in),Hips (in),Arm (in),Thigh (in)",
          "2026-12-08,177.5,,,,,22.9",
          "2026-11-30,,32.0,,,,",
        ].join("\r\n") +
        "\r\n",
    );
    await expect(page.getByRole("status")).toHaveText("Exported 2 measurement entries.");
  });
});
