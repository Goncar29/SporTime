import { expect, test, type Locator, type Page } from "@playwright/test";
import { openCalendar, openProgress, openTab } from "./helpers";

/** The fake signed-in user's history and routines (see fakeHistoryLog and fakeRoutineLibrary). */
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";

/** Buenos Aires is UTC-3 all year, so every local time below is exact. */
const TIME_ZONE = "America/Argentina/Buenos_Aires";
/** A local time in Buenos Aires, in milliseconds. */
const at = (year: number, month: number, day: number, hours: number, minutes = 0) =>
  Date.UTC(year, month - 1, day, hours + 3, minutes);
/** Pinned in the browser: 2026-12-09 12:00 local; fixtures and expectations come from it. */
const NOW = at(2026, 12, 9, 12);

const ISOLATE = (name: string) => `\u2068${name}\u2069`;

interface Session {
  id: string;
  routine?: string;
  exercises?: { name?: string; sets: { reps?: number; weight?: number; weightUnit?: string }[] }[];
  config?: object;
  finishedAt: number;
  activeMs: number;
  marks?: number;
  editedAt?: number;
}

/** Bench press at 60 kg on Dec 1: the record to beat. */
const OLD: Session = {
  id: "old",
  routine: "Push",
  exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
  finishedAt: at(2026, 12, 1, 10),
  activeMs: 1_800_000,
};

/** The session the tests edit: three exercises, four sets, on Dec 7 at 18:00. */
const TARGET: Session = {
  id: "target",
  routine: "Legs",
  exercises: [
    {
      name: "Bench press",
      sets: [
        { reps: 8, weight: 50, weightUnit: "kg" },
        { reps: 6, weight: 50, weightUnit: "kg" },
      ],
    },
    { name: "Squat", sets: [{ reps: 5, weight: 100, weightUnit: "kg" }] },
    { name: "Curl", sets: [{ reps: 12, weight: 15, weightUnit: "kg" }] },
  ],
  finishedAt: at(2026, 12, 7, 18),
  activeMs: 2_400_000,
};

const TIMER: Session = {
  id: "timer",
  config: {
    mode: "tabata",
    prepareSeconds: 10,
    workSeconds: 20,
    restSeconds: 10,
    rounds: 8,
    sets: 1,
    setRestSeconds: 0,
  },
  finishedAt: at(2026, 12, 8, 8),
  activeMs: 240_000,
  marks: 0,
};

const PUSH_ROUTINE = {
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

test.use({ timezoneId: TIME_ZONE });

/** Pins the clock and seeds the history and routines once per tab, before the app loads. */
async function seed(page: Page, sessions: readonly Session[]) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(
    ({ historyKey, sessions, routinesKey, routines }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(historyKey, JSON.stringify(sessions));
        localStorage.setItem(routinesKey, JSON.stringify(routines));
        sessionStorage.setItem("seeded", "true");
      }
    },
    {
      historyKey: HISTORY_KEY,
      sessions,
      routinesKey: ROUTINES_KEY,
      routines: [PUSH_ROUTINE],
    },
  );
}

/** What the fake store really holds, newest first. */
const storedHistory = (page: Page) =>
  page.evaluate((key) => {
    const items = JSON.parse(localStorage.getItem(key) ?? "[]") as Session[];
    return items.sort((a, b) => b.finishedAt - a.finishedAt);
  }, HISTORY_KEY);

/** A time as the app writes it, in the browser's own Intl (its time zone and spacing). */
const written = (page: Page, language: "en" | "es", time: number, options: object) =>
  page.evaluate(
    ({ language, time, options }) => new Intl.DateTimeFormat(language, options).format(time),
    { language, time, options },
  );
const dateTime = (page: Page, language: "en" | "es", time: number) =>
  written(page, language, time, { dateStyle: "medium", timeStyle: "short" });

async function openApp(page: Page, language: "en" | "es" = "en") {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: language === "en" ? /^Start/ : /^Iniciar/ }),
  ).toBeVisible();
  await openTab(page, language === "en" ? "History" : "Historial");
}

