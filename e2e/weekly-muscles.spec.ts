import { expect, test, type Page } from "@playwright/test";
import { openProgress, openTab } from "./helpers";

/** The fake signed-in user's history and corrections (see fakeHistoryLog, fakeMuscleCorrections). */
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
const CORRECTIONS_KEY = "sportime.fakeExerciseMuscles.e2e-user";

/** Thursday 10 December 2026 at noon, pinned in the browser: its week is 7 to 13 December. */
const NOW = new Date(2026, 11, 10, 12);
/** A local time of December 2026 (0 and below: November). */
const at = (day: number, hours = 10, minutes = 0) =>
  new Date(2026, 11, day, hours, minutes).getTime();

/** As long as a name can be, with nowhere to break it, in the widest letter. */
const LONGEST = "W".repeat(40);

/** A session of `[name, sets]`, each at most the 20 sets an exercise can have. */
const session = (id: string, finishedAt: number, ...done: [name: string, sets: number][]) => ({
  id,
  routine: "Push",
  exercises: done.flatMap(([name, sets]) =>
    Array.from({ length: Math.ceil(sets / 20) }, (_, index) => ({
      name,
      sets: Array.from({ length: Math.min(20, sets - index * 20) }, () => ({
        reps: 8,
        weight: 50,
        weightUnit: "kg",
      })),
    })),
  ),
  finishedAt,
  activeMs: 1_800_000,
});

const MUSCLES = [
  "chest",
  "deltoids",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "trapezius",
  "upperBack",
  "lowerBack",
  "glutes",
  "quadriceps",
  "hamstrings",
  "adductors",
  "calves",
  "tibialis",
];

const TEXT = {
  en: {
    locale: "en-US",
    start: /^Start/,
    tab: "History",
    region: "Muscles by week",
    chart: "Progress",
    back: "Previous week",
    on: "Next week",
    thisWeek: /^This week · Dec 7\s–\s13$/,
    weekBefore: /^Nov 30\s–\sDec 6$/,
    oldest: /^Nov 23\s–\s29$/,
    empty: "No routine sessions in this week.",
    partial: "This week may be incomplete: only your last 100 sessions are counted.",
    notCompared: "Not compared: the week before may be incomplete.",
    chest: "Chest",
    forearms: "Forearms",
    review: "Review this week's muscles",
    edit: /^Edit .*Malabares.*'s muscles$/,
    primary: "Primary",
    save: "Save",
    longRow: "Upper back: 123.5 sets week before: 987.5",
    chestRow: "Chest: 4 sets week before: 10",
    forearmsRow: "Forearms: 2 sets week before: 0",
  },
  es: {
    locale: "es-AR",
    start: /^Iniciar/,
    tab: "Historial",
    region: "Músculos por semana",
    chart: "Progreso",
    back: "Semana anterior",
    on: "Semana siguiente",
    thisWeek: /^Esta semana · 7–13 dic$/,
    weekBefore: /^30 nov\s–\s6 dic$/,
    oldest: /^23–29 nov$/,
    empty: "Sin sesiones de rutina en esta semana.",
    partial: "Esta semana puede estar incompleta: solo cuentan tus últimas 100 sesiones.",
    notCompared: "Sin comparar: la semana anterior puede estar incompleta.",
    chest: "Pecho",
    forearms: "Antebrazos",
    review: "Revisar músculos de esta semana",
    edit: /^Editar músculos de .*Malabares/,
    primary: "Principal",
    save: "Guardar",
    longRow: "Tibial anterior: 123,5 series semana anterior: 987,5",
    chestRow: "Pecho: 4 series semana anterior: 10",
    forearmsRow: "Antebrazos: 2 series semana anterior: 0",
  },
} as const;
type Language = keyof typeof TEXT;

/** Seeds the history once per tab, pins the clock and opens History's Progress. */
async function open(
  page: Page,
  language: Language,
  sessions: readonly object[],
  corrections: readonly object[] = [],
) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(
    ([historyKey, sessions, correctionsKey, corrections]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem(historyKey, sessions);
      localStorage.setItem(correctionsKey, corrections);
      sessionStorage.setItem("seeded", "true");
    },
    [HISTORY_KEY, JSON.stringify(sessions), CORRECTIONS_KEY, JSON.stringify(corrections)] as const,
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: TEXT[language].start })).toBeVisible();
  await openTab(page, TEXT[language].tab);
  await openProgress(page);
}

