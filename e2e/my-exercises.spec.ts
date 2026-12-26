import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** The fake signed-in user's stores (see fakeRoutineLibrary, fakeHistoryLog, fakeMuscleCorrections). */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
const CORRECTIONS_READ_KEY = "sportime.fakeExerciseMuscles.e2e-user.read";

const ISOLATE = (name: string) => `\u2068${name}\u2069`;
/** As long as a name can be, with nowhere to break it. */
const LONGEST = "Supercalifragilisticoespialidosoextremos";

/** More routines and sessions than the other screens load, each with an exercise of its own. */
const ROUTINES = Array.from({ length: 25 }, (_, at) => ({
  id: `r${at}`,
  name: `Rutina ${at}`,
  createdAt: 1_000 + at,
  stages: [{ exercises: [{ name: at === 0 ? "Zumba" : "press banca" }] }],
}));
const SESSIONS = Array.from({ length: 110 }, (_, at) => ({
  id: `s${at}`,
  routine: "Push",
  exercises: (at === 0 ? ["Malabares"] : at === 1 ? [LONGEST, "!!!"] : ["Press banca"]).map(
    (name) => ({ name, sets: [{ reps: 8 }] }),
  ),
  finishedAt: Date.UTC(2026, 0, 1, 15) + at * 86_400_000,
  activeMs: 1_800_000,
}));

const TEXT = {
  en: {
    profile: "Profile",
    title: "My exercises",
    count: (count: number) => `${count} exercises`,
    filter: "Only the ones not recognised",
    unknown: "3 exercises not recognised",
    unknownCount: (count: number) => `${count} exercises not recognised`,
    edit: (name: string) => `Edit ${ISOLATE(name)}'s muscles`,
    sheet: (name: string) => `Muscles of “${ISOLATE(name)}”`,
    forearms: "Forearms",
    primary: "Primary",
    save: "Save",
    row: ["Primary: Chest", "Secondary: Shoulders, Triceps", "automatic"],
    corrected: ["Malabares", "Primary: Forearms", "yours"],
    failed: "Your corrections could not be read, so this is only what the app detected.",
    tryAgain: "Try again",
    back: "Back",
    editStep: (name: string) => `Edit ${ISOLATE(name)}'s weight step`,
    stepSheet: (name: string) => `Weight step of “${ISOLATE(name)}”`,
    amount: "Go up by",
    ownStep: "Your weight step: 1.5 kg",
    useDefault: "Use the default",
  },
  es: {
    profile: "Perfil",
    title: "Mis ejercicios",
    count: (count: number) => `${count} ejercicios`,
    filter: "Solo los no reconocidos",
    unknown: "3 ejercicios no reconocidos",
    unknownCount: (count: number) => `${count} ejercicios no reconocidos`,
    edit: (name: string) => `Editar músculos de ${ISOLATE(name)}`,
    sheet: (name: string) => `Músculos de «${ISOLATE(name)}»`,
    forearms: "Antebrazos",
    primary: "Principal",
    save: "Guardar",
    row: ["Principal: Pecho", "Secundario: Hombros, Tríceps", "automático"],
    corrected: ["Malabares", "Principal: Antebrazos", "tuyo"],
    failed: "No se pudieron leer tus correcciones, así que esto es solo lo detectado por la app.",
    tryAgain: "Reintentar",
    back: "Volver",
    editStep: (name: string) => `Editar el incremento de peso de ${ISOLATE(name)}`,
    stepSheet: (name: string) => `Incremento de peso de «${ISOLATE(name)}»`,
    amount: "Cuánto subir",
    ownStep: "Tu incremento de peso: 1,5 kg",
    useDefault: "Usar el predeterminado",
  },
} as const;

/** Seeds the stores once per tab, before the app loads: a reload keeps what the test changed. */
const seed = (page: Page) =>
  page.addInitScript(
    (stored) => {
      if (sessionStorage.getItem("seeded")) return;
      for (const [name, value] of stored) localStorage.setItem(name, JSON.stringify(value));
      sessionStorage.setItem("seeded", "true");
    },
    [
      [ROUTINES_KEY, ROUTINES],
      [HISTORY_KEY, SESSIONS],
    ] as [string, unknown][],
  );

/** Neither the page nor an open dialog scrolls sideways, at the narrowest and at a common width. */
async function fits(page: Page) {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 640 });
    const overflow = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('main, [role="dialog"]')].map(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    );
    expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
  }
}

/** The tab bar does not cover what has the focus. */
const focusIsInSight = (page: Page) =>
  page.evaluate(() => {
    const { left, top, width, height } = document.activeElement!.getBoundingClientRect();
    const seen = document.elementFromPoint(left + width / 2, top + height / 2);
    return document.activeElement!.contains(seen);
  });

