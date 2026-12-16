import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { openExport } from "../e2e/helpers";
import {
  clearEmulatorData,
  finishStopwatch,
  holdWrites,
  queuedWrites,
  signIn,
  storedIds,
  writeStoredMany,
  type WritableValue,
} from "./helpers";

test.beforeEach(clearEmulatorData);

/** Past one page of `listAll` (500) and an exact multiple of it, so its last page is full. */
const SERVER_SESSIONS = 1_000;

/** One second apart, ending an hour ago; every fifth is a timer session. */
const serverSessions = (now: number) =>
  Array.from({ length: SERVER_SESSIONS }, (_, index) => {
    const id = `seed-${String(index).padStart(4, "0")}`;
    const finishedAt = now - 3_600_000 - index * 1_000;
    const fields: { [key: string]: WritableValue } =
      index % 5 === 4
        ? {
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
          }
        : {
            // Stored like the app stores it: one exercise per line, its name, a tab, its sets.
            routine: `Push ${index}`,
            exercises: "Press banca\t8x62.5kg 10x60kg\nDominadas\t12 -",
            finishedAt,
            activeMs: 1_800_000,
          };
    return { id, fields };
  });

interface ExportedSession {
  id: string;
  type: "routine" | "timer";
  finishedAtMs: number;
}

test("Export my data downloads every session the server holds, plus those not sent yet, once each (data-export T4, S4, D5)", async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  const uid = await signIn(page, "exporter");
  const now = await page.evaluate(() => Date.now());

  const seeded = serverSessions(now);
  const seedStart = Date.now();
  await writeStoredMany(uid, "history", seeded);
  const seedMs = Date.now() - seedStart;
  expect(await storedIds(uid, "history")).toHaveLength(SERVER_SESSIONS);

  // A session finished now, whose write the server never gets during the export.
  const writes = await holdWrites(context);
  await finishStopwatch(page);
  await expect.poll(() => queuedWrites(page)).toBeGreaterThan(0);

  // Sessions still in this device's outbox, as a tab whose sign-in check stalled leaves them:
  // one the server never got, and an older copy of one it already holds, which must not repeat.
  await page.evaluate(
    ({ uid, now }) => {
      const put = (id: string, draft: object) => {
        localStorage.setItem(
          `sportime.outbox.routineSessions#${id}.${uid}`,
          JSON.stringify({ id, draft }),
        );
      };
      put("outbox-only", {
        routine: "Pending",
        exercises: [{ name: "Sentadilla", sets: [{ reps: 5, weight: 100, weightUnit: "kg" }] }],
        finishedAt: now - 60_000,
        activeMs: 600_000,
      });
      put("seed-0007", {
        routine: "Push 7 (held copy)",
        exercises: [{ name: "Press banca", sets: [{ reps: 1 }] }],
        finishedAt: now - 30_000,
        activeMs: 1_000,
      });
    },
    { uid, now },
  );

  await openExport(page, "en");
  await expect(page.getByRole("heading", { level: 1, name: "Export my data" })).toBeVisible();
  const exportStart = Date.now();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 120_000 }),
    page.getByRole("button", { name: "Download JSON", exact: true }).click(),
  ]);
  const exportMs = Date.now() - exportStart;
  const all = SERVER_SESSIONS + 2;
  // The JSON also carries the body log (body log T4, D7), empty for this account.
  await expect(page.getByRole("status")).toHaveText(
    `Exported ${all} sessions and 0 measurement entries.`,
  );
  await expect(page.getByRole("alert")).toHaveCount(0);

  expect(download.suggestedFilename()).toMatch(/^sportime-\d{4}-\d{2}-\d{2}\.json$/);
  const file = JSON.parse(await readFile(await download.path(), "utf8")) as {
    app: string;
    version: number;
    sessions: ExportedSession[];
    body: unknown[];
  };
  expect(file.app).toBe("SporTime");
  expect(file.version).toBe(2);
  expect(file.body).toEqual([]);
  const ids = file.sessions.map(({ id }) => id);
  expect(ids).toHaveLength(all);
  expect(new Set(ids).size).toBe(all);
  // Every seeded session, the one held in the outbox, and the stopwatch session not sent yet.
  const extra = ids.filter((id) => !id.startsWith("seed-") && id !== "outbox-only");
  expect(extra).toHaveLength(1);
  expect(new Set(ids)).toEqual(new Set([...seeded.map(({ id }) => id), "outbox-only", ...extra]));
  // What the server holds wins over the held copy of the same session.
  expect(file.sessions.find(({ id }) => id === "seed-0007")).toMatchObject({
    type: "routine",
    finishedAtMs: now - 3_600_000 - 7_000,
  });
  expect(file.sessions.filter(({ type }) => type === "timer")).toHaveLength(
    SERVER_SESSIONS / 5 + 1,
  );
  // Newest first.
  const times = file.sessions.map(({ finishedAtMs }) => finishedAtMs);
  expect(times).toEqual([...times].sort((a, b) => b - a));
  // The server still lacks the held write, so the export did not read it from there.
  expect(await storedIds(uid, "history")).not.toContain(extra[0]);

  await writes.release();
  test.info().annotations.push({
    type: "timing",
    description: `seeded ${SERVER_SESSIONS} sessions in ${seedMs} ms; exported ${all} in ${exportMs} ms`,
  });
  console.log(
    `history-export: seeded ${SERVER_SESSIONS} sessions in ${seedMs} ms; exported ${all} in ${exportMs} ms`,
  );
});
