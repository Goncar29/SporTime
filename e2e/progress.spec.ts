import { expect, test } from "@playwright/test";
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
