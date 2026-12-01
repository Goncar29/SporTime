import { expect, test } from "@playwright/test";
import { openTab } from "./helpers";

/** The fake signed-in user (see fakeAuthGateway). */
const ME = "athlete@example.com";
/** Someone else, listed in the fake directory the way a listed account's entry is stored. */
const COACH = { email: "coach@example.com", uid: "coach-uid", name: "Coach Carla" };

test("Share SporTime shows a QR code of the app's address, with the address as text", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
  const address = `${new URL(page.url()).origin}/`;

  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Share SporTime" }).click();
  await expect(page.getByRole("img", { name: `QR code: ${address}`, exact: true })).toBeVisible();
  await expect(page.getByText(address, { exact: true })).toBeVisible();
});

test("My contact QR offers to be findable first, then shows a QR code of my add link", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
  const link = `${new URL(page.url()).origin}/?add=${encodeURIComponent(ME)}`;

  await openTab(page, "Profile");
  await page.getByRole("button", { name: "My contact QR" }).click();
  const letFind = page.getByRole("button", { name: "Let people find me" });
  await expect(letFind).toBeVisible();
  await expect(page.getByRole("img", { name: /^QR code:/ })).toHaveCount(0);

  await letFind.click();
  await expect(page.getByRole("img", { name: `QR code: ${link}`, exact: true })).toBeVisible();
  await expect(letFind).toBeHidden();
});

test("an add link opened signed out asks to sign in, then confirms before adding the contact", async ({
  page,
}) => {
  await page.addInitScript((coach) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("sportime.fakeAuth", "signed-out");
      localStorage.setItem(
        `sportime.fakeDirectory.${coach.email}`,
        JSON.stringify({ uid: coach.uid, name: coach.name, photo: "" }),
      );
      sessionStorage.setItem("seeded", "true");
    }
  }, COACH);
  await page.goto(`/?add=${encodeURIComponent(COACH.email)}`);

  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add contact" })).toBeVisible();
  await expect(page.getByText(COACH.name, { exact: true })).toBeVisible();
  await expect(page.getByText(COACH.email, { exact: true })).toBeVisible();
  expect(page.url()).not.toContain("add=");

  await page.getByRole("button", { name: "Add contact" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contacts" })).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Contacts" }).getByRole("listitem").filter({
      hasText: COACH.name,
    }),
  ).toHaveCount(1);
});
