import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OtherTabsStatus } from "../account/application/ports";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import type { Language } from "../i18n/domain/language";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { localStorageGymModeStore } from "../timer/infrastructure/localStorageGymModeStore";
import { createLocalStorageTimerInProgress } from "../timer/infrastructure/localStorageTimerInProgress";
import { createLocalStorageTrainingInProgress } from "../training/infrastructure/localStorageTrainingInProgress";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { App } from "./App";

/** The gym mode of timers and rests (gym-mode T3: S2, S3, S7, S8, D8), through the whole app. */
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [
    {
      exercises: [
        { name: "Bench press", repsMin: 8, restSeconds: 30 },
        { name: "Dips", repsMin: 8, restSeconds: 30 },
      ],
    },
  ],
  // Bench press, Dips, then the rest.
  groups: [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 30 }],
};
const KEY = "sportime.gymMode";

let now = 0;
const settled = () => act(() => vi.advanceTimersByTimeAsync(0));

async function open({ language = "en" as Language, gymMode = null as boolean | null } = {}) {
  if (gymMode !== null) localStorage.setItem(KEY, JSON.stringify(gymMode));
  const timer = {
    clock: { now: () => now },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    gymModeStore: localStorageGymModeStore,
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const tree = (otherTabs: OtherTabsStatus) => (
    <I18nProvider store={{ get: () => language, set: vi.fn() }} browserLanguages={[language]}>
      <App
        timer={timer}
        workouts={createFakeWorkoutLibrary("test")}
        history={createFakeHistoryLog("test")}
        routines={createFakeRoutineLibrary("test")}
        timerInProgress={createLocalStorageTimerInProgress("test")}
        trainingInProgress={createLocalStorageTrainingInProgress("test")}
        otherTabs={otherTabs}
        deleteAccount={() => Promise.resolve()}
        deletionConfirmedByRedirect={() => Promise.resolve(false)}
      />
    </I18nProvider>
  );
  const page = render(tree("idle"));
  await settled();
  return {
    timer,
    setOtherTabs: (status: OtherTabsStatus) => {
      page.rerender(tree(status));
    },
  };
}

const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const start = (mode: RegExp = /^Tabata/) => {
  click(mode);
  click(/^Start/);
};
/** The workout's clock and the page's go on together. */
const advance = (ms: number) => {
  act(() => {
    now += ms;
    vi.advanceTimersByTime(ms);
  });
};
const train = () => {
  click("Profile");
  click("Routines");
  click(/^\u2068Push\u2069 /);
  click("Train \u2068Push\u2069");
};

/** What covers the screen: locked, or for the moment after. */
const cover = () => document.querySelector<HTMLElement>("[class*=cover]");
const unlockButton = () => button("Hold 1 s to unlock") ?? button("Keep holding…");
const locked = () => unlockButton() !== null;
const press = (more: PointerEventInit = {}) =>
  fireEvent.pointerDown(cover()!, {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: 100,
    clientY: 100,
    ...more,
  });
const lift = (pointerId = 1) => fireEvent.pointerUp(cover() ?? document.body, { pointerId });
/** A tap as a browser sends it, wherever the finger is. */
const tap = () => {
  press();
  lift();
  fireEvent.mouseDown(cover()!);
  fireEvent.mouseUp(cover()!);
  fireEvent.click(cover()!);
};
const unlock = () => {
  press();
  advance(1_000);
  lift();
  advance(200);
};
const heading = (name: string) => screen.queryByRole("heading", { name });
const setsDone = () =>
  within(screen.getByRole("list", { name: "Sets done" })).getAllByRole("listitem");

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  localStorage.setItem("sportime.fakeRoutines.test", JSON.stringify([PUSH]));
  now = 1_000_000;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("entering gym mode, remembered on this device (gym-mode S7)", () => {
  it("a button on the running timer turns it on: near black, locked, with what the timer shows", async () => {
    await open();
    start();
    expect(locked()).toBe(false);
    click("Gym mode");
    expect(locked()).toBe(true);
    for (const name of ["Pause", "Skip", "Gym mode", "Lock"]) expect(button(name)).toBeNull();
    expect(cover()).toHaveAttribute("data-phase", "prepare");
    expect(heading("Get ready")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("00:10");
    expect(screen.getByText("Next: Work 00:20")).toBeInTheDocument();
    advance(10_000);
    expect(cover()).toHaveAttribute("data-phase", "work");
    expect(heading("Work")).toBeInTheDocument();
    expect(screen.getByText("Round 1/8")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("00:20");
    expect(screen.getByText("Next: Rest 00:10")).toBeInTheDocument();
    expect(localStorage.getItem(KEY)).toBe("true");
  });

  it("the next timers, and the rests of a training, open that way, also after a reload", async () => {
    await open();
    start();
    click("Gym mode");
    cleanup();
    localStorage.removeItem(Object.keys(localStorage).find((key) => key.includes("timer#"))!);
    await open();
    start();
    expect(locked()).toBe(true);
    unlock();
    click("Pause");
    click("Exit");
    train();
    // Nothing to follow until a rest runs.
    expect(cover()).toBeNull();
    click("Set done");
    click("Set done");
    expect(locked()).toBe(true);
    const face = within(cover()!);
    expect(face.getByRole("heading", { name: "Resting" })).toBeInTheDocument();
    expect(face.getByRole("timer")).toHaveTextContent("00:30");
  });

  it("a button by the rest turns it on too, and what comes next is the exercise shown", async () => {
    await open();
    train();
    click("Set done");
    expect(locked()).toBe(false);
    click("Set done");
    click("Gym mode");
    expect(locked()).toBe(true);
    expect(localStorage.getItem(KEY)).toBe("true");
    const text = cover()!.textContent.replace(/[\u2068\u2069]/g, "");
    expect(text).toContain("Bench press");
  });

  it("is off until it is turned on, and with an unreadable choice", async () => {
    localStorage.setItem(KEY, "{broken");
    await open();
    start();
    expect(cover()).toBeNull();
    expect(button("Pause")).toBeInTheDocument();
  });

  it("only is not remembered when the storage fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await open();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    start();
    click("Gym mode");
    expect(locked()).toBe(true);
    unlock();
    click("Pause");
    click("Exit");
    start();
    expect(locked()).toBe(true);
  });
});

describe("locked, only a hold of 1 s unlocks (gym-mode S8, D8)", () => {
  it("a tap, a click and a key do nothing", async () => {
    await open({ gymMode: true });
    start();
    tap();
    for (const key of ["Escape", "p", "Enter", " "]) {
      fireEvent.keyDown(unlockButton()!, { key });
      fireEvent.keyUp(unlockButton()!, { key });
    }
    advance(5_000);
    expect(locked()).toBe(true);
    expect(screen.getByRole("timer")).toHaveTextContent("00:05");
  });

  it("nothing scrolls, selects or opens a menu", async () => {
    await open({ gymMode: true });
    start();
    const prevented = (event: Event, target: Element = cover()!) => !fireEvent(target, event);
    expect(prevented(createEvent.contextMenu(cover()!))).toBe(true);
    // Neither does the mouse take the focus from the button.
    expect(prevented(createEvent.mouseDown(cover()!))).toBe(true);
    expect(prevented(createEvent.wheel(cover()!, { deltaY: 100 }))).toBe(true);
    for (const key of [" ", "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"])
      expect(prevented(createEvent.keyDown(document.body, { key }), document.body)).toBe(true);
    // The keyboard is not trapped: these are still the browser's.
    for (const init of [{ key: "Tab" }, { key: "ArrowLeft", altKey: true }, { key: "F5" }])
      expect(prevented(createEvent.keyDown(document.body, init), document.body)).toBe(false);
  });

  it("holding anywhere for 1 s unlocks, with its progress shown, and not before", async () => {
    await open({ gymMode: true });
    start();
    press();
    expect(cover()).toHaveAttribute("data-holding", "true");
    expect(unlockButton()).toHaveTextContent("Keep holding…");
    advance(999);
    expect(locked()).toBe(true);
    advance(1);
    expect(locked()).toBe(false);
    expect(button("Pause")).toBeInTheDocument();
  });

  it("a shorter hold is cancelled, and does not add up with the next one", async () => {
    await open({ gymMode: true });
    start();
    for (let times = 0; times < 3; times += 1) {
      press();
      advance(900);
      lift();
      expect(cover()).toHaveAttribute("data-holding", "false");
      advance(300);
    }
    expect(locked()).toBe(true);
  });

  it.each([
    [
      "moves away",
      () => fireEvent.pointerMove(cover()!, { pointerId: 1, clientX: 190, clientY: 100 }),
    ],
    ["is taken by the device", () => fireEvent.pointerCancel(cover()!, { pointerId: 1 })],
    ["leaves with the page", () => fireEvent.blur(window)],
  ])("a finger that %s does not unlock", async (_, leave) => {
    await open({ gymMode: true });
    start();
    press();
    advance(500);
    leave();
    advance(3_000);
    expect(locked()).toBe(true);
  });

  it("leaving the page cancels it: what was lifted meanwhile is not told", async () => {
    await open({ gymMode: true });
    start();
    press();
    advance(500);
    fireEvent(document, new Event("visibilitychange"));
    expect(cover()).toHaveAttribute("data-holding", "false");
    advance(1_000);
    expect(locked()).toBe(true);
  });

  it("a finger that trembles still unlocks", async () => {
    await open({ gymMode: true });
    start();
    press();
    advance(500);
    fireEvent.pointerMove(cover()!, { pointerId: 1, clientX: 112, clientY: 92 });
    advance(500);
    expect(locked()).toBe(false);
  });

  it("a second finger neither unlocks sooner nor breaks the hold", async () => {
    await open({ gymMode: true });
    start();
    press();
    advance(600);
    press({ pointerId: 2, isPrimary: false });
    advance(100);
    lift(2);
    advance(299);
    expect(locked()).toBe(true);
    advance(1);
    expect(locked()).toBe(false);
  });

  it("the first finger lifted, the second one does not finish its hold", async () => {
    await open({ gymMode: true });
    start();
    press();
    advance(600);
    press({ pointerId: 2, isPrimary: false });
    lift(1);
    advance(900);
    expect(locked()).toBe(true);
  });

  it("only the main button of a mouse holds", async () => {
    await open({ gymMode: true });
    start();
    press({ pointerType: "mouse", button: 2 });
    advance(2_000);
    expect(locked()).toBe(true);
  });

  it("the end of the hold presses nothing: it stays covered until the finger lifts", async () => {
    await open({ gymMode: true });
    start();
    press();
    advance(3_000);
    expect(locked()).toBe(false);
    expect(cover()).toBeInTheDocument();
    lift();
    // The click that a finger lifted sends comes after.
    expect(cover()).toBeInTheDocument();
    advance(200);
    expect(cover()).toBeNull();
  });
});

describe("with the keyboard and a screen reader (gym-mode D8)", () => {
  it("the focus goes to a button that Enter or Space held for 1 s unlocks", async () => {
    await open({ gymMode: true });
    for (const key of ["Enter", " "]) {
      start();
      expect(unlockButton()).toHaveFocus();
      fireEvent.keyDown(unlockButton()!, { key });
      advance(999);
      expect(locked()).toBe(true);
      advance(1);
      expect(locked()).toBe(false);
      fireEvent.keyUp(document.activeElement!, { key });
      advance(200);
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
      click("Pause");
      click("Exit");
    }
  });

  it("a shorter press is cancelled, and a key held from before does not count", async () => {
    await open({ gymMode: true });
    start();
    fireEvent.keyDown(unlockButton()!, { key: "Enter" });
    advance(800);
    fireEvent.keyUp(unlockButton()!, { key: "Enter" });
    advance(2_000);
    expect(locked()).toBe(true);
    // Its repeats, as when Enter started the timer and is still down.
    for (let times = 0; times < 5; times += 1) {
      fireEvent.keyDown(unlockButton()!, { key: "Enter", repeat: true });
      advance(400);
    }
    expect(locked()).toBe(true);
  });

  it("the key still down presses nothing once unlocked", async () => {
    await open({ gymMode: true });
    start();
    fireEvent.keyDown(unlockButton()!, { key: "Enter" });
    // However long it is held after.
    advance(1_000);
    advance(3_000);
    const pause = screen.getByRole("button", { name: "Pause" });
    pause.focus();
    const held = createEvent.keyDown(pause, { key: "Enter", repeat: true });
    fireEvent(pause, held);
    expect(held.defaultPrevented).toBe(true);
    const up = createEvent.keyUp(pause, { key: "Enter" });
    fireEvent(pause, up);
    expect(up.defaultPrevented).toBe(true);
    advance(200);
    const next = createEvent.keyDown(pause, { key: "Enter" });
    fireEvent(pause, next);
    expect(next.defaultPrevented).toBe(false);
  });

  it("a screen reader activates it with a plain click, which a touch never sends to it", async () => {
    await open({ gymMode: true });
    start();
    expect(unlockButton()).toHaveAccessibleDescription(
      "With a screen reader, just activate this button.",
    );
    fireEvent.click(cover()!);
    expect(locked()).toBe(true);
    fireEvent.click(unlockButton()!);
    expect(locked()).toBe(false);
  });

  it("announces no more than without it: nothing locked is a live region, and the rest's are not silenced", async () => {
    await open({ gymMode: true });
    start();
    expect(cover()!.querySelector("[aria-live], [role=status], [role=alert]")).toBeNull();
    unlock();
    click("Pause");
    click("Exit");
    train();
    click("Set done");
    click("Set done");
    expect(locked()).toBe(true);
    const status = screen.getByText("Resting", { selector: "[role=status]" });
    expect(status.closest("[inert]")).toBeNull();
    for (const live of document.querySelectorAll("main > [aria-live], [role=status]"))
      expect(live.closest("[inert]")).toBeNull();
    // Everything else of the training cannot be reached.
    for (const name of ["Set done", "Skip rest", "Exit", "Help: Training a routine"])
      expect(screen.getByRole("button", { name }).closest("[inert]")).not.toBeNull();
    unlock();
    expect(document.querySelector("[inert]")).toBeNull();
  });
});

describe("unlocked, and locked again (gym-mode S8)", () => {
  it("the usual controls work, and Lock locks it again", async () => {
    await open({ gymMode: true });
    start();
    unlock();
    click("Skip");
    expect(heading("Work")).toBeInTheDocument();
    expect(locked()).toBe(false);
    click("Lock");
    expect(locked()).toBe(true);
  });

  it("a paused timer is unlocked, and Resume locks it again", async () => {
    await open({ gymMode: true });
    start();
    unlock();
    click("Pause");
    expect(locked()).toBe(false);
    advance(60_000);
    expect(locked()).toBe(false);
    expect(button("Exit")).toBeInTheDocument();
    // It would lock nothing.
    expect(button("Lock")).toBeNull();
    click("Resume");
    expect(locked()).toBe(true);
  });

  it("is turned off once unlocked, for the next ones too, and a double tap does not turn it on again", async () => {
    await open({ gymMode: true });
    start();
    unlock();
    click("Turn off gym mode");
    expect(locked()).toBe(false);
    expect(localStorage.getItem(KEY)).toBe("false");
    expect(document.querySelector("[class*=shield]")).toBeInTheDocument();
    expect(button("Lock")).toBeNull();
    click("Pause");
    click("Resume");
    expect(locked()).toBe(false);
    click("Pause");
    click("Exit");
    start();
    expect(cover()).toBeNull();
  });

  it("turned off and on again during the same timer, it locks", async () => {
    await open({ gymMode: true });
    start();
    unlock();
    click("Turn off gym mode");
    advance(1_000);
    expect(locked()).toBe(false);
    click("Gym mode");
    expect(locked()).toBe(true);
  });

  it("turned off and on again during the same rest, it locks", async () => {
    await open({ gymMode: true });
    train();
    click("Set done");
    click("Set done");
    unlock();
    click("Turn off gym mode");
    advance(1_000);
    expect(locked()).toBe(false);
    click("Gym mode");
    expect(locked()).toBe(true);
  });

  it("also while paused", async () => {
    await open({ gymMode: true });
    start();
    unlock();
    click("Pause");
    click("Turn off gym mode");
    click("Resume");
    expect(locked()).toBe(false);
  });

  it("each rest locks again, though the last one was unlocked", async () => {
    await open({ gymMode: true });
    train();
    for (let round = 1; round <= 2; round += 1) {
      click("Set done");
      click("Set done");
      expect(locked()).toBe(true);
      unlock();
      expect(locked()).toBe(false);
      expect(button("Lock")).toBeInTheDocument();
      click("Skip rest");
      expect(cover()).toBeNull();
      expect(button("Lock")).toBeNull();
    }
  });
});

describe("at the end it is unlocked, with nothing pressed by a stray touch (gym-mode S8)", () => {
  it("a timer shows its summary, covered for a moment; Go again locks", async () => {
    await open({ gymMode: true });
    start();
    advance(240_000);
    expect(heading("Done!")).toHaveFocus();
    expect(locked()).toBe(false);
    expect(cover()).toBeInTheDocument();
    advance(999);
    expect(cover()).toBeInTheDocument();
    advance(1);
    expect(cover()).toBeNull();
    click("Go again");
    expect(locked()).toBe(true);
    // Also when it ended unlocked, with nothing to cover then.
    unlock();
    advance(240_000);
    expect(heading("Done!")).toBeInTheDocument();
    expect(cover()).toBeNull();
    click("Go again");
    expect(locked()).toBe(true);
  });

  it("a rest that ends shows the next set, covered for a moment and for as long as a finger was there", async () => {
    await open({ gymMode: true });
    train();
    click("Set done");
    const setDone = screen.getByRole("button", { name: "Set done" });
    setDone.focus();
    click("Set done");
    advance(29_500);
    press();
    advance(600);
    // It ended before the hold did.
    expect(locked()).toBe(false);
    expect(screen.getByText("Rest over", { selector: "[role=status]" })).toBeInTheDocument();
    // As without gym mode, the focus is where it was.
    expect(setDone).toHaveFocus();
    const stray = createEvent.keyDown(setDone, { key: "Enter" });
    fireEvent(setDone, stray);
    expect(stray.defaultPrevented).toBe(true);
    fireEvent.keyUp(setDone, { key: "Enter" });
    advance(5_000);
    expect(cover()).toBeInTheDocument();
    lift();
    advance(200);
    expect(cover()).toBeNull();
    expect(document.querySelector("[inert]")).toBeNull();
    click("Set done");
    expect(setsDone()).toHaveLength(1);
  });

  it("a finger whose end was never told does not leave it covered for ever", async () => {
    await open({ gymMode: true });
    start();
    press();
    advance(240_000);
    expect(cover()).toBeInTheDocument();
    press({ pointerId: 7 });
    lift(7);
    advance(1_000);
    expect(cover()).toBeNull();
  });
});

describe("everything else goes on the same", () => {
  it("the same cues, history and screen awake as without it", async () => {
    const run = async (gymMode: boolean) => {
      localStorage.clear();
      const { timer } = await open({ gymMode });
      start();
      for (let second = 0; second < 242; second += 1) advance(1_000);
      await settled();
      const { cues, screenAwake } = timer;
      const calls = [
        cues.unlock,
        cues.play,
        cues.vibrate,
        screenAwake.acquire,
        screenAwake.release,
      ];
      const sessions = await createFakeHistoryLog("test").listAll();
      cleanup();
      now = 1_000_000;
      return {
        calls: calls.map((fn) => fn.mock.calls),
        sessions: sessions.map(({ activeMs }) => activeMs),
      };
    };
    const usual = await run(false);
    expect(usual.sessions).toEqual([230_000]);
    expect(await run(true)).toEqual(usual);
  });

  it("a timer that the phone closed is resumed locked, and one paused is not", async () => {
    await open({ gymMode: true });
    start();
    cleanup();
    now += 5_000;
    await open();
    click("Resume");
    expect(locked()).toBe(true);
    expect(screen.getByRole("timer")).toHaveTextContent("00:05");
    unlock();
    click("Pause");
    cleanup();
    await open();
    click("Resume");
    expect(locked()).toBe(false);
    expect(heading("Paused")).toBeInTheDocument();
  });

  it("a training resumed with its rest going on opens it locked", async () => {
    await open({ gymMode: true });
    train();
    click("Set done");
    click("Set done");
    cleanup();
    now += 5_000;
    await open();
    click("Resume");
    expect(locked()).toBe(true);
    expect(within(cover()!).getByRole("timer")).toHaveTextContent("00:25");
  });

  it("a sign-out in another tab goes over it, and nothing is unlocked meanwhile", async () => {
    const { setOtherTabs } = await open({ gymMode: true });
    start();
    press();
    setOtherTabs("signingOut");
    expect(screen.getByText("Signing out in another tab…")).toBeInTheDocument();
    expect(cover()!.closest("[inert]")).not.toBeNull();
    setOtherTabs("idle");
    expect(cover()!.closest("[inert]")).toBeNull();
    expect(locked()).toBe(true);
  });

  it("offers no help while a timer runs", async () => {
    await open({ gymMode: true });
    start();
    expect(button(/^Help/)).toBeNull();
    unlock();
    expect(button(/^Help/)).toBeNull();
  });

  it("says it in Spanish", async () => {
    await open({ language: "es" });
    click(/^Iniciar/);
    click("Modo gimnasio");
    expect(button("Mantén presionado 1 s para desbloquear")).toBeInTheDocument();
    press();
    expect(button("Sigue presionando…")).toBeInTheDocument();
    advance(1_000);
    expect(button("Bloquear")).toBeInTheDocument();
    expect(button("Desactivar modo gimnasio")).toBeInTheDocument();
  });
});