const parts = (page: Page, language: Language) => {
  const t = TEXT[language];
  const region = page.getByRole("region", { name: t.region, exact: true });
  return {
    t,
    region,
    back: region.getByRole("button", { name: t.back, exact: true }),
    on: region.getByRole("button", { name: t.on, exact: true }),
    week: region.getByRole("heading", { level: 3 }).first(),
    muscle: (name: string) => region.getByRole("button", { name, exact: true }).first(),
    row: (text: string) => region.getByRole("listitem").filter({ hasText: text }),
  };
};

/** Malabares is in no dictionary; the week of 30 November has no routine session. */
const HISTORY = [
  session("a", at(9), ["Press banca", 4], ["Malabares", 2]),
  session("b", at(7), ["Remo", 3]),
  session("c", at(-4), ["Press banca", 10]),
];

for (const language of ["en", "es"] as const) {
  test.describe(`the muscles by week (weekly-muscles T1), ${language}`, () => {
    test.use({ locale: TEXT[language].locale, viewport: { width: 390, height: 844 } });

    test("goes by keyboard from this week to the oldest and back, never losing the focus (S4, D6)", async ({
      page,
    }) => {
      await open(page, language, HISTORY);
      const { t, region, back, on, week, muscle } = parts(page, language);
      await expect(week).toHaveText(t.thisWeek);
      await expect(on).toBeDisabled();
      await muscle(t.chest).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("region", { name: t.chest, exact: true })).toBeVisible();

      await back.focus();
      await page.keyboard.press("Enter");
      await expect(week).toHaveText(t.weekBefore);
      await expect(region.getByText(t.empty)).toBeVisible();
      await expect(region.getByRole("figure")).toHaveCount(0);
      await expect(back).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(week).toHaveText(t.oldest);
      // The muscle chosen before is still chosen.
      await expect(page.getByRole("region", { name: t.chest, exact: true })).toContainText(
        "Press banca — 10",
      );
      // It goes no further back: the browser would drop the focus with the disabled arrow.
      await expect(back).toBeDisabled();
      await expect(on).toBeFocused();
      await page.waitForTimeout(100);
      await expect(on).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await expect(week).toHaveText(t.thisWeek);
      await expect(on).toBeDisabled();
      await expect(back).toBeFocused();
    });

    test("a correction made there changes the body and the list at once, and stays (S3, D2, D5)", async ({
      page,
    }) => {
      await open(page, language, [
        ...HISTORY.slice(0, 2),
        session("d", at(1), ["Press banca", 10]),
      ]);
      const { t, region, muscle, row } = parts(page, language);
      await expect(row(t.chest)).toHaveText(t.chestRow);
      await expect(muscle(t.chest)).toHaveAttribute("data-intensity", "4");
      await expect(muscle(t.forearms)).toHaveAttribute("data-intensity", "0");
      await region.getByRole("button", { name: t.edit }).click();
      const sheet = page.getByRole("dialog");
      await sheet
        .getByRole("group", { name: t.forearms, exact: true })
        .getByRole("radio", { name: t.primary, exact: true })
        .check();
      await sheet.getByRole("button", { name: t.save, exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await expect(muscle(t.forearms)).toHaveAttribute("data-intensity", "2");
      await expect(row(t.forearms)).toHaveText(t.forearmsRow);
      await expect(region.getByRole("button", { name: t.review })).toBeFocused();

      await page.reload();
      await openTab(page, t.tab);
      await openProgress(page);
      await expect(row(t.forearms)).toHaveText(t.forearmsRow);
    });

    for (const width of [320, 390]) {
      test(`the longest texts and three-digit sets fit ${width} px, with whole controls (D4, D7)`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        const all = (id: string, day: number, sets: number) =>
          session(id, at(day), ["Todo", sets], ["Medio", 1], [LONGEST, 1]);
        await open(
          page,
          language,
          [
            all("a", 9, 123),
            // This week's 97 more, without exercises that count, so 100 sessions are loaded.
            ...Array.from({ length: 97 }, (_, index) =>
              session(`n${index}`, at(8, 10, index % 60) - index * 60_000, [LONGEST, 1]),
            ),
            all("b", 2, 987),
            all("c", -4, 987),
          ],
          [
            { id: "1", key: "todo", primary: MUSCLES, secondary: [] },
            { id: "2", key: "medio", primary: [], secondary: MUSCLES },
          ],
        );
        const { t, region, back, week, muscle } = parts(page, language);
        /** Nothing scrolls sideways, and no text or control of the week is cut or off the screen. */
        const fits = async () => {
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width);
          const cut = await region.evaluate((section, width) => {
            const { left, right } = section.getBoundingClientRect();
            return [...section.querySelectorAll("p, li, h2, h3, button, summary")]
              .filter((element) => {
                const box = element.getBoundingClientRect();
                return (
                  element.scrollWidth > element.clientWidth + 1 ||
                  box.left < left ||
                  box.right > Math.min(right, width)
                );
              })
              .map((element) => element.textContent);
          }, width);
          expect(cut).toEqual([]);
          // As high as the exercise list of the chart below, and wide enough for a finger.
          const select = (await page.getByRole("combobox").boundingBox())!;
          for (const button of await region.locator("button").all()) {
            // The tip's × is the same in the session's detail.
            if ((await button.locator("xpath=ancestor::*[@role='note']").count()) > 0) continue;
            const box = (await button.boundingBox())!;
            expect(box.height).toBeGreaterThanOrEqual(select.height);
            expect(box.width).toBeGreaterThanOrEqual(48);
          }
        };

        // The first ones, then all of them (D10).
        const muscles = region.getByRole("listitem").filter({ hasText: "987" });
        await expect(muscles).toHaveCount(5);
        await region.getByRole("button", { name: /^(Show all 16|Ver los 16)/ }).click();
        await expect(muscles).toHaveCount(16);
        await expect(
          region.getByRole("listitem").filter({ hasText: t.longRow.split(":")[0]! }),
        ).toHaveText(t.longRow);
        await muscle(t.chest).locator("path").first().click();
        await expect(page.getByRole("region", { name: t.chest, exact: true })).toBeVisible();
        await fits();
        await back.click();
        await expect(region.getByText(t.notCompared)).toBeVisible();
        await fits();
        await back.click();
        await expect(week).toHaveText(t.oldest);
        await expect(region.getByText(t.partial)).toBeVisible();
        await fits();
      });
    }
  });
}

