import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

declare global {
  interface Window {
    phrases: { text: string; lang: string }[];
    toneCount: number;
    /** Tones and phrases in the order they started, tones as "tone". */
    heard: string[];
  }
}

// Chrome has no voices when headless, so the system voice is replaced by a recorder.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.phrases = [];
    window.toneCount = 0;
    window.heard = [];
    // oxlint-disable-next-line typescript/unbound-method -- called below with apply(this), so it keeps the node as this
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.toneCount += 1;
      window.heard.push("tone");
      return start.apply(this, args);
    };
    // Without an Audio Session API (Chrome, Android) each cue plays as one short clip.
    HTMLMediaElement.prototype.play = function () {
      window.toneCount += 1;
      window.heard.push("tone");
      return Promise.resolve();
    };
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [{ lang: "en-US" }, { lang: "es-ES" }],
        cancel: () => undefined,
        speak: (utterance: { text: string; lang: string }) => {
          if (!utterance.text) return;
          window.phrases.push({ text: utterance.text, lang: utterance.lang });
          window.heard.push(utterance.text);
        },
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        lang = "";
        voice = null;
        onerror = null;
        constructor(readonly text: string) {}
      },
    });
  });
});

const option = (page: Page, name: string) => page.getByRole("switch", { name });
const said = (page: Page) => page.evaluate(() => window.phrases.map(({ text }) => text));

test("with the voice off a workout says nothing and keeps its tones", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: /^Tabata/ }).click();
  await page.getByRole("button", { name: /^Start/ }).click();
  await page.clock.runFor(10_100);
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible();
  expect(await said(page)).toEqual([]);
  expect(await page.evaluate(() => window.toneCount)).toBeGreaterThan(0);
});

test("the chosen announcements are spoken, and the choice survives a reload", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Settings" }).click();
  await option(page, "Voice announcements").check();
  await option(page, "Interval sound").uncheck();
  // Without its beep too, the voice is the only sound left, but for the near-silent hold clip
  // before each spoken number (D9).
  await option(page, "Beep before the voice").uncheck();
  await page.reload();
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(option(page, "Voice announcements")).toBeChecked();
  await expect(option(page, "Interval sound")).not.toBeChecked();
  await expect(option(page, "Beep before the voice")).not.toBeChecked();
  await openTab(page, "Timer");

  await page.getByRole("button", { name: /^Tabata/ }).click();
  await page.getByRole("button", { name: /^Start/ }).click();
  await page.clock.runFor(10_100);
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible();
  // Work lasts 20 seconds, so its halfway and its 10 seconds left share one moment.
  await page.clock.runFor(10_100);
  await page.clock.runFor(10_100);
  await expect(page.getByRole("heading", { name: "Rest", exact: true })).toBeVisible();

  expect(await said(page)).toEqual([
    "Get ready",
    "3",
    "2",
    "1",
    "Work",
    "10 seconds left",
    "3",
    "2",
    "1",
    "Rest",
  ]);
  // The stub cannot tell clips apart, so each hold counts as a "tone": one right before each
  // number, and nothing else.
  expect(await page.evaluate(() => window.heard)).toEqual([
    "Get ready",
    "tone",
    "3",
    "tone",
    "2",
    "tone",
    "1",
    "Work",
    "10 seconds left",
    "tone",
    "3",
    "tone",
    "2",
    "tone",
    "1",
    "Rest",
  ]);
  expect(await page.evaluate(() => window.toneCount)).toBe(6);
});

test("a beep comes before each announcement no tone marks, and the hold before each 3-2-1", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Settings" }).click();
  await option(page, "Voice announcements").check();
  await option(page, "Interval sound").uncheck();
  await expect(option(page, "Beep before the voice")).toBeChecked();
  await openTab(page, "Timer");

  await page.getByRole("button", { name: /^Tabata/ }).click();
  await page.getByRole("button", { name: /^Start/ }).click();
  await page.clock.runFor(10_100);
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible();
  // The near-silent hold before each number counts as a "tone" too: the stub cannot tell clips
  // apart, so this order only shows it plays right before each number (D9).
  expect(await page.evaluate(() => window.heard)).toEqual([
    "tone",
    "Get ready",
    "tone",
    "3",
    "tone",
    "2",
    "tone",
    "1",
    "tone",
    "Work",
  ]);
});

test("the voice speaks the app's language", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await openTab(page, "Profile");
  await page.getByRole("button", { name: "Settings" }).click();
  await option(page, "Voice announcements").check();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Español" }).click();
  await openTab(page, "Timer");
  await page.getByRole("button", { name: /^Iniciar/ }).click();
  expect(await page.evaluate(() => window.phrases)).toEqual([{ text: "Prepárate", lang: "es" }]);
});
