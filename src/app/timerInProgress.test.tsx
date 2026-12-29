import type { OtherTabsStatus } from "../account/application/ports";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Locks } from "../account/infrastructure/accountLock";
import { createFakeLockManager } from "../account/infrastructure/fakeLockManager";
import type { AddUnder, HistoryLog } from "../history/application/ports";
import type { HistoryDraft, TimerSessionDraft } from "../history/domain/historyEntry";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import type { Language } from "../i18n/domain/language";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import type { TimerInProgressStore } from "../timer/application/ports";
import type { KeptTimer } from "../timer/domain/keptTimer";
import { createLocalStorageTimerInProgress } from "../timer/infrastructure/localStorageTimerInProgress";
import { createLocalStorageTrainingInProgress } from "../training/infrastructure/localStorageTrainingInProgress";
import { defaultConfig } from "../workouts/domain/workout";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { App } from "./App";

/**
 * A timer and a rest that the closed app does not lose (gym-mode T1): the app started again over
 * the same storage, as after the phone closed it.
 */
/** Every timer this account keeps on the device, as written: one key each (D11). */
const keptKeys = () =>
  Object.keys(localStorage).filter((key) => /^sportime\.timer(#[^.]*)?\.test$/.test(key));
const REST_KEY = "sportime.rest.test";
/** 18:38 on Wednesday 10 June 2026, on this device. */
const START = new Date(2026, 5, 10, 18, 38).getTime();
/** The default Tabata: 10 s to get ready, 8 of 20 s and 7 of 10 s. */
const TABATA_MS = 240_000;
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [
    {
      exercises: [
        { name: "Bench press", repsMin: 8, restSeconds: 90 },
        { name: "Dips", repsMin: 8 },
      ],
    },
  ],
};

let now = START;

interface Options {
  language?: Language;
  history?: HistoryLog;
  store?: TimerInProgressStore | undefined;
  strict?: boolean;
  accountCreatedAt?: number | null;
  otherTabs?: OtherTabsStatus;
}

/** Opens the app in a page of its own; `reopen` closes the one shown first. */
async function open({
  language = "en",
  history = createFakeHistoryLog("test"),
  store = createLocalStorageTimerInProgress("test"),
  strict = false,
  accountCreatedAt = null,
  otherTabs = "idle",
}: Options = {}) {
  const timer = {
    clock: { now: () => now },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const log = {
    ...history,
    add: vi.fn((draft: HistoryDraft, under?: AddUnder) => history.add(draft, under)),
  };
  const app = (status: OtherTabsStatus) => (
    <I18nProvider store={{ get: () => language, set: vi.fn() }} browserLanguages={[language]}>
      <App
        timer={timer}
        workouts={createFakeWorkoutLibrary("test")}
        history={log}
        routines={createFakeRoutineLibrary("test")}
        timerInProgress={store}
        trainingInProgress={createLocalStorageTrainingInProgress("test")}
        accountCreatedAt={accountCreatedAt}
        otherTabs={status}
        deleteAccount={() => Promise.resolve()}
        deletionConfirmedByRedirect={() => Promise.resolve(false)}
      />
    </I18nProvider>
  );
  const page = render(strict ? <StrictMode>{app(otherTabs)}</StrictMode> : app(otherTabs));
  await settled();
  return {
    timer,
    log,
    view: within(page.container),
    unmount: page.unmount,
    setOtherTabs: (status: OtherTabsStatus) => {
      page.rerender(app(status));
    },
  };
}
/** The phone closed the app, `ms` went by, and it is opened again. */
async function reopenAfter(ms: number, options?: Options) {
  cleanup();
  now += ms;
  return open(options);
}
const settled = () => act(() => vi.advanceTimersByTimeAsync(0));
/** Time goes on with the app open. */
const advance = (ms: number) => {
  act(() => {
    now += ms;
    vi.advanceTimersByTime(1_000);
  });
};

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const clock = () => screen.getByRole("timer").textContent;
const start = (mode: RegExp = /^Tabata/) => {
  click(mode);
  click(/^Start/);
};
const offer = () => screen.queryByRole("region", { name: /^(Resume your|Your) / });
/** The offer's own button: the Timer has a Save of its own, for the settings. */
const answer = (name: string) => fireEvent.click(within(offer()!).getByRole("button", { name }));
const stored = async () => createFakeHistoryLog("test").listAll();

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  now = START;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a timer still going on when the app is opened again (gym-mode S4, S10)", () => {
  it("is offered, never opened by itself, and Resume finds it where it should be", async () => {
    await open();
    start();
    advance(5_000);
    const { timer } = await reopenAfter(30_000);
    expect(offer()).toHaveTextContent("Resume your Tabata? It is at 00:25.");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(timer.cues.unlock).not.toHaveBeenCalled();

    now += 1_000;
    click("Resume");
    expect(offer()).not.toBeInTheDocument();
    // 36 s: 10 to get ready, 20 of work and 6 of the first rest.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Rest");
    expect(clock()).toBe("00:04");
    expect(timer.cues.unlock).toHaveBeenCalledOnce();
    expect(timer.screenAwake.acquire).toHaveBeenCalledOnce();
  });

  it("plays no cue from before Resume, and the later ones as always", async () => {
    await open();
    start();
    const { timer } = await reopenAfter(35_000);
    click("Resume");
    advance(100);
    expect(timer.cues.play).not.toHaveBeenCalled();
    expect(timer.cues.vibrate).not.toHaveBeenCalled();
    advance(4_900);
    expect(timer.cues.play.mock.calls).toEqual([["work"]]);
  });

  it("shows the time going on while it is offered", async () => {
    await open();
    start();
    await reopenAfter(30_000);
    expect(offer()).toHaveTextContent("It is at 00:20.");
    advance(2_000);
    expect(offer()).toHaveTextContent("It is at 00:22.");
  });

  it("stays paused where it was, however long the app was closed", async () => {
    await open();
    start();
    advance(17_000);
    click("Pause");
    const { timer } = await reopenAfter(3_600_000);
    expect(offer()).toHaveTextContent("Resume your Tabata? It is paused at 00:07.");
    click("Resume");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Paused");
    expect(clock()).toBe("00:13");
    expect(timer.cues.unlock).toHaveBeenCalledOnce();
    expect(timer.screenAwake.acquire).not.toHaveBeenCalled();
    advance(60_000);
    expect(clock()).toBe("00:13");
    click("Resume");
    advance(3_000);
    expect(clock()).toBe("00:10");
  });

  it("keeps what was resumed after a pause", async () => {
    await open();
    start();
    advance(17_000);
    click("Pause");
    advance(60_000);
    click("Resume");
    await reopenAfter(3_000);
    click("Resume");
    expect(clock()).toBe("00:10");
  });

  it("offers a stopwatch with the time it reached and its laps, and records it as always", async () => {
    await open();
    start(/^Stopwatch/);
    advance(10_000);
    click("Lap");
    advance(10_000);
    click("Lap");
    const { log } = await reopenAfter(7_200_000);
    expect(offer()).toHaveTextContent("Resume your stopwatch? It is at 2:00:20.");
    click("Resume");
    expect(clock()).toBe("2:00:20");
    expect(screen.getByText("Laps: 2")).toBeInTheDocument();
    advance(5_000);
    click("Finish");
    await settled();
    const session = { finishedAt: now, activeMs: 7_225_000, marks: 2 };
    expect(log.add).toHaveBeenCalledOnce();
    expect(await stored()).toEqual([expect.objectContaining(session)]);
    expect(keptKeys()).toEqual([]);
  });

  it("keeps the phases skipped, which never count as trained", async () => {
    await open();
    start();
    advance(12_000);
    click("Skip");
    advance(1_000);
    await reopenAfter(1_000);
    expect(offer()).toHaveTextContent("It is at 00:04.");
    click("Resume");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Rest");
    expect(clock()).toBe("00:08");
    advance(TABATA_MS);
    await settled();
    // 230 s of workout, less the 18 skipped.
    expect(await stored()).toEqual([expect.objectContaining({ activeMs: 212_000 })]);
  });

  it("is kept when it starts and when it changes, never on each tick", async () => {
    const store = createLocalStorageTimerInProgress("test");
    const save = vi.spyOn(store, "save");
    await open({ store });
    start();
    expect(save).toHaveBeenCalledTimes(1);
    advance(5_000);
    advance(5_000);
    expect(save).toHaveBeenCalledTimes(1);
    click("Pause");
    expect(save).toHaveBeenCalledTimes(2);
    click("Resume");
    expect(save).toHaveBeenCalledTimes(3);
    click("Skip");
    expect(save).toHaveBeenCalledTimes(4);
  });

  it("goes on from the last time known when the clock was set backwards", async () => {
    await open();
    start(/^Stopwatch/);
    advance(20_000);
    click("Lap");
    click("Pause");
    click("Resume");
    await reopenAfter(-3_600_000);
    expect(offer()).toHaveTextContent("It is at 00:20.");
    click("Resume");
    expect(clock()).toBe("00:20");
    advance(5_000);
    expect(clock()).toBe("00:25");
  });

  it("resumes again after closing the app twice", async () => {
    await open();
    start();
    await reopenAfter(20_000);
    click("Resume");
    click("Pause");
    await reopenAfter(100_000);
    click("Resume");
    expect(clock()).toBe("00:10");
  });

  it("Go again after resuming is a new timer, kept and recorded apart", async () => {
    await open();
    start();
    const { log } = await reopenAfter(TABATA_MS - 1_000);
    click("Resume");
    advance(1_000);
    await settled();
    expect(log.add).toHaveBeenCalledTimes(1);
    expect(keptKeys()).toEqual([]);
    click("Go again");
    advance(15_000);
    await reopenAfter(1_000);
    expect(offer()).toHaveTextContent("Resume your Tabata? It is at 00:06.");
    click("Resume");
    expect(clock()).toBe("00:14");
    advance(TABATA_MS);
    await settled();
    expect(await stored()).toHaveLength(2);
  });

  it("Discard asks first, then forgets it; the focus goes to the screen's heading", async () => {
    await open();
    start();
    await reopenAfter(10_000);
    click("Discard");
    const dialog = screen.getByRole("alertdialog", { name: "Discard this timer?" });
    expect(dialog).toHaveAccessibleDescription("It won't be saved in your history.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(offer()).toBeInTheDocument();
    expect(keptKeys()).toHaveLength(1);

    click("Discard");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    expect(offer()).not.toBeInTheDocument();
    expect(keptKeys()).toEqual([]);
    expect(document.activeElement).toBe(document.querySelector("main h1"));
    await reopenAfter(0);
    expect(offer()).not.toBeInTheDocument();
    expect(await stored()).toEqual([]);
  });

  it("is forgotten on exit and once finished", async () => {
    await open();
    start();
    expect(keptKeys()).toHaveLength(1);
    click("Pause");
    click("Exit");
    expect(keptKeys()).toEqual([]);
    start();
    advance(TABATA_MS);
    await settled();
    expect(keptKeys()).toEqual([]);
    click("New workout");
    expect(offer()).not.toBeInTheDocument();
    expect(await stored()).toHaveLength(1);
  });

  it("is offered again after a new timer started before answering, and both are kept", async () => {
    await open();
    start(/^Stopwatch/);
    await reopenAfter(10_000);
    start();
    expect(keptKeys()).toHaveLength(2);
    advance(5_000);
    click("Pause");
    click("Exit");
    expect(offer()).toHaveTextContent("Resume your stopwatch? It is at 00:15.");
    // The other one closed with the app: the oldest goes first.
    start();
    await reopenAfter(3_000);
    expect(screen.getAllByRole("region", { name: /^(Resume your|Your) / })).toHaveLength(1);
    expect(offer()).toHaveTextContent("Resume your stopwatch? It is at 00:18.");
    answer("Resume");
    click("Finish");
    await settled();
    click("New workout");
    expect(offer()).toHaveTextContent("Resume your Tabata?");
    expect(await stored()).toHaveLength(1);
  });

  it("one resumed and closed again is still the oldest", async () => {
    await open();
    start(/^Stopwatch/);
    await reopenAfter(5_000);
    start();
    await reopenAfter(5_000);
    answer("Resume");
    await reopenAfter(5_000);
    expect(offer()).toHaveTextContent("Resume your stopwatch? It is at 00:15.");
  });

  it("the next one is offered after each answer, the oldest first, and has the focus", async () => {
    await open();
    for (const mode of [/^Stopwatch/, /^AMRAP/, /^EMOM/]) {
      start(mode);
      await reopenAfter(20_000);
    }
    const names = ["stopwatch", "AMRAP", "EMOM"];
    for (const name of names) {
      expect(offer()).toHaveTextContent(`Resume your ${name}?`);
      if (name !== "stopwatch") expect(offer()).toHaveFocus();
      answer("Discard");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
      );
    }
    expect(offer()).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.querySelector("main h1"));
    expect(keptKeys()).toEqual([]);
  });

  it("is offered beside a training, each on its own", async () => {
    await createFakeRoutineLibrary("test").save(PUSH);
    await open();
    start(/^Stopwatch/);
    cleanup();
    createLocalStorageTrainingInProgress("test").save({
      routineId: "push",
      routine: "Push",
      startedAt: START,
      exercises: [{ exercise: { name: "Bench press" }, position: 1 }],
      current: 0,
      sets: [[]],
    });
    await open();
    const training = screen.getByRole("region", { name: /^Resume your training/ });
    fireEvent.click(within(training).getByRole("button", { name: "Resume" }));
    click("Exit");
    expect(offer()).toHaveTextContent("Resume your stopwatch?");
  });

  it("holds the welcome tour and What's new until it is answered", async () => {
    // An account from after the tour shipped, new enough to be shown it.
    now = new Date(2027, 0, 10, 12).getTime();
    const createdAt = new Date(2026, 11, 28, 9).getTime();
    await open();
    start();
    await reopenAfter(10_000, { accountCreatedAt: createdAt });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    click("Discard");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    await settled();
    expect(screen.getByRole("dialog", { name: "Welcome to SporTime" })).toBeInTheDocument();
    cleanup();

    localStorage.clear();
    const existing = new Date(2026, 2, 3).getTime();
    await open();
    start();
    await reopenAfter(10_000, { accountCreatedAt: existing });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    click("Discard");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    await settled();
    expect(screen.getByRole("dialog", { name: "What's new" })).toBeInTheDocument();
  });
});

