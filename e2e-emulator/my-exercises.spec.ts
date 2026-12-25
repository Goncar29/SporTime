import { expect, test, type Page } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  openTab,
  openedPage,
  signInAs,
  startButton,
  storedMuscles,
  uniqueName,
  writeStoredMany,
} from "./helpers";

test.beforeEach(clearEmulatorData);

const ISOLATE = (name: string) => `\u2068${name}\u2069`;
const ROUTINES = 25;
/** Past one page of `listAll` (500), and far past what the other screens load. */
const SESSIONS = 1_000;

/** Seeds one routine as the app stores it, with one exercise, bypassing the rules and the page. */
async function putRoutine(uid: string, at: number) {
  const response = await fetch(
    `http://127.0.0.1:8080/v1/projects/demo-sportime/databases/(default)/documents/users/${uid}/routines/r${at}`,
    {
      method: "PATCH",
      headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          name: { stringValue: `Routine ${at}` },
          createdAt: { integerValue: String(1_700_000_000_000 + at) },
          stages: {
            arrayValue: {
              values: [
                { mapValue: { fields: { exercises: { stringValue: `Move ${at}\t5\t\t\t\t` } } } },
              ],
            },
          },
        },
      }),
    },
  );
  if (!response.ok) throw new Error(`Firestore emulator answered ${response.status}`);
}

const main = (page: Page) => page.getByRole("main");
const openMyExercises = async (page: Page) => {
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "My exercises", exact: true }).click();
};

test("My exercises reads every routine and session from the server, corrects one of an old session, and says what it lacks offline (muscle-map T4b, D13)", async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  const uid = await signInAs(await openedPage(page), uniqueName("exercises"));
  await Promise.all(Array.from({ length: ROUTINES }, (_, at) => putRoutine(uid, at)));
  await writeStoredMany(
    uid,
    "history",
    Array.from({ length: SESSIONS }, (_, at) => ({
      id: `s${at}`,
      fields: {
        routine: "Push",
        exercises: at === 0 ? "Malabares\t5" : "Press banca\t8x50kg 6x50kg",
        finishedAt: 1_700_000_000_000 + at * 60_000,
        activeMs: 2_400_000,
      },
    })),
  );
  await expect(startButton(page)).toBeVisible();
  // This device's copy has the newest routines only.
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Routines", exact: true }).click();
  await expect(page.getByText("Routine 24")).toBeVisible();

  await openMyExercises(page);
  const status = main(page).getByRole("status");
  await expect(status).toHaveText(`${ROUTINES + 2} exercises`, { timeout: 60_000 });
  await expect(main(page).getByRole("listitem")).toHaveCount(ROUTINES + 2);

  const filter = main(page).getByRole("checkbox", { name: "Only the ones not recognised" });
  await filter.check();
  await main(page)
    .getByRole("button", { name: `Edit ${ISOLATE("Malabares")}'s muscles` })
    .click();
  const sheet = page.getByRole("dialog", { name: `Muscles of “${ISOLATE("Malabares")}”` });
  await sheet
    .getByRole("group", { name: "Forearms", exact: true })
    .getByRole("radio", { name: "Primary", exact: true })
    .check();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(status).toHaveText(`${ROUTINES} exercises not recognised`);
  await eventually(() => storedMuscles(uid)).toEqual({ malabares: [["forearms"], []] });

  // Offline the history cannot be read whole: what this device has is listed, and it says so.
  await context.setOffline(true);
  await openMyExercises(page);
  const failed = main(page).getByText(
    /^We couldn't read your whole history, so some exercises may be missing\./,
  );
  await expect(failed).toBeVisible({ timeout: 60_000 });
  await expect(status).toHaveText("");
  await expect(main(page).getByRole("listitem")).toHaveCount(ROUTINES);
  await context.setOffline(false);
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(status).toHaveText(`${ROUTINES + 2} exercises`, { timeout: 60_000 });
  await expect(failed).toHaveCount(0);
});
