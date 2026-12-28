import { expect, test, type CDPSession, type Locator, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/**
 * The gym mode of timers and rests, under a real finger (gym-mode S2, S3, S7, S8, D8, D9), in the
 * language with the longest words.
 */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const LONG_NAME =
  "Press de banca inclinado con mancuernas y agarre neutro, tres segundos abajo y uno arriba";
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [
    {
      exercises: [
        { name: LONG_NAME, repsMin: 8, restSeconds: 90 },
        { name: "Remo", repsMin: 8 },
      ],
    },
  ],
};

interface Point {
  x: number;
  y: number;
}

/** A finger, as the device sends it: the browser makes the taps, clicks and scrolls out of it. */
async function finger(page: Page) {
  const session: CDPSession = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Point[]) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  return {
    down: (...at: Point[]) => send("touchStart", at),
    move: (...at: Point[]) => send("touchMove", at),
    up: () => send("touchEnd", []),
    async tap(at: Point) {
      await send("touchStart", [at]);
      await page.waitForTimeout(60);
      await send("touchEnd", []);
    },
  };
}

const middleOf = async (locator: Locator): Promise<Point> => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const unlockButton = (page: Page) =>
  page.getByRole("button", {
    name: /^(Mantén presionado 1 s para desbloquear|Sigue presionando…)$/,
  });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const cover = (page: Page) => page.locator("[class*=cover]");
const locked = async (page: Page) => {
  await expect(cover(page)).toHaveAttribute("data-locked", "true");
  await expect(unlockButton(page)).toBeVisible();
};

async function startTimer(page: Page, mode = /^Tabata/) {
  await page.goto("/");
  await page.getByRole("button", { name: mode }).click();
  await page.getByRole("button", { name: /^Iniciar/ }).click();
}

async function trainPush(page: Page) {
  await page.addInitScript(
    ({ key, routine }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([routine]));
    },
    { key: ROUTINES_KEY, routine: PUSH },
  );
  await page.goto("/");
  await openTab(page, "Perfil");
  await button(page, "Rutinas").click();
  await page.getByRole("button", { name: /^\u2068Push\u2069 / }).click();
  await button(page, "Entrenar \u2068Push\u2069").click();
}

/** Everything the locked screen shows is on screen, in each place it moves to, and nothing overlaps. */
async function fits(page: Page) {
  const problems = await page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>("[class*=sheet]")!;
    const cover = sheet.parentElement!;
    const parts = [...sheet.querySelectorAll<HTMLElement>("h1, h2, p, [role=timer], button")];
    const found: string[] = [];
    const place = [sheet.style.getPropertyValue("--x"), sheet.style.getPropertyValue("--y")];
    const inside = ({ left, top, right, bottom }: DOMRect) =>
      left >= 0 && top >= 0 && right <= window.innerWidth && bottom <= window.innerHeight;
    /** What the characters really take, which a box as tall as its line may not hold. */
    const inked = (part: HTMLElement) => {
      const range = document.createRange();
      range.selectNodeContents(part);
      return range.getBoundingClientRect();
    };
    for (const x of [-1, 0, 1]) {
      for (const y of [-1, 0, 1]) {
        sheet.style.setProperty("--x", String(x));
        sheet.style.setProperty("--y", String(y));
        for (const part of parts) {
          if (part.textContent === "") continue;
          const box = part.getBoundingClientRect();
          const across = part.getAttribute("role") === "timer" ? inked(part) : box;
          if (!inside(box) || across.left < 0 || across.right > window.innerWidth)
            found.push(`${part.textContent} is out at ${x},${y}`);
        }
      }
    }
    const boxes = parts
      .filter((part) => part.textContent !== "")
      .map((part) => part.getBoundingClientRect());
    boxes.forEach((a, index) => {
      for (const b of boxes.slice(index + 1)) {
        const apart =
          a.right <= b.left + 1 ||
          b.right <= a.left + 1 ||
          a.bottom <= b.top + 1 ||
          b.bottom <= a.top + 1;
        if (!apart) found.push(`${parts[index]?.textContent} overlaps`);
      }
    });
    sheet.style.setProperty("--x", place[0]!);
    sheet.style.setProperty("--y", place[1]!);
    if (cover.scrollWidth > cover.clientWidth) found.push("it overflows");
    return found;
  });
  expect(problems).toEqual([]);
  await pageFits(page);
}

