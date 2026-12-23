import { expect, test, type Locator, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** The fake signed-in user's history and corrections (see fakeHistoryLog, fakeMuscleCorrections). */
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
const CORRECTIONS_KEY = "sportime.fakeExerciseMuscles.e2e-user";
/** How the fake store answers a read: "loading", "failed", "cached", or the server when empty. */
const READ_KEY = `${CORRECTIONS_KEY}.read`;

const ISOLATE = (name: string) => `\u2068${name}\u2069`;
/** As long as a name can be, with nowhere to break it. */
const LONGEST = "Supercalifragilisticoespialidosoextremos";

const session = (id: string, routine: string, finishedAt: number, names: string[]) => ({
  id,
  routine,
  exercises: names.map((name) => ({ name, sets: [{ reps: 8 }, { reps: 8 }] })),
  finishedAt,
  activeMs: 1_800_000,
});
const SESSIONS = [
  session("push", "Push", Date.UTC(2026, 11, 7, 15), ["Press banca", "Malabares", LONGEST]),
  session("old", "Old", Date.UTC(2026, 11, 1, 15), ["MALABARES", "Remo"]),
];

const TEXT = {
  en: {
    start: /^Start/,
    history: "History",
    open: (name: string) => new RegExp(`^Open ${ISOLATE(name)}`),
    back: "Back",
    region: "Muscles worked",
    forearms: "Forearms",
    chest: "Chest",
    calves: "Calves",
    unassigned: "No muscles assigned:",
    edit: (name: string) => `Edit ${ISOLATE(name)}'s muscles`,
    sheet: (name: string) => `Muscles of “${ISOLATE(name)}”`,
    review: "Review this session's muscles",
    primary: "Primary",
    secondary: "Secondary",
    no: "No",
    save: "Save",
    empty: "Mark at least one muscle as Primary or Secondary.",
    useDetected: "Use what the app detected",
    yours: "yours",
    notRecognised: "not recognised",
    close: "Close",
    cancel: "Cancel",
    loading: "Reading your corrections…",
    failed: "Your corrections could not be read, so this exercise cannot be edited yet.",
    listFailed: "Your corrections could not be read, so this is only what the app detected.",
    tryAgain: "Try again",
    unchecked:
      "Not connected to the server: if you corrected this exercise on another device, saving replaces that correction.",
    changed: "This exercise's correction changed while you were editing: saving replaces it.",
  },
  es: {
    start: /^Iniciar/,
    history: "Historial",
    open: (name: string) => new RegExp(`^Abrir ${ISOLATE(name)}`),
    back: "Volver",
    region: "Músculos trabajados",
    forearms: "Antebrazos",
    chest: "Pecho",
    calves: "Gemelos",
    unassigned: "Sin músculos asignados:",
    edit: (name: string) => `Editar músculos de ${ISOLATE(name)}`,
    sheet: (name: string) => `Músculos de «${ISOLATE(name)}»`,
    review: "Revisar músculos de esta sesión",
    primary: "Principal",
    secondary: "Secundario",
    no: "No",
    save: "Guardar",
    empty: "Marca al menos un músculo como Principal o Secundario.",
    useDetected: "Usar lo detectado por la app",
    yours: "tuyo",
    notRecognised: "no reconocido",
    close: "Cerrar",
    cancel: "Cancelar",
    loading: "Leyendo tus correcciones…",
    failed: "No se pudieron leer tus correcciones, así que aún no puedes editar este ejercicio.",
    listFailed:
      "No se pudieron leer tus correcciones, así que esto es solo lo detectado por la app.",
    tryAgain: "Reintentar",
    unchecked:
      "Sin conexión con el servidor: si corregiste este ejercicio en otro dispositivo, al guardar reemplazas esa corrección.",
    changed: "La corrección de este ejercicio cambió mientras editabas: al guardar, la reemplazas.",
  },
} as const;

/** Seeds the history once per tab, before the app loads: a reload keeps what the test changed. */
const seed = (page: Page) =>
  page.addInitScript(
    ({ key, sessions }) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem(key, JSON.stringify(sessions));
      sessionStorage.setItem("seeded", "true");
    },
    { key: HISTORY_KEY, sessions: SESSIONS },
  );

const storedCorrections = (page: Page) =>
  page.evaluate(
    (key) =>
      (
        JSON.parse(localStorage.getItem(key) ?? "[]") as {
          key: string;
          primary: string[];
          secondary: string[];
        }[]
      ).map(({ key, primary, secondary }) => ({ key, primary, secondary })),
    CORRECTIONS_KEY,
  );

/** Changes what the fake store keeps, as the server or another device would, and has it look. */
const storeSays = (page: Page, key: string, value: string) =>
  page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key!, value!);
      window.dispatchEvent(new StorageEvent("storage", { key: key! }));
    },
    [key, value],
  );