describe("a timer that ended while the app was closed (gym-mode S6, D3)", () => {
  const ended = async (options?: Options) => {
    await open();
    start();
    // It ended at 18:42; it is 20:00.
    return reopenAfter(82 * 60_000, options);
  };

  it("is asked about with its real time, and Save keeps one session with it", async () => {
    const { log, timer } = await ended();
    expect(offer()).toHaveTextContent(
      /^Your Tabata finished at 6:42\sPM\. Save it to your history\?/,
    );
    expect(screen.queryByRole("button", { name: "Resume" })).not.toBeInTheDocument();
    expect(log.add).not.toHaveBeenCalled();
    answer("Save");
    await settled();
    expect(await stored()).toEqual([
      {
        id: expect.any(String) as string,
        config: defaultConfig("tabata"),
        finishedAt: START + TABATA_MS,
        activeMs: 230_000,
        marks: 0,
      },
    ]);
    expect(offer()).not.toBeInTheDocument();
    expect(keptKeys()).toEqual([]);
    expect(screen.getByRole("heading", { level: 1, name: "History" })).toHaveFocus();
    // Nothing of what ended long ago is heard.
    expect(timer.cues.play).not.toHaveBeenCalled();
    await reopenAfter(0);
    expect(offer()).not.toBeInTheDocument();
    expect(await stored()).toHaveLength(1);
  });

  it("Don't save keeps nothing, and never asks again", async () => {
    const { log } = await ended();
    click("Don't save");
    await settled();
    expect(offer()).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.querySelector("main h1"));
    expect(log.add).not.toHaveBeenCalled();
    expect(keptKeys()).toEqual([]);
    await reopenAfter(0);
    expect(offer()).not.toBeInTheDocument();
    expect(await stored()).toEqual([]);
  });

  it("is still asked about after starting, and finishing, a new timer without answering", async () => {
    await ended();
    start(/^For Time/);
    advance(70_000);
    // Closed with the new one running, and opened again.
    await reopenAfter(1_000);
    expect(offer()).toHaveTextContent(/^Your Tabata finished at 6:42\sPM\./);
    answer("Save");
    await settled();
    expect(await stored()).toEqual([
      expect.objectContaining({ finishedAt: START + TABATA_MS, activeMs: 230_000 }),
    ]);
    expect(offer()).toHaveTextContent("Resume your For Time?");
    answer("Resume");
    click("Finish");
    await settled();
    click("New workout");
    expect(await stored()).toHaveLength(2);
    expect(offer()).not.toBeInTheDocument();
    expect(keptKeys()).toEqual([]);
  });

  it("two are asked about one by one, and a double tap answers only the first", async () => {
    await open();
    start();
    await reopenAfter(60_000);
    start(/^AMRAP/);
    await reopenAfter(3_600_000);
    expect(offer()).toHaveTextContent(/^Your Tabata finished/);
    expect(document.querySelector("[class*=shield]")).not.toBeInTheDocument();
    answer("Don't save");
    expect(offer()).toHaveTextContent(/^Your AMRAP finished/);
    // What takes the second tap, which would press what is there now.
    expect(document.querySelector("[class*=shield]")).toBeInTheDocument();
    answer("Save");
    await settled();
    expect(await stored()).toEqual([
      expect.objectContaining({ config: expect.objectContaining({ mode: "amrap" }) as unknown }),
    ]);
  });

  it("every one whose recording was cut short is recorded, once each, without asking", async () => {
    const neverHeld = { ...createFakeHistoryLog("test"), add: () => new Promise<void>(() => {}) };
    await open({ history: neverHeld });
    for (const seconds of [30, 40]) {
      start(/^For Time/);
      advance(10_000 + seconds * 1_000);
      click("Finish");
      await settled();
      await reopenAfter(1_000, { history: neverHeld });
    }
    // One more, unanswered, does not hold them.
    start(/^Stopwatch/);
    const { log } = await reopenAfter(1_000, { strict: true });
    expect(log.add).toHaveBeenCalledTimes(2);
    expect((await stored()).map(({ activeMs }) => activeMs).sort((a, b) => a - b)).toEqual([
      30_000, 40_000,
    ]);
    expect(offer()).toHaveTextContent("Resume your stopwatch?");
    expect(keptKeys()).toHaveLength(1);
  });

  it("one cut short waits while another tab signs out, and is recorded if that does not end it", async () => {
    const neverHeld = { ...createFakeHistoryLog("test"), add: () => new Promise<void>(() => {}) };
    await open({ history: neverHeld });
    start(/^For Time/);
    advance(40_000);
    click("Finish");
    await settled();
    const { log, setOtherTabs } = await reopenAfter(1_000, { otherTabs: "signingOut" });
    expect(log.add).not.toHaveBeenCalled();
    expect(keptKeys()).toHaveLength(1);
    setOtherTabs("idle");
    await settled();
    expect(log.add).toHaveBeenCalledOnce();
    expect(await stored()).toHaveLength(1);
    expect(keptKeys()).toEqual([]);
  });

  it("says the day when it was not today", async () => {
    await open();
    start();
    await reopenAfter(86_400_000);
    expect(offer()).toHaveTextContent(/^Your Tabata finished on June 10 at 6:42\sPM\. Save it/);
    await reopenAfter(365 * 86_400_000);
    expect(offer()).toHaveTextContent(
      /^Your Tabata finished on June 10, 2026 at 6:42\sPM\. Save it/,
    );
  });

  it("asks in Spanish as agreed", async () => {
    await ended({ language: "es" });
    const question = screen.getByRole("region", {
      name: "Tu Tabata terminó a las 18:42. ¿Guardarlo en el historial?",
    });
    expect(
      within(question)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["No guardar", "Guardar"]);
    await reopenAfter(86_400_000, { language: "es" });
    expect(
      screen.getByRole("region", {
        name: "Tu Tabata terminó el 10 de junio a las 18:42. ¿Guardarlo en el historial?",
      }),
    ).toBeInTheDocument();
  });

  it("turns from an offer to resume into the question when it ends meanwhile", async () => {
    await open();
    start();
    const { log } = await reopenAfter(TABATA_MS - 2_000);
    expect(offer()).toHaveTextContent("Resume your Tabata?");
    advance(5_000);
    expect(offer()).toHaveTextContent(/^Your Tabata finished at/);
    expect(log.add).not.toHaveBeenCalled();
  });

  it("is not resumed when it ends right before the tap: it is asked about", async () => {
    await open();
    start();
    const { log, timer } = await reopenAfter(TABATA_MS - 500);
    now += 600;
    click("Resume");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(offer()).toHaveTextContent(/^Your Tabata finished at/);
    expect(timer.cues.play).not.toHaveBeenCalled();
    expect(log.add).not.toHaveBeenCalled();
  });

  it("keeps the names of the rounds, as a timer finished with the app open does", async () => {
    await open();
    click(/^Tabata/);
    fireEvent.click(screen.getByText(/^Round names/));
    fireEvent.change(screen.getAllByRole("textbox", { name: /Round 1/ })[0]!, {
      target: { value: "Burpees" },
    });
    click(/^Start/);
    await reopenAfter(3_600_000);
    answer("Save");
    await settled();
    const [entry] = await stored();
    expect((entry as TimerSessionDraft).config.roundNames).toEqual(["Burpees"]);
  });

  it("is saved once though the app closes before the kept timer is erased", async () => {
    await ended();
    const [key] = keptKeys();
    const saved = localStorage.getItem(key!)!;
    // Closed right after the session is held: the erase never came.
    const erase = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => undefined);
    answer("Save");
    await settled();
    erase.mockRestore();
    expect(await stored()).toHaveLength(1);
    expect(keptKeys()).toHaveLength(1);

    await reopenAfter(1_000);
    expect(offer()).not.toBeInTheDocument();
    expect(await stored()).toEqual([expect.objectContaining({ finishedAt: START + TABATA_MS })]);
    expect(keptKeys()).toEqual([]);

    // And if not even the tap was kept, it is asked again and is still the same session.
    localStorage.setItem(key!, saved);
    await reopenAfter(1_000);
    answer("Save");
    await settled();
    expect(await stored()).toHaveLength(1);
  });

  it("is not lost though the app closes before the session is held", async () => {
    const neverHeld = { ...createFakeHistoryLog("test"), add: () => new Promise<void>(() => {}) };
    await ended({ history: neverHeld });
    answer("Save");
    await settled();
    expect(await stored()).toEqual([]);
    // Answered already, so it is not asked again.
    await reopenAfter(1_000);
    expect(offer()).not.toBeInTheDocument();
    expect(await stored()).toEqual([
      expect.objectContaining({ finishedAt: START + TABATA_MS, activeMs: 230_000 }),
    ]);
    expect(keptKeys()).toEqual([]);
  });

  it("one that finished with the app open is not lost either, nor asked about", async () => {
    const neverHeld = { ...createFakeHistoryLog("test"), add: () => new Promise<void>(() => {}) };
    await open({ history: neverHeld });
    start(/^For Time/);
    advance(70_000);
    click("Finish");
    await settled();
    click("New workout");
    const finishedAt = now;
    await reopenAfter(3_600_000);
    expect(offer()).not.toBeInTheDocument();
    expect(await stored()).toEqual([
      expect.objectContaining({ finishedAt, activeMs: 60_000, marks: 1 }),
    ]);
    expect(keptKeys()).toEqual([]);
  });

  it("says so when the session could not be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const refusing = {
      ...createFakeHistoryLog("test"),
      add: () => Promise.reject(new Error("refused")),
    };
    await ended({ history: refusing });
    answer("Save");
    await settled();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't save your last session");
  });
});

