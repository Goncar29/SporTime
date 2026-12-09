import { expect, test, type Page } from "@playwright/test";
import { openCalendar, openTab } from "./helpers";

/** The fake signed-in user's history (see fakeAuthGateway and fakeHistoryLog). */
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";

/** A time today, in local time (D4): always in the current month, whatever day it is. */
const todayAt = (hours: number) => {
  const date = new Date();
  date.setHours(hours, 0, 0, 0);
  return date.getTime();
};

/** The 15th of last month at 10:00, in local time. */
const lastMonth = () => {
  const date = new Date();
  return new Date(date.getFullYear(), date.getMonth() - 1, 15, 10).getTime();
};

const routine = (id: string, finishedAt: number) => ({
  id,
  routine: "Push",
  exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
  finishedAt,
  activeMs: 1_800_000,
});

const timer = (id: string, finishedAt: number) => ({
  id,
  config: {
    mode: "tabata",
    prepareSeconds: 10,
    workSeconds: 20,
    restSeconds: 10,
    rounds: 8,
    sets: 1,
    setRestSeconds: 0,
  },
  finishedAt,
  activeMs: 240_000,
  marks: 0,
});

/** A routine and a timer today, and a routine last month. */
const seed = (page: Page) =>
  page.addInitScript(
    ({ key, sessions }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify(sessions));
        sessionStorage.setItem("seeded", "true");
      }
    },
    {
      key: HISTORY_KEY,
      sessions: [
        routine("today-routine", todayAt(10)),
        timer("today-timer", todayAt(8)),
        routine("last-month", lastMonth()),
      ],
    },
  );

const monthName = (language: string, time: number) =>
  new Intl.DateTimeFormat(language, { month: "long", year: "numeric" }).format(time);
const dayName = (language: string, time: number) =>
  new Intl.DateTimeFormat(language, { month: "long", day: "numeric" }).format(time);

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("History's Calendar marks trained days and lists a day's sessions (calendar T4, S1-S3)", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();

    await openTab(page, "History");
    const views = page.getByRole("group", { name: "History view" });
    // Sessions still opens by default (S1).
    await expect(views.getByRole("button", { name: "Sessions" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("region", { name: "Calendar" })).toHaveCount(0);

    await openCalendar(page);
    const calendar = page.getByRole("region", { name: "Calendar" });
    await expect(views.getByRole("button", { name: "Calendar" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      calendar.getByRole("heading", { level: 2, name: monthName("en", Date.now()) }),
    ).toBeVisible();
    await expect(calendar.getByRole("button", { name: "Next month" })).toBeDisabled();
    // All the history is loaded, so there is no note about the last 100 sessions (S4).
    await expect(calendar.getByText("From your last 100 sessions")).toHaveCount(0);

    // Today holds a routine and a timer: one button saying both, with both marks (S2).
    const today = calendar.getByRole("button", {
      name: `${dayName("en", todayAt(10))}: 1 routine, 1 timer`,
      exact: true,
    });
    await expect(today).toBeVisible();
    await expect(today.locator('[data-mark="routine"]')).toHaveCount(1);
    await expect(today.locator('[data-mark="timer"]')).toHaveCount(1);

    // Tapping it lists its sessions under the month, without delete buttons (S3).
    await today.click();
    await expect(today).toHaveAttribute("aria-pressed", "true");
    const day = calendar.getByRole("region", { name: `Sessions on ${dayName("en", todayAt(10))}` });
    const rows = day.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Push");
    await expect(rows.nth(0)).toContainText("30:00");
    await expect(rows.nth(1)).toContainText("Tabata");
    await expect(rows.nth(1)).toContainText("04:00");
    await expect(day.getByRole("button")).toHaveCount(0);

    // ‹ goes to last month, with its trained day; › comes back and stops there (D2).
    await calendar.getByRole("button", { name: "Previous month" }).click();
    await expect(
      calendar.getByRole("heading", { level: 2, name: monthName("en", lastMonth()) }),
    ).toBeVisible();
    await expect(
      calendar.getByRole("button", {
        name: `${dayName("en", lastMonth())}: 1 routine`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(day).toHaveCount(0);
    const next = calendar.getByRole("button", { name: "Next month" });
    await expect(next).toBeEnabled();
    await next.click();
    await expect(
      calendar.getByRole("heading", { level: 2, name: monthName("en", Date.now()) }),
    ).toBeVisible();
    await expect(next).toBeDisabled();
  });

  test("the Calendar says it is from the last 100 sessions when older ones are left out (calendar T4, S4)", async ({
    page,
  }) => {
    // 100 sessions today (the window) and one last month that is not loaded.
    const sessions = [
      ...Array.from({ length: 100 }, (_, minutes) =>
        routine(`today-${minutes}`, todayAt(10) - minutes * 60_000),
      ),
      routine("last-month", lastMonth()),
    ];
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
    await openCalendar(page);
    const calendar = page.getByRole("region", { name: "Calendar" });
    await expect(
      calendar.getByRole("button", {
        name: `${dayName("en", todayAt(10))}: 100 routines`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(calendar.getByText("From your last 100 sessions")).toBeVisible();
    // Last month's session is past the window, so its day is not marked.
    await calendar.getByRole("button", { name: "Previous month" }).click();
    await expect(
      calendar.getByRole("heading", { level: 2, name: monthName("en", lastMonth()) }),
    ).toBeVisible();
    await expect(calendar.getByRole("button", { name: /routine/ })).toHaveCount(0);
    await expect(calendar.getByText("From your last 100 sessions")).toBeVisible();
  });
});

test.describe("en español", () => {
  test.use({ locale: "es-AR" });

  test("the Calendar fits in 320 px with a day open (calendar T4, S1, S3)", async ({ page }) => {
    await seed(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();

    await openTab(page, "Historial");
    const views = page.getByRole("group", { name: "Vista del historial" });
    for (const name of ["Sesiones", "Calendario", "Progreso"]) {
      const button = views.getByRole("button", { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    }

    await openCalendar(page);
    const calendar = page.getByRole("region", { name: "Calendario" });
    await calendar
      .getByRole("button", {
        name: `${dayName("es", todayAt(10))}: 1 rutina, 1 timer`,
        exact: true,
      })
      .click();
    await expect(
      calendar.getByRole("region", { name: `Sesiones del ${dayName("es", todayAt(10))}` }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });
});