for (const language of ["en", "es"] as const) {
  test.describe(`My exercises (muscle-map T4b, D13), ${language}`, () => {
    test.use({
      locale: language === "en" ? "en-US" : "es-AR",
      viewport: { width: 320, height: 640 },
    });
    const t = TEXT[language];
    const open = async (page: Page) => {
      await page.goto("/");
      await openTab(page, t.profile);
      await page.getByRole("button", { name: t.title, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeFocused();
    };

    test("lists those of every routine and session; one corrected leaves the ones not recognised, and stays corrected; it all fits 320 and 390 px", async ({
      page,
    }) => {
      await seed(page);
      await open(page);
      const main = page.getByRole("main");
      const status = main.getByRole("status");
      const rows = main.getByRole("listitem");
      const parts = (name: string) => rows.filter({ hasText: name }).locator("[data-part]");
      const pencil = (name: string) => main.getByRole("button", { name: t.edit(name) });
      await expect(status).toHaveText(t.count(5));
      await expect(rows.locator('[data-part="name"]')).toHaveText([
        "!!!",
        "Malabares",
        "Press banca",
        LONGEST,
        "Zumba",
      ]);
      await expect(parts("Press banca")).toHaveText(["Press banca", ...t.row]);
      await expect(rows.filter({ hasText: "!!!" }).getByRole("button")).toHaveCount(0);
      await fits(page);

      // No control is smaller than the ones next to it: the ✎ as the session's, the filter as Back.
      const height = async (control: ReturnType<typeof pencil>) =>
        (await control.boundingBox())!.height;
      const filter = main.getByRole("checkbox", { name: t.filter });
      expect(await height(pencil(LONGEST))).toBeGreaterThanOrEqual(48);
      expect(await height(filter.locator(".."))).toBeGreaterThanOrEqual(48);
      expect(await height(main.getByRole("button", { name: t.back }))).toBeGreaterThanOrEqual(48);

      await filter.check();
      await expect(status).toHaveText(t.unknownCount(4));
      await expect(rows).toHaveCount(4);
      await pencil("Malabares").click();
      const sheet = page.getByRole("dialog", { name: t.sheet("Malabares") });
      await expect(sheet).toBeVisible();
      await fits(page);
      await sheet
        .getByRole("group", { name: t.forearms, exact: true })
        .getByRole("radio", { name: t.primary, exact: true })
        .check();
      await sheet.getByRole("button", { name: t.save, exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(status).toHaveText(t.unknown);
      await expect(pencil(LONGEST)).toBeFocused();
      expect(await focusIsInSight(page)).toBe(true);
      await fits(page);

      // After a reload it is still the user's; going back returns to Profile.
      await open(page);
      await expect(parts("Malabares")).toHaveText([...t.corrected]);
      await main.getByRole("button", { name: t.back }).click();
      await expect(page.getByRole("heading", { level: 1, name: t.profile })).toBeFocused();
    });

    test("edits each one's weight step beside its muscles, and shows the user's own only; it fits 320 and 390 px (next-weight T3, D11)", async ({
      page,
    }) => {
      await seed(page);
      await open(page);
      const main = page.getByRole("main");
      const rows = main.getByRole("listitem");
      const edit = main.getByRole("button", { name: t.editStep(LONGEST) });
      const sheet = page.getByRole("dialog", { name: t.stepSheet(LONGEST) });
      const note = rows.locator('[data-part="note"]');
      await expect(main.getByRole("status")).toHaveText(t.count(5));
      await expect(note).toHaveCount(0);
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 640 });
        const size = async (control: typeof edit) => {
          const { width: across, height } = (await control.boundingBox())!;
          return [across, height];
        };
        const pencil = await size(main.getByRole("button", { name: t.edit(LONGEST) }));
        expect(pencil).toEqual([48, 48]);
        expect(await size(edit)).toEqual(pencil);
      }
      await edit.click();
      await fits(page);
      await sheet.getByRole("textbox", { name: t.amount }).fill("1,5");
      await page.keyboard.press("Enter");
      await expect(sheet).toHaveCount(0);
      await expect(edit).toBeFocused();
      expect(await focusIsInSight(page)).toBe(true);
      await expect(note).toHaveText([t.ownStep]);
      await expect(rows.filter({ hasText: LONGEST })).toContainText(t.ownStep);
      await fits(page);

      await open(page);
      await expect(note).toHaveText([t.ownStep]);
      await edit.click();
      await sheet.getByRole("button", { name: t.useDefault }).click();
      await expect(note).toHaveCount(0);
      await expect(edit).toBeFocused();
    });

    test("says when the corrections could not be read, and reads them again; it fits 320 and 390 px", async ({
      page,
    }) => {
      await seed(page);
      await page.addInitScript((read) => {
        localStorage.setItem(read, "failed");
      }, CORRECTIONS_READ_KEY);
      await open(page);
      const main = page.getByRole("main");
      await expect(main.getByRole("alert")).toHaveText(t.failed);
      await fits(page);
      await page.evaluate((read) => {
        localStorage.removeItem(read);
      }, CORRECTIONS_READ_KEY);
      await main.getByRole("button", { name: t.tryAgain }).click();
      await expect(main.getByRole("alert")).toHaveCount(0);
      await expect(main.getByRole("status")).toHaveText(t.count(5));
    });
  });
}