describe("what is kept cannot break the app (gym-mode D1)", () => {
  it("drops what it cannot read, without a word on screen", async () => {
    const errors = vi.spyOn(console, "error");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const raw of ["not json", '{"routine":"Push"}', '{"id":"x","config":{"mode":"tabata"}}']) {
      localStorage.setItem("sportime.timer#x.test", raw);
      await reopenAfter(0);
      expect(offer()).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Start/ })).toBeInTheDocument();
      expect(keptKeys()).toEqual([]);
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it("runs and finishes a timer with the storage full", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const add = vi.fn((_draft: HistoryDraft, under?: AddUnder) => {
      under?.onHeld();
      return Promise.resolve();
    });
    await open({ history: { ...createFakeHistoryLog("test"), add } });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    start();
    advance(15_000);
    click("Pause");
    click("Resume");
    advance(TABATA_MS);
    await settled();
    expect(screen.getByRole("heading", { level: 1, name: "Done!" })).toBeInTheDocument();
    expect(add).toHaveBeenCalledOnce();
  });

  it("a full storage does not cost the ones already kept", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await open();
    start(/^Stopwatch/);
    await reopenAfter(5_000);
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    start();
    advance(5_000);
    click("Pause");
    click("Exit");
    full.mockRestore();
    expect(offer()).toHaveTextContent("Resume your stopwatch? It is at 00:10.");
  });

  it("another account never sees it", async () => {
    await open();
    start();
    await reopenAfter(10_000, { store: createLocalStorageTimerInProgress("other") });
    expect(offer()).not.toBeInTheDocument();
    expect(keptKeys()).toHaveLength(1);
  });
});

