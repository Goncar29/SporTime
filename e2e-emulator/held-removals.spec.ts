import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  clearEmulatorData,
  eventually,
  googleButton,
  markPage,
  openBody,
  openContacts,
  openedPage,
  openTab,
  queuedWrites,
  reloaded,
  restoreNetwork,
  saveBodyDay,
  signInAs,
  stallNetwork,
  startButton,
  stored,
  storedBody,
  uniqueName,
  writeStored,
} from "./helpers";

/**
 * What is removed here before Firestore can take it is held on this device (silent-data-loss S2.2,
 * D3, D4), in a real browser, where a stalled network holds up Auth's start-up for a while.
 */
test.beforeEach(clearEmulatorData);
test.describe.configure({ timeout: 180_000 });

const DAY = "2025-03-01";
const entries = (page: Page) => page.getByRole("list", { name: "Entries" }).getByRole("listitem");
const idsOf = async (uid: string, kind: "contacts" | "blocked") =>
  (await stored(uid, kind))
    .map(({ name }) => name.split("/").pop() ?? "")
    .sort((a, b) => (a < b ? -1 : 1));
const heldHere = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage).filter((name) => name.startsWith("sportime.outbox.")),
  );

/** A day on the server, replaced and then deleted on a page whose start-up is stalled. */
async function deletedWhileStalled(page: Page, context: BrowserContext) {
  const uid = await signInAs(await openedPage(page), uniqueName("stalled"));
  await openBody(page, "en");
  await saveBodyDay(page, DAY, { "Weight (kg)": "82" });
  await eventually(() => storedBody(uid)).toEqual([{ id: DAY, date: DAY, weightG: 82_000 }]);
  await eventually(() => queuedWrites(page)).toBe(0);

  await stallNetwork(context);
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  await openBody(page, "en");
  // Firestore has not started, so only what is held here is known.
  await expect(page.getByText("Loading…")).toBeVisible();
  await saveBodyDay(page, DAY, { "Weight (kg)": "80" });
  await expect(entries(page)).toHaveText(/Weight 80 kg/);
  await page.getByRole("button", { name: "Delete the entry for Mar 1, 2025" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(entries(page)).toHaveCount(0);
  return uid;
}

test("a day deleted during a stalled start-up stays deleted after closing the app (S2.2)", async ({
  page,
  context,
}) => {
  const uid = await deletedWhileStalled(page, context);
  await page.close();
  await restoreNetwork(context);
  expect(await storedBody(uid)).toHaveLength(1);

  const later = await context.newPage();
  await later.goto("/");
  await openBody(later, "en");
  await eventually(() => storedBody(uid)).toEqual([]);
  await expect(later.getByText(/^No entries yet/)).toBeVisible();
  await expect.poll(() => heldHere(later)).toEqual([]);
  await later.waitForTimeout(3_000);
  expect(await storedBody(uid)).toEqual([]);
});

test("signing out with a removal held here warns, and signing out anyway leaves nothing here (D3)", async ({
  page,
  context,
}) => {
  const uid = await deletedWhileStalled(page, context);
  // As a contact removed and someone unblocked would be.
  await page.evaluate((who) => {
    for (const kind of ["contact", "blocked"]) {
      const draft = { id: "bob", removed: true, since: "" };
      const key = `sportime.outbox.${kind}Removals#bob.${who}`;
      localStorage.setItem(key, JSON.stringify({ id: "bob", draft }));
    }
  }, uid);
  expect(await heldHere(page)).toHaveLength(3);
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  const warning = page.getByRole("alertdialog");
  await expect(warning).toHaveAccessibleDescription(/unsent/, { timeout: 60_000 });
  // Offline before the stall ends, so the network never works while the removals are still held.
  await context.setOffline(true);
  await restoreNetwork(context);
  await markPage(page);
  await warning.getByRole("button", { name: "Sign out anyway" }).click();
  await reloaded(page);
  await expect(googleButton(page)).toBeVisible();
  expect(await heldHere(page)).toEqual([]);
  await context.setOffline(false);
  await page.waitForTimeout(3_000);
  expect(await storedBody(uid)).toEqual([{ id: DAY, date: DAY, weightG: 82_000 }]);
});

test("a contact and an unblock left held by an earlier visit are removed on reconnect, but never a newer block (D4)", async ({
  page,
  context,
}) => {
  const uid = await signInAs(await openedPage(page), uniqueName("held"));
  const person = (name: string) => ({ name, email: `${name.toLowerCase()}@example.com` });
  for (const name of ["Ann", "Bob"]) {
    const id = name.toLowerCase();
    await writeStored(`users/${uid}/contacts/${id}`, { ...person(name), uid: id, photo: "" });
  }
  await writeStored(`users/${uid}/blocked/carl`, person("Carl"));
  // Blocked again on another device since, under the name they use now.
  await writeStored(`users/${uid}/blocked/dora`, { ...person("Dora"), name: "Dora II" });
  await openContacts(page);
  const contacts = page.getByRole("list", { name: "Contacts" }).getByRole("listitem");
  await expect(contacts).toHaveCount(2);

  await context.setOffline(true);
  await page.evaluate((who) => {
    const since = localStorage.getItem("sportime.signedOut") ?? "";
    const hold = (kind: string, id: string, was?: object) => {
      const draft = { id, removed: true, ...(was && { was }), since };
      localStorage.setItem(
        `sportime.outbox.${kind}Removals#${id}.${who}`,
        JSON.stringify({ id, draft }),
      );
    };
    hold("contact", "bob");
    hold("blocked", "carl", { name: "Carl", email: "carl@example.com" });
    hold("blocked", "dora", { name: "Dora", email: "dora@example.com" });
  }, uid);
  await page.reload();
  await openContacts(page);
  await expect(contacts).toHaveText([/Ann/]);
  await page.getByRole("button", { name: "Blocked", exact: true }).click();
  await expect(page.getByText(/^You haven't blocked anyone\./)).toBeVisible();
  // Proves it was offline: without that this test could not fail.
  await page.waitForTimeout(2_000);
  expect(await idsOf(uid, "contacts")).toEqual(["ann", "bob"]);
  expect(await idsOf(uid, "blocked")).toEqual(["carl", "dora"]);

  await context.setOffline(false);
  await eventually(() => idsOf(uid, "contacts")).toEqual(["ann"]);
  await eventually(() => idsOf(uid, "blocked")).toEqual(["dora"]);
  await expect(page.getByRole("list", { name: "Blocked" }).getByRole("listitem")).toHaveText([
    /Dora II/,
  ]);
  await expect.poll(() => heldHere(page)).toEqual([]);
  await page.waitForTimeout(3_000);
  expect(await idsOf(uid, "blocked")).toEqual(["dora"]);
});