/** Neither the page nor an open dialog scrolls sideways, and the dialog is inside the screen. */
async function fits(page: Page) {
  const overflow = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('[role="dialog"]')].map(
      (element) => element.scrollWidth - element.clientWidth,
    ),
  );
  expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
  const dialog = page.getByRole("dialog");
  if ((await dialog.count()) === 0) return;
  const box = (await dialog.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
}

const mark = (sheet: Locator, muscle: string, option: string) =>
  sheet
    .getByRole("group", { name: muscle, exact: true })
    .getByRole("radio", { name: option, exact: true })
    .check();

for (const language of ["en", "es"] as const) {
  test.describe(`correcting muscles (muscle-map T4a2), ${language}`, () => {
    test.use({ locale: language === "en" ? "en-US" : "es-AR" });
    const t = TEXT[language];

    test("an exercise corrected from the map colors it here and in past sessions, after a reload too, until the app's guess is taken back; it all fits a 320 px phone (S2, S4, D9, D11)", async ({
      page,
    }) => {
      await seed(page);
      await page.setViewportSize({ width: 320, height: 640 });
      const openHistory = async () => {
        await page.goto("/");
        await expect(page.getByRole("button", { name: t.start })).toBeVisible();
        await openTab(page, t.history);
      };
      const open = (name: string) => page.getByRole("button", { name: t.open(name) }).click();
      const muscles = page.getByRole("region", { name: t.region });
      const muscle = (name: string) => muscles.getByRole("button", { name, exact: true }).first();
      const pencil = (scope: Locator, name: string) =>
        scope.getByRole("button", { name: t.edit(name), exact: true });
      const sheet = (name: string) => page.getByRole("dialog", { name: t.sheet(name) });
      const review = page.getByRole("dialog", { name: t.review });

      await openHistory();
      await open("Push");
      await expect(muscles.getByRole("list", { name: t.unassigned })).toContainText("Malabares");
      await expect(muscle(t.forearms)).toHaveAttribute("data-intensity", "0");
      await fits(page);

      // From the ✎ of an exercise with no muscles: nothing marked is refused, then it is saved.
      await pencil(muscles, "Malabares").click();
      const juggling = sheet("Malabares");
      await expect(juggling.getByRole("group")).toHaveCount(16);
      await fits(page);
      await juggling.getByRole("button", { name: t.save, exact: true }).click();
      await expect(juggling.getByRole("alert")).toHaveText(t.empty);
      await fits(page);
      expect(await storedCorrections(page)).toEqual([]);
      await mark(juggling, t.forearms, t.primary);
      await mark(juggling, t.calves, t.secondary);
      await juggling.getByRole("button", { name: t.save, exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(muscle(t.forearms)).toHaveAttribute("data-intensity", "4");
      await expect(muscle(t.calves)).toHaveAttribute("data-intensity", "2");
      await expect(pencil(muscles, "Malabares")).toHaveCount(0);
      await expect(muscles.getByRole("button", { name: t.review })).toBeFocused();
      const saved = [{ key: "malabares", primary: ["forearms"], secondary: ["calves"] }];
      expect(await storedCorrections(page)).toEqual(saved);

      // It stays after a reload, and an older session with the same exercise uses it.
      await openHistory();
      await open("Push");
      await expect(muscle(t.forearms)).toHaveAttribute("data-intensity", "4");
      await page.getByRole("button", { name: t.back, exact: true }).click();
      await open("Old");
      await expect(muscle(t.forearms)).toHaveAttribute("data-intensity", "4");
      await expect(muscles.getByText(t.unassigned)).toHaveCount(0);

      // The panel of a muscle has a ✎ too.
      await muscle(t.forearms).locator("path").first().click();
      const panel = page.getByRole("region", { name: t.forearms, exact: true });
      await expect(pencil(panel, "MALABARES")).toBeVisible();
      await fits(page);

      // From the list of the session: the longest name fits, and going back is one level at a time.
      await page.getByRole("button", { name: t.back, exact: true }).click();
      await open("Push");
      await muscles.getByRole("button", { name: t.review }).click();
      await fits(page);
      const row = (name: string) => review.getByRole("listitem").filter({ hasText: name });
      await expect(row("Malabares")).toContainText(t.yours);
      await expect(row(LONGEST)).toContainText(t.notRecognised);
      await pencil(review, LONGEST).click();
      await expect(sheet(LONGEST)).toBeVisible();
      await expect(sheet(LONGEST).getByRole("button", { name: t.useDetected })).toHaveCount(0);
      await fits(page);
      await page.keyboard.press("Escape");
      await expect(pencil(review, LONGEST)).toBeFocused();

      // Tab stays in the sheet, although a radio group comes first.
      await pencil(review, "Press banca").click();
      const chosen = sheet("Press banca").getByRole("group", { name: t.chest, exact: true });
      await expect(chosen.getByRole("radio", { name: t.primary, exact: true })).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(
        sheet("Press banca").getByRole("button", { name: t.save, exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(chosen.getByRole("radio", { name: t.primary, exact: true })).toBeFocused();
      await sheet("Press banca").getByRole("button", { name: t.back, exact: true }).click();

      // Back to the app's guess: it knows none for this one.
      await pencil(review, "Malabares").click();
      await fits(page);
      await expect(
        juggling
          .getByRole("group", { name: t.calves, exact: true })
          .getByRole("radio", { name: t.secondary, exact: true }),
      ).toBeChecked();
      await juggling.getByRole("button", { name: t.useDetected }).click();
      await expect(row("Malabares")).toContainText(t.notRecognised);
      await review.getByRole("button", { name: t.close, exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(muscle(t.forearms)).toHaveAttribute("data-intensity", "0");
      await expect(pencil(muscles, "Malabares")).toBeVisible();
      expect(await storedCorrections(page)).toEqual([]);
      await fits(page);
    });

    test("nothing can be edited until the corrections are read, and what saving would replace is said; it all fits a 320 px phone (D12)", async ({
      page,
    }) => {
      await seed(page);
      await page.addInitScript((key) => {
        localStorage.setItem(key, "loading");
      }, READ_KEY);
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto("/");
      await expect(page.getByRole("button", { name: t.start })).toBeVisible();
      await openTab(page, t.history);
      await page.getByRole("button", { name: t.open("Push") }).click();
      const review = page.getByRole("button", { name: t.review });
      const list = page.getByRole("dialog", { name: t.review });
      const edit = page.getByRole("button", { name: t.edit("Malabares"), exact: true });
      await review.click();
      await expect(list.getByRole("status")).toHaveText(t.loading);
      await expect(list.getByText(t.notRecognised)).toHaveCount(0);
      await fits(page);
      await list.getByRole("button", { name: t.close }).click();
      await edit.click();
      const sheet = page.getByRole("dialog", { name: t.sheet("Malabares") });
      const save = sheet.getByRole("button", { name: t.save, exact: true });
      const checked = (muscle: string, option: string) =>
        sheet
          .getByRole("group", { name: muscle, exact: true })
          .getByRole("radio", { name: option, exact: true });

      await expect(sheet.getByRole("status")).toHaveText(t.loading);
      await expect(sheet.getByRole("radio")).toHaveCount(0);
      await expect(save).toHaveCount(0);
      await expect(sheet.getByRole("button", { name: t.cancel })).toBeFocused();
      await fits(page);

      await storeSays(page, READ_KEY, "failed");
      await expect(sheet.getByRole("alert")).toHaveText(t.failed);
      await expect(save).toHaveCount(0);
      const tryAgain = sheet.getByRole("button", { name: t.tryAgain });
      await expect(tryAgain).toBeFocused();
      await fits(page);
      await sheet.getByRole("button", { name: t.cancel }).click();
      await review.click();
      await expect(list.getByRole("alert")).toHaveText(t.listFailed);
      await expect(list.getByRole("button", { name: t.tryAgain })).toBeVisible();
      await expect(list.getByText(t.notRecognised)).toHaveCount(0);
      await fits(page);
      await list.getByRole("button", { name: t.close }).click();
      await edit.click();

      // Only this device's copy answers, which has none for this exercise.
      await storeSays(page, READ_KEY, "cached");
      await tryAgain.click();
      await expect(sheet.getByText(t.unchecked)).toBeVisible();
      await expect(checked(t.chest, t.no)).toBeFocused();
      await fits(page);
      await mark(sheet, t.calves, t.secondary);

      // Then the one another device made arrives: what was touched stays over it.
      await storeSays(
        page,
        CORRECTIONS_KEY,
        JSON.stringify([
          { id: "1", key: "malabares", primary: ["forearms", "calves"], secondary: [] },
        ]),
      );
      await storeSays(page, READ_KEY, "");
      await expect(sheet.getByRole("alert")).toHaveText(t.changed);
      await expect(sheet.getByText(t.unchecked)).toHaveCount(0);
      await expect(checked(t.forearms, t.primary)).toBeChecked();
      await expect(checked(t.calves, t.secondary)).toBeChecked();
      await fits(page);
      await save.click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(await storedCorrections(page)).toEqual([
        { key: "malabares", primary: ["forearms"], secondary: ["calves"] },
      ]);
    });
  });
}