describe("two tabs (gym-mode D6)", () => {
  const storeOf = (locks?: Locks) => createLocalStorageTimerInProgress("test", { locks });
  /** What the browser tells the other tabs. */
  const tellTabs = async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: "sportime.timer#any.test" }));
    await settled();
  };
  const offerIn = ({ view }: { view: ReturnType<typeof within> }) =>
    view.queryByRole("region", { name: /^(Resume your|Your) / });
  const tap = ({ view }: { view: ReturnType<typeof within> }, name: string | RegExp) =>
    fireEvent.click(view.getByRole("button", { name }));

  it("a timer running in one is not offered in another, until that one closes", async () => {
    const locks = createFakeLockManager();
    const store = storeOf(locks);
    // The browser lets go of the lock of a page that closes.
    const held: (() => void)[] = [];
    const one = await open({
      store: {
        ...store,
        hold: (id) => {
          const letGo = store.hold(id);
          held.push(letGo);
          return letGo;
        },
      },
    });
    tap(one, /^Tabata/);
    tap(one, /^Start/);
    await settled();
    const two = await open({ store: storeOf(locks) });
    advance(5_000);
    await settled();
    expect(offerIn(two)).not.toBeInTheDocument();

    one.unmount();
    held.forEach((letGo) => {
      letGo();
    });
    await settled();
    expect(offerIn(two)).toHaveTextContent("Resume your Tabata?");
  });

  it("one finished in its tab is recorded once and never offered in the other", async () => {
    const locks = createFakeLockManager();
    const one = await open({ store: storeOf(locks) });
    tap(one, /^Tabata/);
    tap(one, /^Start/);
    await settled();
    const two = await open({ store: storeOf(locks) });
    advance(TABATA_MS);
    await settled();
    await tellTabs();
    expect(offerIn(two)).not.toBeInTheDocument();
    expect(await stored()).toHaveLength(1);
  });

  it("one finished in its tab is recorded by that tab only, though the other reads it late", async () => {
    const locks = createFakeLockManager();
    const store = storeOf(locks);
    let finished: KeptTimer | null = null;
    const save = (kept: KeptTimer) => {
      if (kept.finishedAt !== undefined) finished = kept;
      store.save(kept);
    };
    const one = await open({ store: { ...store, save } });
    tap(one, /^Tabata/);
    tap(one, /^Start/);
    await settled();
    // A browser may show a tab what another wrote a moment late: here, the erase.
    const late = storeOf(locks);
    const two = await open({
      store: { ...late, loadAll: () => (finished ? [finished] : late.loadAll()) },
    });
    advance(TABATA_MS);
    await settled();
    await tellTabs();
    expect(one.log.add).toHaveBeenCalledOnce();
    expect(two.log.add).not.toHaveBeenCalled();
    expect(offerIn(two)).not.toBeInTheDocument();
  });

  it("two timers in two tabs: the older one finishing leaves the other's copy", async () => {
    const locks = createFakeLockManager();
    const one = await open({ store: storeOf(locks) });
    tap(one, /^Tabata/);
    tap(one, /^Start/);
    await settled();
    advance(5_000);
    const two = await open({ store: storeOf(locks) });
    tap(two, /^Stopwatch/);
    tap(two, /^Start/);
    await tellTabs();
    advance(TABATA_MS);
    await settled();
    await tellTabs();
    expect(await stored()).toHaveLength(1);
    expect(one.view.getByRole("heading", { level: 1, name: "Done!" })).toBeInTheDocument();
    tap(one, "New workout");
    // It is still running in the other tab.
    expect(offerIn(one)).not.toBeInTheDocument();
    cleanup();
    await open({ store: storeOf() });
    expect(offer()).toHaveTextContent("Resume your stopwatch? It is at 04:00.");
  });

  it("the oldest running in another tab, the next one is offered", async () => {
    await open({ store: storeOf() });
    start(/^Stopwatch/);
    await reopenAfter(5_000, { store: storeOf() });
    start(/^AMRAP/);
    cleanup();
    now += 5_000;
    const locks = createFakeLockManager();
    const one = await open({ store: storeOf(locks) });
    expect(offerIn(one)).toHaveTextContent("Resume your stopwatch?");
    tap(one, "Resume");
    const two = await open({ store: storeOf(locks) });
    expect(offerIn(two)).toHaveTextContent("Resume your AMRAP?");
  });

  it("what another tab does with its timer leaves an offer being answered as it is", async () => {
    await open({ store: storeOf() });
    start(/^Stopwatch/);
    cleanup();
    now += 5_000;
    const locks = createFakeLockManager();
    const one = await open({ store: storeOf(locks) });
    tap(one, "Discard");
    const other = storeOf(locks);
    other.save({ ...other.loadAll()[0]!, id: "another", startedAt: now });
    other.hold("another");
    await tellTabs();
    expect(screen.getByRole("alertdialog", { name: "Discard this timer?" })).toBeInTheDocument();
  });

  it("offered in both, the one that resumes it takes it from the other", async () => {
    const locks = createFakeLockManager();
    await open({ store: storeOf() });
    start();
    cleanup();
    now += 10_000;
    const one = await open({ store: storeOf(locks) });
    const two = await open({ store: storeOf(locks) });
    expect(offerIn(one)).toBeInTheDocument();
    expect(offerIn(two)).toBeInTheDocument();
    tap(one, "Resume");
    await tellTabs();
    expect(offerIn(two)).not.toBeInTheDocument();
  });

  it("a tap in the other tab before it was told does nothing but take the offer away", async () => {
    await open({ store: storeOf() });
    start();
    cleanup();
    now += 10_000;
    const locks = createFakeLockManager();
    const one = await open({ store: storeOf(locks) });
    const two = await open({ store: storeOf(locks) });
    tap(one, "Resume");
    tap(two, "Resume");
    await settled();
    expect(two.view.queryByRole("timer")).not.toBeInTheDocument();
    expect(offerIn(two)).not.toBeInTheDocument();
    expect(one.view.getByRole("timer")).toBeInTheDocument();
  });

  it("one running as the session ends is offered on signing in again, without a reload", async () => {
    const locks = createFakeLockManager();
    const before = await open({ store: storeOf(locks) });
    start(/^Stopwatch/);
    advance(5_000);
    before.unmount();
    await open({ store: storeOf(locks) });
    expect(offer()).toHaveTextContent("Resume your stopwatch? It is at 00:05.");
  });

  it("without locks, a timer finished in two tabs is still one session", async () => {
    await open({ store: storeOf() });
    start();
    cleanup();
    now += 10_000;
    const one = await open({ store: storeOf() });
    tap(one, "Resume");
    const two = await open({ store: storeOf() });
    tap(two, "Resume");
    advance(TABATA_MS);
    await settled();
    expect(await stored()).toHaveLength(1);
  });
});

