import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { createWakeLockScreenAwake } from "../timer/infrastructure/browserTimerAdapters";
import { createLocalStorageTrainingInProgress } from "../training/infrastructure/localStorageTrainingInProgress";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { App } from "./App";

/** The screen stays on for the whole of a training (gym-mode T2, S9), over the real adapter. */
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Bench press", repsMin: 8, restSeconds: 30 }] }],
};

let now = 0;
/** How many locks the page holds. */
let held = 0;
const settled = () => act(() => vi.advanceTimersByTimeAsync(0));

async function open() {
  const timer = {
    clock: { now: () => now },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: createWakeLockScreenAwake(),
  };
  const page = render(
    <I18nProvider store={{ get: () => "en", set: vi.fn() }} browserLanguages={["en"]}>
      <App
        timer={timer}
        workouts={createFakeWorkoutLibrary("test")}
        history={createFakeHistoryLog("test")}
        routines={createFakeRoutineLibrary("test")}
        trainingInProgress={createLocalStorageTrainingInProgress("test")}
        deleteAccount={() => Promise.resolve()}
        deletionConfirmedByRedirect={() => Promise.resolve(false)}
      />
    </I18nProvider>,
  );
  await settled();
  return page;
}
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settled();
};
const confirm = async (name: string) => {
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name }));
  await settled();
};
const advance = async (ms: number) => {
  act(() => {
    now += ms;
    vi.advanceTimersByTime(1_000);
  });
  await settled();
};
async function train() {
  await click("Profile");
  await click("Routines");
  await click(/^\u2068Push\u2069 /);
  await click("Train \u2068Push\u2069");
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  localStorage.setItem("sportime.fakeRoutines.test", JSON.stringify([PUSH]));
  now = 1_000_000;
  held = 0;
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: {
      request: () => {
        held += 1;
        let released = false;
        const sentinel = {
          get released() {
            return released;
          },
          release: () => {
            if (!released) held -= 1;
            released = true;
            return Promise.resolve();
          },
        };
        return Promise.resolve(sentinel);
      },
    },
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "wakeLock");
});

it("stays on from the first set to the last, also between sets, until the training is finished", async () => {
  await open();
  expect(held).toBe(0);
  await train();
  // No rest is running yet.
  expect(held).toBe(1);
  await click("Set done");
  expect(held).toBe(1);
  await advance(31_000);
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  expect(held).toBe(1);
  await click("Set done");
  await click("Skip rest");
  expect(held).toBe(1);
  await click("Set done");
  // One rest replaces another.
  await click("Set done");
  expect(held).toBe(1);
  await click("Finish");
  await confirm("Finish");
  expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
  expect(held).toBe(0);
});

it("goes off when the training is left, though a rest was running", async () => {
  await open();
  await train();
  await click("Set done");
  await click("Exit");
  await confirm("Discard");
  expect(held).toBe(0);
});

it("stays on in one resumed, whose rest ended meanwhile, and goes off with the page", async () => {
  await open();
  await train();
  await click("Set done");
  cleanup();
  expect(held).toBe(0);
  now += 60_000;
  const page = await open();
  expect(held).toBe(0);
  await click("Resume");
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  expect(held).toBe(1);
  page.unmount();
  expect(held).toBe(0);
});

it("a timer holds it as before: while it runs, not while it is paused", async () => {
  await open();
  await click(/^Start/);
  expect(held).toBe(1);
  await click("Pause");
  expect(held).toBe(0);
  await click("Resume");
  expect(held).toBe(1);
  await advance(600_000);
  expect(screen.getByRole("heading", { level: 1, name: "Done!" })).toBeInTheDocument();
  expect(held).toBe(0);
});

it("goes off when the session ends under a running timer or a rest", async () => {
  const timing = await open();
  await click(/^Stopwatch/);
  await click(/^Start/);
  expect(held).toBe(1);
  timing.unmount();
  await settled();
  expect(held).toBe(0);

  const training = await open();
  await train();
  await click("Set done");
  expect(held).toBe(1);
  training.unmount();
  await settled();
  expect(held).toBe(0);
});
