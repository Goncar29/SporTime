import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

/** One <audio> element the app created, as this page saw it. */
type ClipRecord = {
  src: string;
  /** Its duration once its metadata loaded, or null before that. */
  duration: number | null;
  /** How each of the app's play() calls ended: "resolved", or the rejection's name. */
  plays: string[];
};

declare global {
  interface Window {
    cueClips: ClipRecord[];
    cspViolations: { directive: string; blockedURI: string }[];
  }
}

type HeaderRule = { regex?: string; headers: { key: string; value: string }[] };
type HostingSite = { target: string; headers: HeaderRule[] };

/** The live site's page rule that sends the Content-Security-Policy, read from firebase.json. */
async function livePageCsp() {
  const { hosting } = JSON.parse(await readFile("firebase.json", "utf8")) as {
    hosting: HostingSite[];
  };
  const live = hosting.find(({ target }) => target === "live");
  for (const rule of live?.headers ?? []) {
    const csp = rule.headers.find(({ key }) => key === "Content-Security-Policy");
    if (csp && rule.regex) return { pattern: new RegExp(rule.regex), policy: csp.value };
  }
  throw new Error("firebase.json: the live site sends no Content-Security-Policy");
}

// Unlike the other sound tests, play() is only observed here, never replaced, so the app's
// real clips load and play under the policy the live site sends (D10, review R3-003).
test("the cue clips load and play under the live site's Content-Security-Policy", async ({
  page,
}) => {
  const { pattern, policy } = await livePageCsp();
  // vp preview sends no CSP, so the page gets the one Firebase Hosting would send for it.
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (!request.isNavigationRequest() || !pattern.test(new URL(request.url()).pathname)) {
      return route.fallback();
    }
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "content-security-policy": policy },
    });
  });
  await page.addInitScript(() => {
    window.cueClips = [];
    window.cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.cspViolations.push({
        directive: event.effectiveDirective,
        blockedURI: event.blockedURI,
      });
    });
    const records = new WeakMap<HTMLMediaElement, ClipRecord>();
    window.Audio = new Proxy(window.Audio, {
      construct(target, args: [string?]) {
        const clip = new target(...args);
        const record: ClipRecord = { src: clip.src, duration: null, plays: [] };
        clip.addEventListener("loadedmetadata", () => {
          record.duration = clip.duration;
        });
        records.set(clip, record);
        window.cueClips.push(record);
        return clip;
      },
    });
    // oxlint-disable-next-line typescript/unbound-method -- called below with call(this), so it keeps the element as this
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const playing = play.call(this);
      const record = records.get(this);
      playing.then(
        () => record?.plays.push("resolved"),
        (error: unknown) => record?.plays.push(error instanceof Error ? error.name : String(error)),
      );
      return playing;
    };
  });

  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: /^Tabata/ }).click();
  // A real click, so the clips may play without being muted.
  await page.getByRole("button", { name: /^Start/ }).click();
  await page.clock.runFor(10_100);
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible();

  const played = async () =>
    (await page.evaluate(() => window.cueClips)).filter(({ plays }) => plays.length > 0);
  await expect.poll(async () => (await played()).length).toBeGreaterThan(0);
  for (const clip of await played()) {
    expect(clip.src).toMatch(/^blob:/);
    // Every play() the app made resolved, so none fell back to the Web Audio tone.
    expect(clip.plays.filter((outcome) => outcome !== "resolved")).toEqual([]);
    // Chrome only asks Android to lower the music for a clip of known length under 5 s (D5).
    const duration = clip.duration ?? Number.NaN;
    expect(Number.isFinite(duration)).toBe(true);
    expect(duration).toBeGreaterThan(0);
    expect(duration).toBeLessThan(5);
  }
  expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
});