describe("the rest of a training kept on the device (gym-mode S4, D5)", () => {
  const trainPush = async (options?: Options) => {
    localStorage.setItem("sportime.fakeRoutines.test", JSON.stringify([PUSH]));
    const app = await open(options);
    click("Profile");
    click("Routines");
    click(/^\u2068Push\u2069 /);
    click("Train \u2068Push\u2069");
    return app;
  };
  const resting = () => screen.queryByRole("timer", { name: "Resting" });

  it("is resumed with its training where it should be, with only the later cues", async () => {
    await trainPush();
    click("Set done");
    advance(10_000);
    const { timer } = await reopenAfter(20_000);
    expect(resting()).not.toBeInTheDocument();
    click("Resume");
    expect(resting()).toHaveTextContent("01:00");
    expect(timer.cues.unlock).toHaveBeenCalledOnce();
    advance(1_000);
    expect(timer.cues.play).not.toHaveBeenCalled();
    advance(59_000);
    expect(timer.cues.play.mock.calls).toEqual([["work"]]);
    expect(resting()).not.toBeInTheDocument();
    expect(localStorage.getItem(REST_KEY)).toBeNull();
  });

  it("shows and plays nothing when it ended meanwhile", async () => {
    await trainPush();
    click("Set done");
    const { timer } = await reopenAfter(90_000);
    click("Resume");
    advance(1_000);
    expect(resting()).not.toBeInTheDocument();
    expect(screen.queryByText("Rest over")).not.toBeInTheDocument();
    expect(timer.cues.play).not.toHaveBeenCalled();
    expect(timer.cues.vibrate).not.toHaveBeenCalled();
    expect(localStorage.getItem(REST_KEY)).toBeNull();
    expect(screen.getByRole("list", { name: "Sets done" })).toBeInTheDocument();
  });

  it("goes on while moving to another exercise", async () => {
    await trainPush();
    click("Set done");
    click("Next exercise");
    await reopenAfter(30_000);
    click("Resume");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Dips");
    expect(resting()).toHaveTextContent("01:00");
  });

  it("is not resumed once skipped, before or after closing the app", async () => {
    await trainPush();
    click("Set done");
    await reopenAfter(1_000);
    click("Resume");
    click("Skip rest");
    expect(localStorage.getItem(REST_KEY)).toBeNull();
    await reopenAfter(1_000);
    click("Resume");
    expect(resting()).not.toBeInTheDocument();
  });

  it("is dropped with its training: discarded, left or finished", async () => {
    await trainPush();
    click("Set done");
    expect(localStorage.getItem(REST_KEY)).not.toBeNull();
    await reopenAfter(1_000);
    click("Discard");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    expect(localStorage.getItem(REST_KEY)).toBeNull();
    cleanup();

    for (const [leave, confirm] of [
      ["Exit", "Discard"],
      ["Finish", "Finish"],
    ] as const) {
      localStorage.clear();
      await trainPush();
      click("Set done");
      click(leave);
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: confirm }),
      );
      expect(localStorage.getItem(REST_KEY)).toBeNull();
      cleanup();
    }
  });

  it("is never resumed in another training", async () => {
    await trainPush();
    click("Set done");
    const rest = localStorage.getItem(REST_KEY)!;
    cleanup();
    now += 5_000;
    await trainPush();
    expect(localStorage.getItem(REST_KEY)).toBeNull();
    localStorage.setItem(REST_KEY, rest);
    await reopenAfter(1_000);
    click("Resume");
    expect(resting()).not.toBeInTheDocument();
  });

  it("never lasts longer than it does, with the clock set backwards", async () => {
    await trainPush();
    click("Set done");
    await reopenAfter(-3_600_000);
    click("Resume");
    expect(resting()).toHaveTextContent("01:30");
    advance(30_000);
    expect(resting()).toHaveTextContent("01:00");
  });

  it("still stops with its training when effects run twice (StrictMode)", async () => {
    await trainPush();
    click("Set done");
    const { timer } = await reopenAfter(1_000, { strict: true });
    click("Resume");
    advance(1_000);
    expect(resting()).toHaveTextContent("01:28");
    click("Skip rest");
    /** How many still keep the screen on. */
    const awake = () =>
      timer.screenAwake.acquire.mock.calls.length - timer.screenAwake.release.mock.calls.length;
    // The training itself, not its rest (gym-mode S9).
    expect(awake()).toBe(1);
    click("Exit");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    expect(awake()).toBe(0);
  });
});