/** Against the device's width: a phone's window grows with a page that is too wide. */
const pageFits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );

/** The usual screen with the gym mode's buttons: each is whole, and off what comes next. */
async function controlsFit(page: Page) {
  await pageFits(page);
  const next = (await page.getByText(/^Sigue: /).boundingBox())!;
  for (const control of await page.getByRole("main").getByRole("button").all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    expect((await control.boundingBox())!.y).toBeGreaterThanOrEqual(next.y + next.height - 1);
  }
}

/** The digits take what they can: most of the width, or of the height left. */
async function isBig(page: Page) {
  const { width, height } = page.viewportSize()!;
  const box = (await cover(page).getByRole("timer").boundingBox())!;
  expect(Math.max(box.width / width, box.height / height)).toBeGreaterThan(
    width > height ? 0.45 : 0.85,
  );
}

const SIZES = [
  { width: 320, height: 568, isMobile: true },
  { width: 390, height: 844, isMobile: true },
  { width: 844, height: 390, isMobile: true },
  { width: 1280, height: 800, isMobile: false },
];

for (const { width, height, isMobile } of SIZES) {
  test.describe(`gym mode at ${width}x${height}`, () => {
    test.use({ locale: "es-AR", viewport: { width, height }, hasTouch: true, isMobile });

    test("a timer: a tap does nothing, a hold unlocks and presses nothing under it, and it is remembered", async ({
      page,
    }) => {
      await startTimer(page);
      // Where the usual controls are, to press there while it is locked.
      const pause = await middleOf(button(page, "Pausa"));
      const skip = await middleOf(button(page, "Saltar"));
      await controlsFit(page);
      const enter = button(page, "Modo gimnasio");
      await expect(enter).toBeInViewport({ ratio: 1 });
      const hand = await finger(page);
      await hand.tap(await middleOf(enter));
      await locked(page);
      await fits(page);
      await isBig(page);

      for (const at of [pause, skip, await middleOf(unlockButton(page)), pause, pause]) {
        await hand.tap(at);
        await page.waitForTimeout(80);
      }
      await locked(page);
      await expect(page.getByRole("heading", { level: 1, name: "Prepárate" })).toBeVisible();

      // Too short.
      await hand.down(pause);
      await expect(cover(page)).toHaveAttribute("data-holding", "true");
      // Far from the second, as a slow machine adds its own time.
      await page.waitForTimeout(300);
      const progress = (await page.locator("[class*=progress]").boundingBox())!;
      expect(progress.width / width).toBeGreaterThan(0.2);
      expect(progress.width / width).toBeLessThan(0.95);
      await hand.up();
      await expect(cover(page)).toHaveAttribute("data-holding", "false");
      await page.waitForTimeout(700);
      await locked(page);

      // Long enough, right where Pause comes up, and lifted later.
      await hand.down(pause);
      await expect(button(page, "Pausa")).toBeVisible();
      await page.waitForTimeout(300);
      await hand.up();
      await expect(cover(page)).toHaveCount(0);
      // Pause was not pressed; then it is, by a tap.
      await expect(button(page, "Pausa")).toBeVisible();
      await expect(button(page, "Bloquear")).toBeInViewport({ ratio: 1 });
      await expect(button(page, "Desactivar modo gimnasio")).toBeInViewport({ ratio: 1 });
      await controlsFit(page);
      await hand.tap(await middleOf(button(page, "Pausa")));
      await expect(page.getByRole("heading", { level: 1, name: "En pausa" })).toBeVisible();
      await expect(cover(page)).toHaveCount(0);
      await controlsFit(page);
      await button(page, "Reanudar").tap();
      await locked(page);

      // The next one, after a reload.
      await page.reload();
      await button(page, "Descartar").click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
      await page.getByRole("button", { name: /^Iniciar/ }).click();
      await locked(page);
    });

    test("a rest: nothing behind is pressed or scrolls, and its end logs no set", async ({
      page,
    }) => {
      await page.clock.install();
      await trainPush(page);
      // From here only the test moves the time, however slow the machine is.
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
      const setDone = button(page, "Serie hecha");
      const sets = page.getByRole("list", { name: "Series hechas" }).getByRole("listitem");
      await setDone.click();
      await button(page, "Modo gimnasio").click();
      await locked(page);
      await expect(cover(page)).toContainText(LONG_NAME);
      await fits(page);
      await isBig(page);

      // A finger dragged over it, and taps where Set done is.
      const hand = await finger(page);
      const scrolled = await page.evaluate(() => window.scrollY);
      const center = { x: width / 2, y: height / 2 };
      await hand.down(center);
      for (let step = 1; step <= 8; step += 1)
        await hand.move({ ...center, y: center.y - step * 15 });
      await hand.up();
      await page.mouse.move(center.x, center.y);
      if (!isMobile) await page.mouse.wheel(0, 300);
      const under = await setDone.evaluate((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      });
      const visible = under.y > 0 && under.y < height ? under : center;
      await hand.tap(visible);
      await hand.tap(visible);
      await locked(page);
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);

      // It ends under a finger that is lifted then: the page is as it was, with no set logged.
      await page.clock.runFor(88_900);
      await hand.down(visible);
      await page.clock.runFor(900);
      await locked(page);
      await hand.up();
      await hand.down(visible);
      // The rest is over at 90 s, before this finger has held it for 1 s.
      await page.clock.runFor(700);
      await expect(page.getByRole("timer")).toHaveCount(0);
      await expect(cover(page)).toHaveAttribute("data-locked", "false");
      await hand.up();
      await hand.tap(visible);
      await page.clock.runFor(1_500);
      await expect(cover(page)).toHaveCount(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
      await expect(sets).toHaveCount(1);

      // The next set is logged by touch, and its rest is locked again.
      await setDone.scrollIntoViewIfNeeded();
      await hand.tap(await middleOf(setDone));
      await locked(page);
      await expect(cover(page).getByRole("timer")).toHaveText("01:30");

      // Unlocked, the rest's own buttons are whole, and Skip rest is not pressed by the hold.
      await hand.down(center);
      await page.clock.runFor(1_100);
      await hand.up();
      await page.clock.runFor(300);
      await expect(cover(page)).toHaveCount(0);
      for (const name of ["Saltar descanso", "Bloquear", "Desactivar modo gimnasio"]) {
        const cut = await button(page, name).evaluate(
          ({ scrollWidth, clientWidth }) => scrollWidth - clientWidth,
        );
        expect(cut).toBeLessThanOrEqual(0);
      }
      await pageFits(page);
    });

    test("two fingers neither zoom it nor press anything, and one that slides away does not unlock", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        localStorage.setItem("sportime.gymMode", "true");
      });
      await startTimer(page);
      await locked(page);
      const hand = await finger(page);
      const at = { x: width / 2, y: height / 2 };
      await hand.down(at, { x: at.x + 30, y: at.y });
      for (let step = 1; step <= 6; step += 1) {
        await hand.move({ x: at.x - step * 12, y: at.y }, { x: at.x + 30 + step * 12, y: at.y });
      }
      await page.waitForTimeout(1_200);
      await hand.up();
      await locked(page);
      expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);
      expect(await page.evaluate(() => getSelection()?.toString())).toBe("");
    });
  });
}

