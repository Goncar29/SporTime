import { expect, test, type Locator, type Page } from "@playwright/test";
import { openProgress, openTab } from "./helpers";

/** The fake signed-in user's history (see fakeAuthGateway and fakeHistoryLog). */
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
const WEEK_MS = 7 * 86_400_000;

test("History shows the weekly streak and an exercise's weight progress (T4, S4, S5)", async ({
  page,
}) => {
  const now = Date.now();
  const session = (id: string, finishedAt: number, weight: number) => ({
    id,
    routine: "Push",
    exercises: [{ name: "Bench press", sets: [{ reps: 8, weight, weightUnit: "kg" }] }],
    finishedAt,
    activeMs: 1_800_000,
  });
  await page.addInitScript(
    ({ key, sessions }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify(sessions));
        sessionStorage.setItem("seeded", "true");
      }
    },
    {
      key: HISTORY_KEY,
      sessions: [session("last-week", now - WEEK_MS, 60), session("today", now, 65)],
    },
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();

  await openTab(page, "History");
  await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
  await expect(page.getByText("2 weeks in a row")).toBeVisible();
  // History opens on its sessions; the chart is under Progress (personal records S5).
  await expect(page.getByRole("combobox", { name: "Exercise" })).toHaveCount(0);
  await openProgress(page);
  await expect(page.getByRole("combobox", { name: "Exercise" })).toHaveValue("Bench press");
  await expect(
    page.getByRole("img", { name: /Bench press.*: from 60 kg to 65 kg in 2 sessions/ }),
  ).toBeVisible();
  await expect(page.getByText("Last: 65 kg")).toBeVisible();
});

test("History counts the streak past the 100 loaded sessions and says progress is from them (T13, S15)", async ({
  page,
}) => {
  // One session a week, at noon local time, for 105 weeks: the newest 100 are loaded, and the
  // five weeks before them are counted.
  const weeksAgo = (weeks: number) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - 7 * weeks);
    return date.getTime();
  };
  const sessions = Array.from({ length: 105 }, (_, weeks) => ({
    id: `w${weeks}`,
    routine: "Push",
    exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
    finishedAt: weeksAgo(weeks),
    activeMs: 1_800_000,
  }));
  await page.addInitScript(
    ({ key, sessions }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify(sessions));
        sessionStorage.setItem("seeded", "true");
      }
    },
    { key: HISTORY_KEY, sessions },
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();

  await openTab(page, "History");
  await expect(page.getByText("105 weeks in a row")).toBeVisible();
  await openProgress(page);
  // The chart and the personal records each say they come from the loaded sessions.
  await expect(
    page.getByRole("region", { name: "Progress" }).getByText("From your last 100 sessions"),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Personal records" }).getByText("From your last 100 sessions"),
  ).toBeVisible();
});

/** Seeds the history once per tab and opens History's Progress. */
async function openWith(page: Page, sessions: readonly object[], start: RegExp, tab: TabName) {
  await page.addInitScript(
    ({ key, sessions }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify(sessions));
        sessionStorage.setItem("seeded", "true");
      }
    },
    { key: HISTORY_KEY, sessions },
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: start })).toBeVisible();
  await openTab(page, tab);
  await openProgress(page);
}
type TabName = Parameters<typeof openTab>[1];

const sessionOf = (daysAgo: number, exercises: object[]) => ({
  id: `d${daysAgo}`,
  routine: "Push",
  exercises,
  finishedAt: Date.now() - daysAgo * 86_400_000,
  activeMs: 1_800_000,
});
const sets = (count: number, reps: number | undefined, weight: number, weightUnit = "kg") =>
  Array.from({ length: count }, () => ({ reps, weight, weightUnit }));

test("Progress switches between the weight, the estimated 1RM and the volume, also by keyboard (progress-over-time S2, D1-D7)", async ({
  page,
}) => {
  const press = (...done: object[][]) => ({ name: "Bench press", sets: done.flat() });
  await openWith(
    page,
    [
      sessionOf(0, [
        press(sets(1, 10, 20), sets(1, 10, 62.5)),
        press(sets(1, 2, 70)),
        { name: "Squat", sets: sets(3, 5, 100) },
        { name: "Curl", sets: [{ weight: 12, weightUnit: "kg" }] },
      ]),
      sessionOf(7, [press(sets(3, 10, 60))]),
    ],
    /^Start/,
    "History",
  );
  const views = page.getByRole("group", { name: "Chart view" });
  const view = (name: string) => views.getByRole("button", { name });
  const region = page.getByRole("region", { name: "Progress" });
  await expect(view("Weight")).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("img", { name: /Bench press.*: from 60 kg to 70 kg in 2 sessions/ }),
  ).toBeVisible();

  await page.getByRole("combobox", { name: "Exercise" }).focus();
  await page.keyboard.press("Tab");
  await expect(view("Weight")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(view("Estimated 1RM")).toBeFocused();
  await expect(view("Estimated 1RM")).toHaveAttribute("aria-pressed", "true");
  await expect(view("Weight")).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("img", {
      name: /Bench press.*, estimated 1RM: from 80 kg to 83\.3 kg in 2 sessions/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Personal records" }).getByText("Estimated 1RM: 83.3 kg"),
  ).toBeVisible();

  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(view("Volume")).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("img", { name: /Bench press.*, volume: from 1800 kg to 965 kg in 2 sessions/ }),
  ).toBeVisible();
  await expect(region.getByText("Last: 965 kg")).toBeVisible();

  // The view stays while the exercise changes, with one point and with none.
  await page.getByRole("combobox", { name: "Exercise" }).selectOption("Squat");
  await expect(view("Volume")).toHaveAttribute("aria-pressed", "true");
  await expect(region.getByText(/^Volume: 1500 kg on /)).toBeVisible();
  await page.getByRole("combobox", { name: "Exercise" }).selectOption("Curl");
  await expect(
    region.getByText("No volume yet: it needs a set with both reps and weight."),
  ).toBeVisible();
  await expect(region.getByRole("img")).toHaveCount(0);

  // Nothing is stored: the app opened again shows the weight.
  await page.reload();
  await openTab(page, "History");
  await openProgress(page);
  await expect(view("Weight")).toHaveAttribute("aria-pressed", "true");
});