/** The button that opens a session from Sessions (its date and time) or the calendar (its time). */
const opener = (page: Page, name: string, when: string, language: "en" | "es" = "en") =>
  page.getByRole("button", {
    name: `${language === "en" ? "Open" : "Abrir"} ${name}, ${when}`,
    exact: true,
  });

/** The detail's table, one entry per row: the exercise, then each set's reps and weight. */
const tableRows = (table: Locator) =>
  table.evaluate((element) =>
    Array.from(element.querySelectorAll("tbody tr"), (row) =>
      Array.from(row.querySelectorAll("td"), (cell) => {
        const items = cell.querySelectorAll("li");
        return items.length === 0
          ? (cell.textContent ?? "")
          : Array.from(items, (item) => item.textContent ?? "");
      }),
    ),
  );

/**
 * The screen shown: History stays rendered, hidden, under an open session, so text is looked for
 * only in the visible one.
 */
const shown = (page: Page) => page.locator("main:visible");

/** No horizontal scroll on the page itself. */
const pageFits = (page: Page) =>
  page.evaluate(() => {
    const root = document.scrollingElement!;
    return { scroll: root.scrollWidth, client: root.clientWidth };
  });

const exercise = (page: Page, position: number, language: "en" | "es" = "en") =>
  page.getByRole("group", {
    name: `${language === "en" ? "Exercise" : "Ejercicio"} ${position}`,
    exact: true,
  });