test("is the same week in a zone whose clock changes (D1)", async ({ browser }) => {
  const context = await browser.newContext({ locale: "en-US", timezoneId: "Europe/Madrid" });
  const page = await context.newPage();
  // Madrid goes back an hour on Sunday 25 October 2026, whose week ends at 23:00 UTC.
  const utc = (day: number, hours: number, minutes = 0) => Date.UTC(2026, 9, day, hours, minutes);
  await page.clock.setFixedTime(utc(25, 22, 30));
  await page.addInitScript(
    ([key, sessions]) => {
      localStorage.setItem(key, sessions);
    },
    [
      HISTORY_KEY,
      JSON.stringify([
        session("last", utc(25, 22, 20), ["Remo", 2]),
        // Monday 00:00 there, and the minute before.
        session("first", utc(18, 22), ["Remo", 1]),
        session("before", utc(18, 21, 59), ["Remo", 7]),
      ]),
    ] as const,
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
  await openTab(page, "History");
  await openProgress(page);
  const region = page.getByRole("region", { name: "Muscles by week" });
  await expect(region.getByRole("heading", { level: 3 }).first()).toHaveText(
    /^This week · Oct 19\s–\s25$/,
  );
  await expect(region.getByRole("listitem").first()).toHaveText(
    "Upper back: 3 sets week before: 7",
  );
  await context.close();
});

test("compares with the whole week before, an hour shorter as the clock goes forward (D1, D4)", async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: "en-US", timezoneId: "Europe/Madrid" });
  const page = await context.newPage();
  // Madrid goes forward on Sunday 29 March 2026: that week starts on Sunday 22 at 23:00 UTC.
  const utc = (day: number, hours: number, minutes = 0) => Date.UTC(2026, 2, day, hours, minutes);
  await page.clock.setFixedTime(utc(31, 12));
  await page.addInitScript(
    ([key, sessions]) => {
      localStorage.setItem(key, sessions);
    },
    [
      HISTORY_KEY,
      JSON.stringify([
        session("now", utc(30, 18), ["Remo", 2]),
        session("middle", utc(25, 18), ["Remo", 3]),
        // Monday 00:00 there, and the minute before.
        session("first", utc(22, 23), ["Remo", 1]),
        session("earlier", utc(22, 22, 59), ["Remo", 9]),
      ]),
    ] as const,
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
  await openTab(page, "History");
  await openProgress(page);
  await expect(
    page.getByRole("region", { name: "Muscles by week" }).getByRole("listitem").first(),
  ).toHaveText("Upper back: 2 sets week before: 4");
  await context.close();
});