/** The values and days of the chart are drawn whole, and its values clear of the value axis. */
async function expectChartWhole(chart: Locator) {
  const { outside, overAxis, values } = await chart.evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const axis = svg.querySelector("line")!.getBoundingClientRect();
    const texts = Array.from(svg.querySelectorAll("text"));
    const written = texts.filter((text) => text.hasAttribute("dominant-baseline"));
    const over = (text: Element) => text.getBoundingClientRect().right > axis.left;
    const out = (text: Element) => {
      const { left, right, top, bottom } = text.getBoundingClientRect();
      return left < box.left || right > box.right || top < box.top || bottom > box.bottom;
    };
    return {
      outside: texts.filter(out).map((text) => text.textContent),
      overAxis: written.filter(over).map((text) => text.textContent),
      values: written.map((text) => text.textContent),
    };
  });
  expect(outside).toEqual([]);
  expect(overAxis).toEqual([]);
  return values;
}

/** No control of `controls` cuts or spills its text. */
async function expectTextWhole(controls: Locator) {
  for (const button of await controls.all()) {
    expect(
      await button.evaluate(
        ({ scrollWidth, clientWidth, scrollHeight, clientHeight }) =>
          scrollWidth <= clientWidth && scrollHeight <= clientHeight,
      ),
      (await button.textContent()) ?? "",
    ).toBe(true);
  }
}

for (const { locale, start, tab, history, chartView, names, volume, missing } of [
  {
    locale: "es-AR",
    start: /^Iniciar/,
    tab: "Historial",
    history: "Vista del historial",
    chartView: "Vista del gráfico",
    names: ["Peso", "1RM estimado", "Volumen"],
    volume: ["246913,4 kg", "123456,7 kg"],
    missing:
      "Todavía no hay 1RM estimado: necesita una serie con repeticiones y un peso mayor que 0.",
  },
  {
    locale: "en-US",
    start: /^Start/,
    tab: "History",
    history: "History view",
    chartView: "Chart view",
    names: ["Weight", "Estimated 1RM", "Volume"],
    volume: ["246913.4 kg", "123456.7 kg"],
    missing: "No estimated 1RM yet: it needs a set with reps and a weight above 0.",
  },
] as const) {
  for (const width of [320, 390]) {
    test.describe(`Progress in ${locale} at ${width} px (progress-over-time S2, D6, D7)`, () => {
      test.use({ locale, viewport: { width, height: 844 } });

      test("the three views fit, with a 40 character name and a volume of six digits", async ({
        page,
      }) => {
        // 40 characters, in the widest letter, as one word that cannot break at a space.
        const long = "W".repeat(40);
        // 100 × 999.9 + 100 × 234.6 + 1 × 6.7 = 123456.7.
        const heavy = [...sets(1, 100, 999.9), ...sets(1, 100, 234.6), ...sets(1, 1, 6.7)];
        await openWith(
          page,
          [
            sessionOf(0, [
              { name: long, sets: heavy },
              { name: "Curl", sets: [{ weight: 12, weightUnit: "kg" }] },
            ]),
            sessionOf(7, [
              { name: long, sets: heavy },
              { name: long, sets: heavy },
            ]),
          ],
          start,
          tab,
        );
        const chart = page.getByRole("img");
        const select = page.getByRole("combobox");
        await expect(select).toHaveValue(long);
        const views = page.getByRole("group", { name: chartView }).getByRole("button");
        await expect(views).toHaveText([...names]);
        const noSidewaysScroll = async () => {
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width);
        };

        for (const [index, name] of names.entries()) {
          await views.nth(index).click();
          await expect(views.nth(index)).toHaveAttribute("aria-pressed", "true");
          await expect(chart).toBeVisible();
          const values = await expectChartWhole(chart);
          if (index === 2) expect(values, name).toEqual([...volume]);
          await expectTextWhole(views);
          await noSidewaysScroll();
        }

        // No smaller than the list above it, nor than History's own views.
        const historyView = page.getByRole("group", { name: history }).getByRole("button").first();
        const smallest = Math.max(
          (await select.boundingBox())!.height,
          (await historyView.boundingBox())!.height,
        );
        for (const view of await views.all()) {
          const { height, width: across } = (await view.boundingBox())!;
          expect(height).toBeGreaterThanOrEqual(smallest);
          expect(across).toBeGreaterThanOrEqual(44);
        }

        // The longest reason why there is nothing to show.
        await select.selectOption("Curl");
        await views.nth(1).click();
        await expect(page.getByText(missing)).toBeVisible();
        await noSidewaysScroll();
      });
    });
  }
}