test.describe("what it shows", () => {
  test.use({ locale: "es-AR", viewport: { width: 320, height: 568 }, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("sportime.gymMode", "true");
    });
  });

  test("fits with hours, laps and the longest phase", async ({ page }) => {
    await page.clock.install();
    await startTimer(page, /^Cronómetro/);
    await locked(page);
    await page.clock.fastForward("02:00:00");
    await page.clock.runFor(200);
    await expect(page.getByRole("timer")).toHaveText(/^\d:\d\d:\d\d$/);
    await fits(page);
    await page.clock.fastForward("10:00:00");
    await page.clock.runFor(200);
    await expect(page.getByRole("timer")).toHaveText(/^\d\d:\d\d:\d\d$/);
    await fits(page);
  });

  test("its texts keep a contrast of 4.5 to 1 in every phase, also while it is held (S2)", async ({
    page,
  }) => {
    await startTimer(page);
    await locked(page);
    const lowest = await page.evaluate(() => {
      const cover = document.querySelector<HTMLElement>("[class*=cover]")!;
      const numbers = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
      const light = (channels: number[]) => {
        const [r = 0, g = 0, b = 0] = channels.map((channel) => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ground = numbers(getComputedStyle(cover).backgroundColor).slice(0, 3);
      const wash = numbers(
        getComputedStyle(cover.querySelector("[class*=progress]")!).backgroundColor,
      );
      const held = ground.map((channel, index) => channel + (wash[index]! - channel) * wash[3]!);
      const ratios: number[] = [];
      for (const phase of ["prepare", "work", "rest", "setRest"]) {
        cover.dataset.phase = phase;
        for (const part of cover.querySelectorAll("h1, span, p, [role=timer], button")) {
          const ink = light(numbers(getComputedStyle(part).color).slice(0, 3));
          for (const under of [ground, held]) {
            const back = light(under);
            ratios.push((Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05));
          }
        }
      }
      return Math.min(...ratios);
    });
    expect(lowest).toBeGreaterThanOrEqual(4.5);
  });

  test("its digits move from time to time (D9)", async ({ page }) => {
    await page.clock.install();
    await startTimer(page, /^Cronómetro/);
    await locked(page);
    await page.clock.runFor(12_000);
    const place = async () => {
      const { x, y } = (await page.getByRole("timer").boundingBox())!;
      return `${Math.round(x)},${Math.round(y)}`;
    };
    const places = new Set<string>();
    for (let times = 0; times < 5; times += 1) {
      places.add(await place());
      await page.clock.runFor(20_000);
    }
    expect(places.size).toBe(5);
  });

  test("a screen reader's activation unlocks it (D8)", async ({ page }) => {
    await startTimer(page);
    await locked(page);
    // What it sends: a click to the button, with nothing pressed.
    await unlockButton(page).evaluate((element: HTMLElement) => {
      element.click();
    });
    await expect(button(page, "Pausa")).toBeVisible();
  });

  for (const key of ["Enter", "Space"]) {
    test(`${key} held for 1 s unlocks it, a short press does not, and still down it presses nothing (D8)`, async ({
      page,
    }) => {
      await startTimer(page);
      await expect(unlockButton(page)).toBeFocused();
      await page.keyboard.press(key);
      await page.waitForTimeout(1_200);
      await locked(page);

      await page.keyboard.down(key);
      await expect(button(page, "Pausa")).toBeVisible();
      // As if the focus had gone to it: a key still down repeats, and Space presses when lifted.
      await button(page, "Pausa").focus();
      for (let times = 0; times < 5; times += 1) await page.keyboard.down(key);
      await page.keyboard.up(key);
      await expect(cover(page)).toHaveCount(0);
      await expect(button(page, "Pausa")).toBeVisible();
      // From then on the keyboard works as ever.
      await page.keyboard.press(key);
      await expect(page.getByRole("heading", { level: 1, name: "En pausa" })).toBeVisible();
    });
  }

  test("Tab is not trapped, and the keys that scroll do nothing to the page behind (D8)", async ({
    page,
  }) => {
    await trainPush(page);
    await button(page, "Serie hecha").click();
    await locked(page);
    const scrolled = await page.evaluate(() => window.scrollY);
    for (const key of ["PageDown", "End", "ArrowDown", "Home", "PageUp"]) {
      await page.keyboard.press(key);
    }
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
    await expect(unlockButton(page)).toBeFocused();
    // Out of the page, as it is the only control, never to one behind.
    await page.keyboard.press("Tab");
    await expect(unlockButton(page)).not.toBeFocused();
    expect(
      await page.evaluate(() => document.activeElement?.closest("[inert]") ?? null),
    ).toBeNull();
    await page.keyboard.press("Shift+Tab");
    await expect(unlockButton(page)).toBeFocused();
  });

  test("a mouse held for 1 s unlocks it, and a click does not", async ({ page }) => {
    await startTimer(page);
    await locked(page);
    const at = await middleOf(unlockButton(page));
    await page.mouse.click(at.x, at.y);
    await page.mouse.dblclick(at.x, at.y);
    await locked(page);
    await page.mouse.down();
    await expect(button(page, "Pausa")).toBeVisible();
    await page.mouse.up();
    await expect(cover(page)).toHaveCount(0);
    await expect(button(page, "Pausa")).toBeVisible();
  });
});