const set = (group: Locator, position: number, language: "en" | "es" = "en") =>
  group.getByRole("group", {
    name: `${language === "en" ? "Set" : "Serie"} ${position}`,
    exact: true,
  });

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("a finished routine session opens from Sessions and the Calendar, one row per exercise, and a timer session is read-only (S2, S4, S5, D1)", async ({
    page,
  }) => {
    await seed(page, [OLD, TIMER]);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();

    // Train Push to the end: one set of 10 at 60 kg.
    await openTab(page, "Profile");
    await page.getByRole("button", { name: "Routines", exact: true }).click();
    await page.getByRole("button", { name: /^\u2068Push\u2069 / }).click();
    await page.getByRole("button", { name: "Train \u2068Push\u2069" }).click();
    await page.getByRole("textbox", { name: "Reps" }).fill("10");
    await page.getByRole("button", { name: "Set done" }).click();
    await page.getByRole("button", { name: "Skip rest" }).click();
    await page.getByRole("button", { name: "Finish" }).click();
    await page
      .getByRole("alertdialog", { name: "Finish this training?" })
      .getByRole("button", { name: "Finish" })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
    const finished = (await storedHistory(page))[0];
    expect(finished).toMatchObject({ routine: "Push", finishedAt: NOW });

    // From Sessions (S4): its own screen with the name, when, how long and a table (S5).
    const when = await dateTime(page, "en", NOW);
    const row = opener(page, ISOLATE("Push"), when);
    await row.click();
    const detail = shown(page);
    await expect(page.getByRole("heading", { level: 1, name: "Push" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeHidden();
    await expect(detail.getByText(when, { exact: true })).toBeVisible();
    await expect(detail.getByText("Date and time", { exact: true })).toBeVisible();
    await expect(detail.getByText("Duration", { exact: true })).toBeVisible();
    const table = page.getByRole("table", { name: "Exercises" });
    await expect(table.getByRole("columnheader")).toHaveText(["Exercise", /Reps/, "Weight"]);
    expect(await tableRows(table)).toEqual([["Bench press", ["10"], ["60 kg"]]]);
    // Never edited: no mark (S7).
    await expect(shown(page).getByText("Edited", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();

    // Back returns to Sessions, on the row that opened it.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
    await expect(
      page.getByRole("group", { name: "History view" }).getByRole("button", { name: "Sessions" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(row).toBeFocused();

    // The old one has its own table (S5): another session, another screen.
    await opener(page, ISOLATE("Push"), await dateTime(page, "en", OLD.finishedAt)).click();
    expect(await tableRows(page.getByRole("table", { name: "Exercises" }))).toEqual([
      ["Bench press", ["8"], ["60 kg"]],
    ]);
    await page.getByRole("button", { name: "Back", exact: true }).click();

    // From the Calendar (S4): the day's session opens the same screen.
    await openCalendar(page);
    const calendar = page.getByRole("region", { name: "Calendar" });
    const today = calendar.getByRole("button", { name: /^December 9: / });
    await today.click();
    const time = await written(page, "en", NOW, { timeStyle: "short" });
    const fromCalendar = opener(page, ISOLATE("Push"), time);
    await fromCalendar.click();
    await expect(page.getByRole("heading", { level: 1, name: "Push" })).toBeVisible();
    expect(await tableRows(page.getByRole("table", { name: "Exercises" }))).toEqual([
      ["Bench press", ["10"], ["60 kg"]],
    ]);
    // Back finds the calendar as it was: the same day open, the same button focused.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(today).toHaveAttribute("aria-pressed", "true");
    await expect(calendar.getByRole("region", { name: "Sessions on December 9" })).toBeVisible();
    await expect(fromCalendar).toBeFocused();

    // A timer session shows its settings read-only, and cannot be edited (S2, D1).
    await calendar.getByRole("button", { name: /^December 8: 1 timer$/ }).click();
    await opener(
      page,
      "Tabata",
      await written(page, "en", TIMER.finishedAt, { timeStyle: "short" }),
    ).click();
    await expect(page.getByRole("heading", { level: 1, name: "Tabata" })).toBeVisible();
    const settings = page.getByRole("region", { name: "Timer settings" });
    await expect(settings.getByRole("term")).toHaveText([
      "Get ready",
      "Work",
      "Rest",
      "Rounds",
      "Sets",
      "Rest between sets",
    ]);
    await expect(settings.getByRole("definition")).toHaveText([
      "00:10",
      "00:20",
      "00:10",
      "8",
      "1",
      "00:00",
    ]);
    await expect(shown(page).getByText("04:00", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(calendar.getByRole("region", { name: "Sessions on December 8" })).toBeVisible();
  });

  test("editing every field asks first, Cancel keeps editing, and the saved session shows Edited with records, progress and calendar recalculated (S3, S6-S8)", async ({
    page,
  }) => {
    await seed(page, [OLD, TARGET, TIMER]);
    await openApp(page);

    // Before: Bench press peaks at 60 kg on Dec 1, and Dec 7 is a trained day.
    await openProgress(page);
    const records = page.getByRole("region", { name: "Personal records" });
    await expect(records.getByRole("listitem").filter({ hasText: "Bench press" })).toHaveText(
      /Bench press\s*Heaviest: 60 kg · Estimated 1RM: 76 kg/,
    );
    await page.getByRole("combobox", { name: "Exercise" }).selectOption("Bench press");
    await expect(
      page.getByRole("img", { name: /Bench press.*: from 60 kg to 50 kg in 2 sessions/ }),
    ).toBeVisible();
    await openCalendar(page);
    const calendar = page.getByRole("region", { name: "Calendar" });
    await expect(
      calendar.getByRole("button", { name: "December 7: 1 routine", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("group", { name: "History view" })
      .getByRole("button", { name: "Sessions" })
      .click();

    await opener(page, ISOLATE("Legs"), await dateTime(page, "en", TARGET.finishedAt)).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const form = page.getByRole("form", { name: "Edit session" });
    await expect(form).toBeVisible();
    // While editing there is no Back: only Cancel or Save changes.
    await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
    await expect(form.getByLabel("Date", { exact: true })).toBeFocused();
    await expect(form.getByLabel("Date", { exact: true })).toHaveValue("2026-12-07");
    await expect(form.getByLabel("Time", { exact: true })).toHaveValue("18:00");
    await expect(form.getByRole("textbox", { name: "Minutes" })).toHaveValue("40");
    await expect(form.getByRole("textbox", { name: "Seconds" })).toHaveValue("0");

    // Date, time and duration.
    await form.getByLabel("Date", { exact: true }).fill("2026-11-20");
    await form.getByLabel("Time", { exact: true }).fill("07:15");
    await form.getByRole("textbox", { name: "Minutes" }).fill("45");
    await form.getByRole("textbox", { name: "Seconds" }).fill("30");

    // Exercise 1: heavier first set, fewer reps, the second set removed.
    const bench = exercise(page, 1);
    await set(bench, 1).getByRole("textbox", { name: "Reps" }).fill("6");
    await set(bench, 1).getByRole("textbox", { name: "Weight" }).fill("70");
    await bench.getByRole("button", { name: "Remove set 2 of exercise 1" }).click();
    await expect(set(bench, 2)).toHaveCount(0);
    // The last set cannot be removed.
    await expect(bench.getByRole("button", { name: "Remove set 1 of exercise 1" })).toBeDisabled();

    // Exercise 2: renamed, in lb, with a set added.
    const squat = exercise(page, 2);
    await squat.getByRole("textbox", { name: "Exercise name" }).fill("Back squat");
    await set(squat, 1).getByRole("textbox", { name: "Weight" }).fill("220");
    await set(squat, 1).getByRole("combobox", { name: "Weight unit" }).selectOption("lb");
    await squat.getByRole("button", { name: "Add set" }).click();
    await set(squat, 2).getByRole("textbox", { name: "Reps" }).fill("3");
    // A set added takes the unit of the one before.
    await expect(set(squat, 2).getByRole("combobox", { name: "Weight unit" })).toHaveValue("lb");

    // Exercise 3 removed, a new one added.
    await page.getByRole("button", { name: "Remove exercise 3" }).click();
    await expect(exercise(page, 3)).toHaveCount(0);
    await form.getByRole("button", { name: "Add exercise" }).click();
    const plank = exercise(page, 3);
    await plank.getByRole("textbox", { name: "Exercise name" }).fill("Plank");
    await set(plank, 1).getByRole("textbox", { name: "Reps" }).fill("1");

    // Save asks first (S6); Cancel in the dialog keeps editing with everything typed.
    await form.getByRole("button", { name: "Save changes" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Save the changes to this session?" });
    await expect(dialog).toContainText("Records and progress are recalculated with the new data.");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(form).toBeVisible();
    await expect(form.getByLabel("Date", { exact: true })).toHaveValue("2026-11-20");
    await expect(set(bench, 1).getByRole("textbox", { name: "Weight" })).toHaveValue("70");
    await expect(plank.getByRole("textbox", { name: "Exercise name" })).toHaveValue("Plank");
    await page.waitForTimeout(300);
    expect((await storedHistory(page)).find(({ id }) => id === "target")).toEqual(TARGET);

    await form.getByRole("button", { name: "Save changes" }).click();
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(form).toHaveCount(0);

    // Saved whole, with when it was edited (S3, S7, D3).
    const edited: Session = {
      id: "target",
      routine: "Legs",
      exercises: [
        { name: "Bench press", sets: [{ reps: 6, weight: 70, weightUnit: "kg" }] },
        { name: "Back squat", sets: [{ reps: 5, weight: 220, weightUnit: "lb" }, { reps: 3 }] },
        { name: "Plank", sets: [{ reps: 1 }] },
      ],
      finishedAt: at(2026, 11, 20, 7, 15),
      activeMs: 2_730_000,
      editedAt: NOW,
    };
    await expect.poll(() => storedHistory(page)).toEqual([TIMER, OLD, edited]);

    // The detail shows the new values and the mark (S7).
    await expect(page.getByRole("status")).toHaveText("Changes saved.");
    await expect(shown(page).getByText("Edited", { exact: true })).toBeVisible();
    await expect(
      shown(page).getByText(await dateTime(page, "en", edited.finishedAt), { exact: true }),
    ).toBeVisible();
    await expect(shown(page).getByText("45:30", { exact: true })).toBeVisible();
    expect(await tableRows(page.getByRole("table", { name: "Exercises" }))).toEqual([
      ["Bench press", ["6"], ["70 kg"]],
      ["Back squat", ["5", "3"], ["220 lb", "—"]],
      ["Plank", ["1"], ["—"]],
    ]);

    // Back to Sessions: the row says the new time and duration.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    const row = opener(page, ISOLATE("Legs"), await dateTime(page, "en", edited.finishedAt));
    await expect(row).toBeVisible();
    await expect(row).toContainText("45:30");
    await expect(row).toBeFocused();

    // Records and progress are recalculated from the edit (S8).
    await openProgress(page);
    await expect(records.getByRole("listitem").filter({ hasText: "Bench press" })).toHaveText(
      /Bench press\s*Heaviest: 70 kg · Estimated 1RM: 84 kg/,
    );
    await expect(records.getByRole("listitem").filter({ hasText: "Back squat" })).toBeVisible();
    // The old name is gone from the records: "Squat" itself is no longer trained.
    await expect(records.getByRole("listitem").filter({ hasText: /^Squat/ })).toHaveCount(0);
    await page.getByRole("combobox", { name: "Exercise" }).selectOption("Bench press");
    await expect(
      page.getByRole("img", { name: /Bench press.*: from 70 kg to 60 kg in 2 sessions/ }),
    ).toBeVisible();

    // The calendar moved its mark from Dec 7 to Nov 20 (S8).
    await openCalendar(page);
    // An untrained day is no button: Dec 7 lost its mark, Dec 1 and Dec 8 keep theirs.
    await expect(calendar.getByRole("button", { name: /^December \d+: / })).toHaveText(["1", "8"]);
    await expect(calendar.getByRole("button", { name: /^December 7/ })).toHaveCount(0);
    await calendar.getByRole("button", { name: "Previous month" }).click();
    const moved = calendar.getByRole("button", { name: "November 20: 1 routine", exact: true });
    await expect(moved).toBeVisible();
    // Opened from last month's calendar, Back stays on last month.
    await moved.click();
    await opener(
      page,
      ISOLATE("Legs"),
      await written(page, "en", edited.finishedAt, { timeStyle: "short" }),
    ).click();
    await expect(shown(page).getByText("Edited", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(calendar.getByRole("heading", { level: 2, name: "November 2026" })).toBeVisible();
    await expect(moved).toHaveAttribute("aria-pressed", "true");

    // A reload keeps it.
    await page.reload();
    await openTab(page, "History");
    await opener(page, ISOLATE("Legs"), await dateTime(page, "en", edited.finishedAt)).click();
    await expect(shown(page).getByText("Edited", { exact: true })).toBeVisible();
  });

  test("invalid input shows its errors on the fields and saves nothing; Cancel leaves the session as it was (S3, D2)", async ({
    page,
  }) => {
    await seed(page, [OLD, TARGET]);
    await openApp(page);
    await opener(page, ISOLATE("Legs"), await dateTime(page, "en", TARGET.finishedAt)).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const form = page.getByRole("form", { name: "Edit session" });
    const date = form.getByLabel("Date", { exact: true });
    const timeField = form.getByLabel("Time", { exact: true });
    const minutes = form.getByRole("textbox", { name: "Minutes" });
    const seconds = form.getByRole("textbox", { name: "Seconds" });
    const reps = set(exercise(page, 1), 1).getByRole("textbox", { name: "Reps" });
    const weight = set(exercise(page, 1), 1).getByRole("textbox", { name: "Weight" });

    const refused = async (messages: readonly string[], invalid: readonly Locator[]) => {
      await form.getByRole("button", { name: "Save changes" }).click();
      for (const message of messages) {
        await expect(form.getByText(message, { exact: true })).toBeVisible();
      }
      for (const field of invalid) await expect(field).toHaveAttribute("aria-invalid", "true");
      // No confirmation for an invalid edit, and nothing written.
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(await storedHistory(page)).toEqual([TARGET, OLD]);
    };

    await date.fill("2026-12-10");
    await seconds.fill("75");
    await reps.fill("0");
    await weight.fill("abc");
    await refused(
      [
        "The session cannot finish in the future.",
        "Use whole minutes and 0 to 59 seconds.",
        "Use a whole number from 1 to 999.",
        "Use a number like 62.5.",
      ],
      [date, minutes, seconds, reps, weight],
    );

    // A minute after now, today, is still the future; too long a session is refused.
    await date.fill("2026-12-09");
    await timeField.fill("12:01");
    await seconds.fill("0");
    await minutes.fill("10081");
    await reps.fill("1000");
    await weight.fill("1000.5");
    await refused(
      [
        "The session cannot finish in the future.",
        "A session lasts at most a week.",
        "Use a whole number from 1 to 999.",
        "Use a number like 62.5.",
      ],
      [date, minutes, reps, weight],
    );

    await date.fill("");
    await minutes.fill("-1");
    await refused(["Choose a valid date.", "Use whole minutes and 0 to 59 seconds."], [date]);

    // Cancel leaves the session as it was: no mark, the same table.
    await form.getByRole("button", { name: "Cancel" }).click();
    await expect(form).toHaveCount(0);
    await expect(shown(page).getByText("Edited", { exact: true })).toHaveCount(0);
    await expect(shown(page).getByText("40:00", { exact: true })).toBeVisible();
    expect(await tableRows(page.getByRole("table", { name: "Exercises" }))).toEqual([
      ["Bench press", ["8", "6"], ["50 kg", "50 kg"]],
      ["Squat", ["5"], ["100 kg"]],
      ["Curl", ["12"], ["15 kg"]],
    ]);
    expect(await storedHistory(page)).toEqual([TARGET, OLD]);

    // Exactly now is not the future: with every field fixed, it saves.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await date.fill("2026-12-09");
    await timeField.fill("12:00");
    await form.getByRole("button", { name: "Save changes" }).click();
    await page
      .getByRole("alertdialog", { name: "Save the changes to this session?" })
      .getByRole("button", { name: "Save changes" })
      .click();
    await expect
      .poll(() => storedHistory(page))
      .toEqual([{ ...TARGET, finishedAt: NOW, editedAt: NOW }, OLD]);
  });
});

test.describe("the muscles worked (muscle-map T3)", () => {
  // A phone: the muscle is tapped.
  test.use({ locale: "en-US", hasTouch: true });

  test("a routine session shows its muscle map below the exercises, a tapped muscle lists its exercises, and it all fits a 320 px phone (S2, S3, D3, D5)", async ({
    page,
  }) => {
    await seed(page, [OLD, TARGET]);
    await page.setViewportSize({ width: 320, height: 640 });
    await openApp(page);
    const fits = async () => {
      const { scroll, client } = await pageFits(page);
      expect(scroll).toBeLessThanOrEqual(client);
    };

    await opener(page, ISOLATE("Legs"), await dateTime(page, "en", TARGET.finishedAt)).click();
    const muscles = page.getByRole("region", { name: "Muscles worked" });
    await expect(muscles).toBeVisible();
    for (const name of ["Front", "Back"]) {
      const box = (await muscles.getByRole("figure", { name, exact: true }).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    // Bench press, 2 sets: the chest is the most worked, so the strongest red.
    const chest = muscles.getByRole("button", { name: "Chest", exact: true });
    await expect(chest).toHaveAttribute("data-intensity", "4");
    await expect(muscles.getByText("Fewer sets", { exact: true })).toBeVisible();
    await expect(muscles.getByText("More sets", { exact: true })).toBeVisible();
    await fits();

    // Help (feature-help D2, D3): a "?" by the heading opens the muscle map help, and a tip says
    // to tap a muscle until its × is pressed, for good.
    const help = muscles.getByRole("button", { name: "Help: Muscle map", exact: true });
    await help.click();
    const helpDialog = page.getByRole("dialog", { name: "Muscle map" });
    await expect(helpDialog).toContainText("Tap a muscle to see which exercises worked it");
    await helpDialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(helpDialog).toHaveCount(0);
    await expect(help).toBeFocused();
    const tip = muscles.getByRole("note");
    await expect(tip).toContainText("Tap a muscle to see which exercises worked it.");
    for (const control of [help, tip]) {
      const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    await tip.getByRole("button", { name: "Dismiss tip" }).click();
    await expect(page.getByRole("note")).toHaveCount(0);
    await expect(help).toBeFocused();
    // A new visit: the page loads again, its stores kept.
    await openApp(page);
    await opener(page, ISOLATE("Legs"), await dateTime(page, "en", TARGET.finishedAt)).click();
    await expect(muscles).toBeVisible();
    await expect(page.getByRole("note")).toHaveCount(0);
    await fits();

    // A tap on the muscle itself opens its panel; Close closes it.
    await chest.locator("path").first().tap();
    await expect(chest).toHaveAttribute("aria-pressed", "true");
    const panel = page.getByRole("region", { name: "Chest", exact: true });
    await expect(panel.getByRole("listitem")).toHaveText(["Bench press — 2 sets · Primary✎"]);
    await fits();
    await panel.getByRole("button", { name: "Close", exact: true }).click();
    await expect(panel).toHaveCount(0);

    // The same as text, for whoever does not see the colors.
    await muscles.getByText("List of muscles worked", { exact: true }).click();
    await expect(muscles.getByRole("listitem").first()).toHaveText("Chest: 2 sets");
    await fits();
  });
});

test.describe("en español", () => {
  test.use({ locale: "es-AR" });

  test("the detail and the edit form fit in 320 px, with errors and after saving it says Editada (S5, S7)", async ({
    page,
  }) => {
    await seed(page, [OLD, TARGET]);
    await page.setViewportSize({ width: 320, height: 640 });
    await openApp(page, "es");
    const fits = async () => {
      const { scroll, client } = await pageFits(page);
      expect(scroll).toBeLessThanOrEqual(client);
    };

    await opener(
      page,
      ISOLATE("Legs"),
      await dateTime(page, "es", TARGET.finishedAt),
      "es",
    ).click();
    await expect(page.getByRole("heading", { level: 1, name: "Legs" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Ejercicios" })).toBeVisible();
    await fits();

    await page.getByRole("button", { name: "Editar", exact: true }).click();
    const form = page.getByRole("form", { name: "Editar sesión" });
    await expect(form).toBeVisible();
    await fits();
    for (const name of ["Cancelar", "Guardar cambios", "Agregar ejercicio"]) {
      const box = (await form.getByRole("button", { name, exact: true }).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }

    // With an error under every kind of field.
    await form.getByLabel("Fecha", { exact: true }).fill("2026-12-10");
    await form.getByRole("textbox", { name: "Segundos" }).fill("75");
    const first = set(exercise(page, 1, "es"), 1, "es");
    await first.getByRole("textbox", { name: "Reps" }).fill("0");
    await first.getByRole("textbox", { name: "Peso" }).fill("abc");
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(form.getByText("La sesión no puede terminar en el futuro.")).toBeVisible();
    await expect(form.getByText("Escribe un número como 62,5.")).toBeVisible();
    await fits();

    await form.getByLabel("Fecha", { exact: true }).fill("2026-12-08");
    await form.getByRole("textbox", { name: "Segundos" }).fill("0");
    await first.getByRole("textbox", { name: "Reps" }).fill("9");
    await first.getByRole("textbox", { name: "Peso" }).fill("52,5");
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    const dialog = page.getByRole("alertdialog", { name: "¿Guardar los cambios de esta sesión?" });
    await expect(dialog).toContainText(
      "Los récords y el progreso se recalculan con los nuevos datos.",
    );
    await dialog.getByRole("button", { name: "Guardar cambios" }).click();

    await expect(page.getByRole("status")).toHaveText("Cambios guardados.");
    await expect(shown(page).getByText("Editada", { exact: true })).toBeVisible();
    expect(await tableRows(page.getByRole("table", { name: "Ejercicios" }))).toEqual([
      ["Bench press", ["9", "6"], ["52,5 kg", "50 kg"]],
      ["Squat", ["5"], ["100 kg"]],
      ["Curl", ["12"], ["15 kg"]],
    ]);
    await fits();
    await expect
      .poll(async () => (await storedHistory(page)).find(({ id }) => id === "target"))
      .toMatchObject({ finishedAt: at(2026, 12, 8, 18), editedAt: NOW });
  });
});
