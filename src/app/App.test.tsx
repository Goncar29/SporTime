import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { deleteAccount as deleteAccountOf } from "../account/application/deleteAccount";
import type { OtherTabsStatus } from "../account/application/ports";
import type { BodyLog } from "../body/application/ports";
import { createFakeBodyLog } from "../body/infrastructure/fakeBodyLog";
import type { HistoryLog } from "../history/application/ports";
import { buildHistoryJson, exportFileName } from "../history/domain/export";
import type { HistoryDraft } from "../history/domain/historyEntry";
import type { DownloadFile } from "../shared/ui/downloadFile";
import { AuthFailure } from "../auth/domain/user";
import type { AddedContact, ContactStore } from "../contacts/application/ports";
import { CONTACT_LIMITS, type Contact } from "../contacts/domain/contact";
import { createFakeContactStore } from "../contacts/infrastructure/fakeContactStore";
import type { DirectoryListing } from "../directory/application/ports";
import { createFakeDirectoryListing } from "../directory/infrastructure/fakeDirectoryListing";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { InstallProvider } from "../install/ui/InstallProvider";
import type { RoutineLibrary, SeenRoutines } from "../routines/application/ports";
import type { Routine, RoutineDraft } from "../routines/domain/routine";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { createLocalStorageSeenRoutines } from "../routines/infrastructure/localStorageSeenRoutines";
import type {
  BlockedSenders,
  Delivery,
  InboxReceiving,
  RoutineSharing,
} from "../sharing/application/ports";
import { createInboxReceiver } from "../sharing/application/receiveInbox";
import type { BlockedSender } from "../sharing/domain/blockedSender";
import {
  createFakeBlockedSenders,
  fakeBlockedOf,
} from "../sharing/infrastructure/fakeBlockedSenders";
import { createFakeInboxReader } from "../sharing/infrastructure/fakeInboxReader";
import {
  createFakeRoutineSharing,
  fakeInboxOf,
} from "../sharing/infrastructure/fakeRoutineSharing";
import { createAppUpdater, type AppUpdater } from "../update/application/appUpdater";
import { UpdateProvider } from "../update/ui/UpdateProvider";
import type { WorkoutLibrary } from "../workouts/application/ports";
import type { SavedWorkout } from "../workouts/domain/savedWorkout";
import { defaultConfig } from "../workouts/domain/workout";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import type { PendingAdd } from "../share/application/ports";
import type { TrainingInProgressStore } from "../training/application/ports";
import { logSet, startTraining } from "../training/domain/training";
import { createLocalStorageTrainingInProgress } from "../training/infrastructure/localStorageTrainingInProgress";
import { App } from "./App";

interface Stores {
  workouts?: WorkoutLibrary;
  history?: HistoryLog;
  /** Without it, Profile offers no body log. */
  body?: BodyLog;
  /** Without it, Profile offers no Routines section. */
  routines?: RoutineLibrary;
  /** Without it, Profile offers no switch to be found by email. */
  directory?: DirectoryListing;
  /** Without it, Profile offers no Contacts section. */
  contacts?: ContactStore;
  /** Without it, a routine's view offers no Share button. */
  sharing?: RoutineSharing;
  /** Without it, nothing is received from the inbox. */
  receiving?: InboxReceiving;
  /** Without it, no received routine is marked new. */
  seenRoutines?: SeenRoutines;
  /** Without it, no sender can be blocked. */
  blocked?: BlockedSenders;
  deleteAccount?: () => Promise<void>;
  deletionConfirmedByRedirect?: () => Promise<boolean>;
  updater?: AppUpdater;
  /** This tab is signing out. */
  signingOut?: boolean;
  /** The signed-in account's email; without it, Profile offers no contact QR. */
  ownEmail?: string;
  /** The email of someone to add, from a contact QR; without it, nothing is offered. */
  pendingAdd?: PendingAdd;
  /** Without it, no training is kept on the device. */
  trainingInProgress?: TrainingInProgressStore;
  /** Saves exported files; the browser's own when missing. */
  download?: DownloadFile;
}

function setup({
  workouts = createFakeWorkoutLibrary("test"),
  history = createFakeHistoryLog("test"),
  body,
  routines,
  directory,
  contacts,
  sharing,
  receiving,
  seenRoutines,
  blocked,
  deleteAccount = () => Promise.resolve(),
  deletionConfirmedByRedirect = () => Promise.resolve(false),
  updater = createAppUpdater(() => undefined),
  signingOut = false,
  ownEmail,
  pendingAdd,
  trainingInProgress,
  download,
}: Stores = {}) {
  let now = 0;
  const timer = {
    clock: { now: () => now },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    plateStore: { get: () => null, set: vi.fn() },
    bodyUnitsStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const store = { get: () => null, set: vi.fn() };
  const tree = (otherTabs?: OtherTabsStatus) => (
    <I18nProvider store={store} browserLanguages={["en-US"]}>
      <UpdateProvider updater={updater}>
        <App
          timer={timer}
          workouts={workouts}
          history={history}
          body={body}
          routines={routines}
          directory={directory}
          contactStore={contacts}
          sharing={sharing}
          receiving={receiving}
          seenRoutines={seenRoutines}
          blocked={blocked}
          deleteAccount={deleteAccount}
          deletionConfirmedByRedirect={deletionConfirmedByRedirect}
          otherTabs={otherTabs}
          signingOut={signingOut}
          ownEmail={ownEmail}
          pendingAdd={pendingAdd}
          trainingInProgress={trainingInProgress}
          download={download}
        />
      </UpdateProvider>
    </I18nProvider>
  );
  const { rerender } = render(tree());
  return {
    timer,
    /** What the account's other open tabs are doing. */
    setOtherTabs: (status: OtherTabsStatus) => {
      rerender(tree(status));
    },
    advance: (ms: number) => {
      act(() => {
        now += ms;
        vi.advanceTimersByTime(100);
      });
    },
  };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/**
 * A routine's summary in the Routines list, named by what it shows (T9 B3): New (when marked),
 * the name isolated, then the stage count and who sent it.
 */
const routineSummary = (name: string, { isNew = false }: { isNew?: boolean } = {}) =>
  new RegExp(
    `^${isNew ? "(New|Nueva) " : ""}\u2068${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\u2069 `,
  );
/** A refusal as Firestore reports it, with its code. */
const refusal = (code: string) => Object.assign(new Error(`Firestore refused: ${code}`), { code });
const clock = () => screen.getByRole("timer").textContent;

describe("App", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("offers every workout mode", () => {
    setup();
    for (const label of ["Stopwatch", "For Time", "AMRAP", "EMOM", "Tabata", "Intervals"]) {
      expect(screen.getByRole("button", { name: new RegExp(`^${label}`) })).toBeInTheDocument();
    }
  });

  it("shows the settings and total time of the selected mode", () => {
    setup();
    click(/^Tabata/);
    expect(screen.getByRole("group", { name: "Work" })).toHaveTextContent("00:20");
    expect(screen.getByRole("group", { name: "Rest" })).toHaveTextContent("00:10");
    expect(screen.getByRole("group", { name: "Rounds" })).toHaveTextContent("8");
    expect(screen.getByRole("button", { name: /^Start/ })).toHaveTextContent("04:00");
  });

  it("updates the total when a setting changes", () => {
    setup();
    click(/^Tabata/);
    click("Increase Rounds");
    expect(screen.getByRole("group", { name: "Rounds" })).toHaveTextContent("9");
    expect(screen.getByRole("button", { name: /^Start/ })).toHaveTextContent("04:30");
  });

  it("allows removing rest entirely but never going below the minimum", () => {
    setup();
    click(/^Tabata/);
    click("Decrease Rest");
    click("Decrease Rest");
    expect(screen.getByRole("group", { name: "Rest" })).toHaveTextContent("00:00");
    expect(screen.getByRole("button", { name: "Decrease Rest" })).toBeDisabled();
  });

  it("keeps each mode settings when switching between modes", () => {
    setup();
    click(/^Tabata/);
    click("Increase Rounds");
    click(/^AMRAP/);
    click(/^Tabata/);
    expect(screen.getByRole("group", { name: "Rounds" })).toHaveTextContent("9");
  });

  it("a stopwatch has no time limit", () => {
    setup();
    click(/^Stopwatch/);
    expect(screen.getByRole("button", { name: /^Start/ })).toHaveTextContent("No limit");
  });

  it("starting runs the workout phase by phase from the user gesture", () => {
    const { timer, advance } = setup();
    click(/^Tabata/);
    click(/^Start/);
    expect(timer.cues.unlock).toHaveBeenCalledOnce();
    expect(timer.screenAwake.acquire).toHaveBeenCalledOnce();
    expect(screen.getByText("Get ready")).toBeInTheDocument();
    expect(clock()).toBe("00:10");

    advance(10_000);
    expect(screen.getByText("Work")).toBeInTheDocument();
    expect(clock()).toBe("00:20");
    expect(screen.getByText("Round 1/8")).toBeInTheDocument();

    advance(20_000);
    expect(screen.getByText("Rest")).toBeInTheDocument();
    expect(clock()).toBe("00:10");
  });

  it("holds a new version of the app back until the workout is exited", () => {
    const apply = vi.fn();
    const updater = createAppUpdater(apply);
    setup({ updater });
    click(/^Tabata/);
    click(/^Start/);

    act(() => {
      updater.ready();
    });
    expect(apply).not.toHaveBeenCalled();

    click("Pause");
    click("Exit");
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("applies a new version of the app right away outside a workout", () => {
    const apply = vi.fn();
    const updater = createAppUpdater(apply);
    setup({ updater });
    act(() => {
      updater.ready();
    });
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("holds a new version of the app back while this tab signs out", () => {
    const apply = vi.fn();
    const updater = createAppUpdater(apply);
    setup({ updater, signingOut: true });
    act(() => {
      updater.ready();
    });
    expect(apply).not.toHaveBeenCalled();
  });

  it("holds a new version of the app back while the account is deleted, and applies it once that ends", async () => {
    const apply = vi.fn();
    const updater = createAppUpdater(apply);
    let fail: (error: unknown) => void = () => undefined;
    setup({
      updater,
      deleteAccount: () =>
        new Promise<void>((_, reject) => {
          fail = reject;
        }),
    });
    click("Profile");
    click("Delete account");
    click("Delete my account");
    act(() => {
      updater.ready();
    });
    expect(apply).not.toHaveBeenCalled();

    fail(new AuthFailure("network"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("blocks a running workout too while another tab signs out, and frees it afterwards", () => {
    const { setOtherTabs } = setup();
    click(/^Tabata/);
    click(/^Start/);
    setOtherTabs("signingOut");
    expect(screen.getByRole("status")).toHaveTextContent("Signing out in another tab…");
    expect(screen.getByRole("button", { name: "Pause" }).closest("[inert]")).not.toBeNull();

    setOtherTabs("lostChange");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't save: you signed out in another tab.",
    );

    setOtherTabs("idle");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pause" }).closest("[inert]")).toBeNull();
  });

  it("pausing freezes the time and is the only way to exit", () => {
    const { advance } = setup();
    click(/^Tabata/);
    click(/^Start/);
    expect(screen.queryByRole("button", { name: "Exit" })).not.toBeInTheDocument();

    click("Pause");
    advance(5_000);
    expect(clock()).toBe("00:10");

    click("Resume");
    advance(1_000);
    expect(clock()).toBe("00:09");

    click("Pause");
    click("Exit");
    expect(screen.getByRole("button", { name: /^Start/ })).toBeInTheDocument();
  });

  it("pauses and resumes with one button that keeps the focus (T9 B4)", () => {
    setup();
    click(/^Tabata/);
    click(/^Start/);
    const toggle = screen.getByRole("button", { name: "Pause" });
    toggle.focus();
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Resume" })).toBe(toggle);
    expect(toggle).toHaveFocus();
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Pause" })).toBe(toggle);
    expect(toggle).toHaveFocus();
  });

  it("moves focus to the new screen's heading when the user changes screens, not on first load (T9 B4)", () => {
    setup();
    const heading = (name: string) => screen.getByRole("heading", { level: 1, name });
    /** Presses a button with the keyboard focus on it, as Enter or Space would. */
    const press = (name: string | RegExp) => {
      const button = screen.getByRole("button", { name });
      button.focus();
      fireEvent.click(button);
    };
    expect(document.body).toHaveFocus();

    click(/^Tabata/);
    press(/^Start/);
    expect(heading("Get ready")).toHaveFocus();
    expect(heading("Get ready")).toHaveAttribute("tabindex", "-1");
    press("Pause");
    press("Exit");
    expect(heading("Sportime")).toHaveFocus();

    // A tab keeps the focus: it is still there.
    press("Profile");
    expect(screen.getByRole("button", { name: "Profile" })).toHaveFocus();
    press("Settings");
    expect(heading("Settings")).toHaveFocus();
    press("Back");
    expect(heading("Profile")).toHaveFocus();
  });

  it("AMRAP counts the rounds completed", () => {
    const { advance } = setup();
    click(/^AMRAP/);
    click(/^Start/);
    advance(10_000);
    click("+1 Round");
    click("+1 Round");
    expect(screen.getByText("Rounds: 2")).toBeInTheDocument();
  });

  it("finishing a stopwatch reports the time and laps", () => {
    const { advance } = setup();
    click(/^Stopwatch/);
    click(/^Start/);
    advance(3_000);
    click("Lap");
    advance(2_000);
    click("Finish");

    const summary = screen.getByRole("region", { name: "Workout complete" });
    expect(within(summary).getByText("00:05")).toBeInTheDocument();
    expect(within(summary).getByText("Laps: 1")).toBeInTheDocument();
  });

  describe("round names", () => {
    const openRoundNames = () => {
      fireEvent.click(screen.getByText("Round names"));
    };
    const nameRound = (round: number, value: string) => {
      fireEvent.change(screen.getByRole("textbox", { name: `Round ${round}` }), {
        target: { value },
      });
    };
    const phaseHeading = () => screen.getByRole("heading", { level: 1 }).textContent;

    it("offers one name per round, only in modes with rounds", () => {
      setup();
      click(/^Tabata/);
      openRoundNames();
      expect(screen.getAllByRole("textbox", { name: /^Round \d+$/ })).toHaveLength(8);
      expect(screen.getByRole("textbox", { name: "Round 1" })).toHaveAttribute(
        "placeholder",
        "Work",
      );
      click("Decrease Rounds");
      expect(screen.getAllByRole("textbox", { name: /^Round \d+$/ })).toHaveLength(7);

      click(/^AMRAP/);
      expect(screen.queryByText("Round names")).not.toBeInTheDocument();
      click(/^Stopwatch/);
      expect(screen.queryByText("Round names")).not.toBeInTheDocument();
    });

    it("shows and says a named round, and the default names for the rest", () => {
      const app = setup();
      const { timer } = app;
      timer.voice.canSpeak = () => true;
      click("Profile");
      click("Settings");
      fireEvent.click(screen.getByRole("switch", { name: "Voice announcements" }));
      click("Timer");
      click(/^Tabata/);
      openRoundNames();
      nameRound(1, "  Burpees ");
      click(/^Start/);
      expect(screen.getByText("Next: Burpees 00:20")).toBeInTheDocument();

      app.advance(10_000);
      expect(phaseHeading()).toBe("Burpees");
      expect(screen.getByText("Round 1/8")).toBeInTheDocument();
      expect(timer.voice.say).toHaveBeenLastCalledWith("Burpees", "en");
      expect(screen.getByText("Next: Rest 00:10")).toBeInTheDocument();

      app.advance(20_000);
      expect(phaseHeading()).toBe("Rest");
      expect(timer.voice.say).toHaveBeenLastCalledWith("Rest", "en");
      expect(screen.getByText("Next: Work 00:20")).toBeInTheDocument();

      app.advance(10_000);
      expect(phaseHeading()).toBe("Work");
      expect(screen.getByText("Round 2/8")).toBeInTheDocument();
      expect(timer.voice.say).toHaveBeenLastCalledWith("Work", "en");
    });

    it("keeps the default name of an unnamed workout on screen and in the Next line", () => {
      const app = setup();
      click(/^Tabata/);
      click(/^Start/);
      expect(screen.getByText("Next: Work 00:20")).toBeInTheDocument();
      app.advance(10_000);
      expect(phaseHeading()).toBe("Work");
    });

    it("records the names in the history of a finished workout", () => {
      const fake = createFakeHistoryLog("test");
      const add = vi.fn<HistoryLog["add"]>((draft) => fake.add(draft));
      const app = setup({ history: { ...fake, add } });
      click(/^Tabata/);
      openRoundNames();
      nameRound(2, "Squats");
      click(/^Start/);
      app.advance(240_000);
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({ roundNames: ["", "Squats"] }) as unknown,
        }),
      );
    });
  });

  it("runs to completion, then can start again or go back", () => {
    const { timer, advance } = setup();
    click(/^Tabata/);
    click(/^Start/);
    advance(240_000);
    expect(screen.getByRole("region", { name: "Workout complete" })).toHaveTextContent("03:50");
    expect(timer.cues.play).toHaveBeenLastCalledWith("finish");
    expect(timer.screenAwake.release).toHaveBeenCalled();

    click("Go again");
    expect(clock()).toBe("00:10");

    click("Pause");
    click("Exit");
    expect(screen.getByRole("button", { name: /^Start/ })).toBeInTheDocument();
  });
});

describe("App in Spanish", () => {
  it("translates the setup and a running workout", () => {
    vi.useFakeTimers();
    const timer = {
      clock: { now: () => 0 },
      cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
      voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
      soundStore: { get: () => null, set: vi.fn() },
      screenAwake: { acquire: vi.fn(), release: vi.fn() },
    };
    render(
      <I18nProvider store={{ get: () => "es", set: vi.fn() }} browserLanguages={[]}>
        <App
          timer={timer}
          workouts={createFakeWorkoutLibrary("spanish")}
          history={createFakeHistoryLog("spanish")}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Cronómetro/ }));
    expect(screen.getByRole("button", { name: /^Iniciar/ })).toHaveTextContent("Sin límite");

    fireEvent.click(screen.getByRole("button", { name: /^Tabata/ }));
    expect(screen.getByRole("group", { name: "Rondas" })).toHaveTextContent("8");
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Rondas" }));
    fireEvent.click(screen.getByRole("button", { name: /^Iniciar/ }));
    expect(screen.getByText("Prepárate")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pausa" })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("labels the round names in Spanish", () => {
    render(
      <I18nProvider store={{ get: () => "es", set: vi.fn() }} browserLanguages={[]}>
        <App
          timer={{
            clock: { now: () => 0 },
            cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
            voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
            soundStore: { get: () => null, set: vi.fn() },
            screenAwake: { acquire: vi.fn(), release: vi.fn() },
          }}
          workouts={createFakeWorkoutLibrary("spanish")}
          history={createFakeHistoryLog("spanish")}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Tabata/ }));
    fireEvent.click(screen.getByText("Nombres de las rondas"));
    expect(screen.getByRole("textbox", { name: "Ronda 1" })).toHaveAttribute(
      "placeholder",
      "Trabajo",
    );
  });
});

describe("tab navigation", () => {
  const tab = (name: string) => screen.getByRole("button", { name });
  const heading = (name: string) => screen.getByRole("heading", { level: 1, name });

  it("opens on the Timer tab, with the tab bar outside the running workout only", () => {
    setup();
    const tabs = screen.getByRole("navigation", { name: "Sections" });
    expect(
      within(tabs)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Timer", "Saved", "History", "Profile"]);
    expect(tab("Timer")).toHaveAttribute("aria-current", "page");

    click(/^Start/);
    expect(screen.queryByRole("navigation", { name: "Sections" })).not.toBeInTheDocument();
  });

  it("moves between tabs and marks the current one", () => {
    setup();
    click("History");
    expect(heading("History")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(tab("History")).toHaveAttribute("aria-current", "page");
    expect(tab("Timer")).not.toHaveAttribute("aria-current");

    click("Saved");
    expect(heading("Saved workouts")).toBeInTheDocument();

    click("Timer");
    expect(screen.getByRole("button", { name: /^Start/ })).toBeInTheDocument();
  });

  it("counts the History streak by the app's clock (T4, S5)", () => {
    // The test clock reads 0, so only a session from that week counts.
    const session = { config: defaultConfig("tabata"), finishedAt: 0, activeMs: 1000, marks: 0 };
    localStorage.setItem("sportime.fakeHistory.test", JSON.stringify([{ ...session, id: "t" }]));
    setup();
    click("History");
    expect(screen.getByText("1 week in a row")).toBeInTheDocument();
  });

  it("keeps the account, language and account options on the Profile tab", () => {
    setup();
    expect(screen.queryByRole("group", { name: "Language" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete account" })).not.toBeInTheDocument();

    click("Profile");
    expect(heading("Profile")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Language" })).toBeInTheDocument();
    for (const name of ["Settings", "Privacy", "Delete account"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("opens Settings and Privacy from Profile and returns there", () => {
    setup();
    click("Profile");
    click("Settings");
    expect(heading("Settings")).toBeInTheDocument();
    expect(tab("Profile")).toHaveAttribute("aria-current", "page");
    click("Back");
    expect(heading("Profile")).toBeInTheDocument();

    click("Privacy");
    expect(heading("Privacy")).toBeInTheDocument();
    click("Back");
    expect(heading("Profile")).toBeInTheDocument();
  });

  it("opens Export my data from Profile, downloads the history and returns there (S5, D7)", async () => {
    const session = { config: defaultConfig("tabata"), finishedAt: 0, activeMs: 1000, marks: 0 };
    localStorage.setItem("sportime.fakeHistory.test", JSON.stringify([{ ...session, id: "t" }]));
    const download = vi.fn<DownloadFile>();
    setup({ download });
    click("Profile");
    click("Export my data");
    expect(heading("Export my data")).toBeInTheDocument();
    expect(tab("Profile")).toHaveAttribute("aria-current", "page");

    click("Download JSON");
    expect(await screen.findByText("Exported 1 session.")).toHaveAttribute("role", "status");
    // The test clock reads 0, so the file is named and stamped after that instant.
    expect(download).toHaveBeenCalledExactlyOnceWith(
      exportFileName(new Date(0), "json"),
      buildHistoryJson([{ ...session, id: "t" }], 0),
      "application/json",
    );

    click("Back");
    expect(heading("Profile")).toBeInTheDocument();
  });

  it("exports the body log from Export my data, in the kept units, with a body log (body log T4, S9, D7)", async () => {
    // Logs of their own, removed at the end: this block does not clear the storage between tests.
    onTestFinished(() => {
      localStorage.removeItem("sportime.fakeBody.body-export");
      localStorage.removeItem("sportime.fakeHistory.body-export");
    });
    const body = createFakeBodyLog("body-export");
    await body.save({ date: "2026-12-01", weightG: 80_500 });
    const download = vi.fn<DownloadFile>();
    const history = createFakeHistoryLog("body-export");
    const { timer } = setup({ body, download, history });
    Object.assign(timer.bodyUnitsStore, { get: () => "imperial" });
    click("Profile");
    click("Export my data");

    click("Download measurements (CSV)");
    expect(await screen.findByText("Exported 1 measurement entry.")).toHaveAttribute(
      "role",
      "status",
    );
    // The test clock reads 0, so the file is named after that instant's local day.
    const day = new Date(0);
    const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    expect(download).toHaveBeenCalledExactlyOnceWith(
      `sportime-body-${date}.csv`,
      "\uFEFFDate,Weight (lb),Waist (in),Chest (in),Hips (in),Arm (in),Thigh (in)\r\n" +
        "2026-12-01,177.5,,,,,\r\n",
      "text/csv;charset=utf-8",
    );

    click("Download JSON");
    expect(
      await screen.findByText("Exported 0 sessions and 1 measurement entry."),
    ).toBeInTheDocument();
    expect(download).toHaveBeenLastCalledWith(
      exportFileName(new Date(0), "json"),
      buildHistoryJson([], 0, [{ date: "2026-12-01", weightG: 80_500 }]),
      "application/json",
    );
  });

  it("offers no measurements download without a body log", () => {
    setup();
    click("Profile");
    click("Export my data");
    expect(screen.getByRole("button", { name: "Download JSON" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Download measurements (CSV)" }),
    ).not.toBeInTheDocument();
  });

  it("opens the plate calculator from Profile, keeps the choice on the device and returns there (S1, D3, D4)", () => {
    const { timer } = setup();
    click("Profile");
    click("Plate calculator");
    expect(heading("Plate calculator")).toBeInTheDocument();
    expect(tab("Profile")).toHaveAttribute("aria-current", "page");
    fireEvent.change(screen.getByRole("textbox", { name: "Total weight" }), {
      target: { value: "100" },
    });
    expect(screen.getByText("Per side: 25 + 15")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "15 kg" }));
    expect(timer.plateStore.set).toHaveBeenLastCalledWith(
      expect.objectContaining({ kg: { bar: 15, plates: [25, 20, 15, 10, 5, 2.5, 1.25] } }),
    );
    click("Back");
    expect(heading("Profile")).toBeInTheDocument();
  });

  it("opens My body from Profile, saves an entry in the kept units and returns there (body log T3, S2, S5)", () => {
    const { timer } = setup({ body: createFakeBodyLog("test") });
    click("Profile");
    click("My body");
    expect(heading("My body")).toBeInTheDocument();
    expect(tab("Profile")).toHaveAttribute("aria-current", "page");
    click("lb/in");
    expect(timer.bodyUnitsStore.set).toHaveBeenCalledExactlyOnceWith("imperial");
    fireEvent.change(screen.getByRole("textbox", { name: "Weight (lb)" }), {
      target: { value: "177.4" },
    });
    click("Save");
    // The test clock reads 0: the entry is for that instant's local day.
    const day = new Date(0);
    const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    expect(JSON.parse(localStorage.getItem("sportime.fakeBody.test") ?? "[]")).toEqual([
      expect.objectContaining({ date, weightG: 80_467 }),
    ]);
    expect(screen.getByRole("status")).toHaveTextContent(/^Saved the entry for /);
    click("Back");
    expect(heading("Profile")).toBeInTheDocument();
  });

  it("offers no My body without a body log", () => {
    setup();
    click("Profile");
    expect(screen.queryByRole("button", { name: "My body" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Plate calculator" })).toBeInTheDocument();
  });

  it("shows SporTime's address as a QR code from Profile, once it loads, and returns there", async () => {
    setup();
    click("Profile");
    click("Share SporTime");
    // The QR screens load only when opened (S10).
    expect(await screen.findByRole("heading", { name: "Share SporTime" })).toBeInTheDocument();
    expect(tab("Profile")).toHaveAttribute("aria-current", "page");
    const address = `${window.location.origin}/`;
    expect(screen.getByRole("img", { name: `QR code: ${address}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${address} Copy` })).toHaveTextContent(address);
    click("Back");
    expect(heading("Profile")).toBeInTheDocument();
  });

  it("saves on the Timer tab and loads from the Saved tab back into the Timer", () => {
    setup();
    click(/^EMOM/);
    fireEvent.change(screen.getByRole("textbox", { name: "Workout name" }), {
      target: { value: "Morning" },
    });
    click("Save");
    click(/^Tabata/);

    click("Saved");
    expect(screen.queryByRole("textbox", { name: "Workout name" })).not.toBeInTheDocument();
    click(/^Morning/);
    expect(tab("Timer")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /^EMOM/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows modes as short chips and describes only the selected one", () => {
    setup();
    expect(screen.getByRole("button", { name: "Tabata" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Short, all-out efforts with brief rests.")).toBeInTheDocument();
    expect(
      screen.queryByText("As many rounds as possible in a fixed time."),
    ).not.toBeInTheDocument();

    click("AMRAP");
    expect(screen.getByText("As many rounds as possible in a fixed time.")).toBeInTheDocument();
  });
});

describe("installing the app", () => {
  function setupInstallable() {
    const install = vi.fn(() => Promise.resolve("accepted" as const));
    const controller = {
      state: () => "prompt" as const,
      subscribe: () => () => undefined,
      install,
    };
    const timer = {
      clock: { now: () => 0 },
      cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
      voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
      soundStore: { get: () => null, set: vi.fn() },
      screenAwake: { acquire: vi.fn(), release: vi.fn() },
    };
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
        <InstallProvider controller={controller} dismissals={{ get: () => null, set: vi.fn() }}>
          <App
            timer={timer}
            workouts={createFakeWorkoutLibrary("test")}
            history={createFakeHistoryLog("test")}
            deleteAccount={() => Promise.resolve()}
            deletionConfirmedByRedirect={() => Promise.resolve(false)}
          />
        </InstallProvider>
      </I18nProvider>,
    );
    return { install };
  }
  const notice = () => screen.queryByRole("region", { name: "Install Sportime" });

  it("offers it at the top of the Timer tab, not on the other tabs", () => {
    setupInstallable();
    expect(notice()).toBeInTheDocument();
    click("History");
    expect(notice()).not.toBeInTheDocument();
  });

  it("keeps an Install app option on Profile", () => {
    const { install } = setupInstallable();
    click("Profile");
    click("Install app");
    expect(install).toHaveBeenCalledOnce();
  });

  it("never covers a running workout", () => {
    setupInstallable();
    click(/^Start/);
    expect(notice()).not.toBeInTheDocument();
  });
});

describe("App account data", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const nameInput = () => screen.getByRole("textbox", { name: "Workout name" });
  const typeName = (value: string) => {
    fireEvent.change(nameInput(), { target: { value } });
  };
  const settledCalls = () => act(() => vi.advanceTimersByTimeAsync(0));
  const fieldValue = (name: string) =>
    within(screen.getByRole("group", { name })).getByRole("status").textContent;

  describe("privacy notice", () => {
    it("says what is kept, where, and how to remove it", () => {
      setup();
      click("Profile");
      click("Privacy");
      const notice = screen.getByRole("main");
      for (const text of [
        /name, email and profile photo/,
        /Firebase/,
        /saved workouts, routines, finished sessions, the body weight and measurements you log and the muscles you set for an exercise/,
        /erased from this device when you sign out/,
        /no analytics/i,
        /Delete account/,
        /find you by email.*name and photo.*never listed/,
        /contacts.*only you can see them/,
      ]) {
        expect(notice).toHaveTextContent(text);
      }
      click("Back");
      expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
    });

    it("says that my contact QR shows my email to anyone who scans it", () => {
      setup();
      click("Profile");
      click("Privacy");
      expect(screen.getByRole("main")).toHaveTextContent(
        "Your contact QR, in Profile, contains your email, so anyone who scans it sees it.",
      );
    });

    it("names who to contact about the data, with a link that writes to them", () => {
      setup();
      click("Profile");
      click("Privacy");
      const notice = screen.getByRole("main");
      expect(within(notice).getByRole("heading", { name: "Contact" })).toBeInTheDocument();
      expect(
        within(notice).getByRole("link", { name: "carlosngonzalez0@gmail.com" }),
      ).toHaveAttribute("href", "mailto:carlosngonzalez0@gmail.com");
    });
  });

  describe("deleting the account", () => {
    const accept = () => {
      if (!screen.queryByRole("heading", { level: 1, name: "Profile" })) click("Profile");
      click("Delete account");
      click("Delete my account");
    };

    it("asks in a dialog what will be lost and deletes nothing until accepted", () => {
      const deleteAccount = vi.fn(() => Promise.resolve());
      setup({ deleteAccount });
      click("Profile");
      click("Delete account");
      const dialog = screen.getByRole("alertdialog", { name: "Delete account" });
      expect(dialog).toHaveTextContent(/cannot be undone/);
      expect(dialog).toHaveTextContent(
        /saved workouts, your routines, including those contacts sent you, your finished sessions and your contacts/,
      );
      expect(deleteAccount).not.toHaveBeenCalled();

      click("Keep my account");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    it("deletes as soon as it is accepted, and only once", () => {
      const deleteAccount = vi.fn(() => new Promise<void>(() => undefined));
      setup({ deleteAccount });
      accept();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByText("Deleting…")).toHaveAttribute("role", "status");
      expect(screen.getByRole("button", { name: "Delete account" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
      expect(deleteAccount).toHaveBeenCalledOnce();
    });

    it("blocks the screens and the tab bar meanwhile, with the progress shown outside them", () => {
      setup({ deleteAccount: () => new Promise<void>(() => undefined) });
      accept();
      const blocked = (element: HTMLElement) => element.closest("[inert]") !== null;
      expect(blocked(screen.getByRole("button", { name: "Saved" }))).toBe(true);
      expect(blocked(screen.getByRole("button", { name: "Timer" }))).toBe(true);
      expect(blocked(screen.getByRole("heading", { level: 1, name: "Profile" }))).toBe(true);
      expect(screen.getByRole("status")).toHaveTextContent("Deleting…");
      expect(blocked(screen.getByRole("status"))).toBe(false);
    });

    it("frees the screens and the tab bar once a deletion fails", async () => {
      setup({ deleteAccount: () => Promise.reject(new AuthFailure("network")) });
      accept();
      await settledCalls();
      expect(screen.getByRole("button", { name: "Saved" }).closest("[inert]")).toBeNull();
      expect(screen.getByRole("button", { name: "Delete account" }).closest("[inert]")).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent(/connection/);
    });

    it("reports a failure and allows another try", async () => {
      const deleteAccount = vi
        .fn<() => Promise<void>>()
        .mockRejectedValueOnce(new AuthFailure("network"))
        .mockResolvedValue(undefined);
      setup({ deleteAccount });
      accept();
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent(/connection/);
      accept();
      expect(deleteAccount).toHaveBeenCalledTimes(2);
    });

    it("warns that part of the data may be gone when the failure is not understood", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      setup({ deleteAccount: () => Promise.reject(new Error("boom")) });
      accept();
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent(/may already be gone/);
      consoleError.mockRestore();
    });

    it("says nothing was deleted when a change in another tab held the deletion up", async () => {
      setup({
        deleteAccount: () =>
          deleteAccountOf({
            identity: {
              isRecentlyConfirmed: () => Promise.resolve(true),
              confirm: () => Promise.resolve(),
              confirmedByRedirect: () => Promise.resolve(false),
              remove: () => Promise.resolve(),
            },
            data: { erase: () => Promise.resolve() },
            // That tab's change did not let go within the wait.
            otherTabs: { holdOff: () => Promise.resolve(null), changeWaitingHere: () => false },
          }),
      });
      accept();
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent(
        /^Nothing was deleted: a change is still being saved in another tab\. Try again in a few seconds\.$/,
      );
      expect(screen.getByRole("button", { name: "Delete account" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Saved" }).closest("[inert]")).toBeNull();
    });

    it("stays quiet when the user cancels Google's confirmation", async () => {
      setup({ deleteAccount: () => Promise.reject(new AuthFailure("cancelled")) });
      accept();
      await settledCalls();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Delete account" })).toBeEnabled();
    });

    it("recovers the button when the browser restores the page after a redirect", () => {
      setup({ deleteAccount: () => new Promise<void>(() => undefined) });
      accept();
      act(() => {
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      expect(screen.getByRole("button", { name: "Delete account" })).toBeEnabled();
      expect(screen.queryByText("Deleting…")).not.toBeInTheDocument();
    });

    it("finishes by itself when Google re-confirmed the account through a redirect", async () => {
      const deleteAccount = vi.fn(() => new Promise<void>(() => undefined));
      setup({ deleteAccount, deletionConfirmedByRedirect: () => Promise.resolve(true) });
      await settledCalls();
      expect(deleteAccount).toHaveBeenCalledOnce();
      expect(screen.getByText("Deleting…")).toHaveAttribute("role", "status");
    });

    it("keeps a failure that arrives while another screen is open", async () => {
      let fail: (error: unknown) => void = () => undefined;
      const deleteAccount = () =>
        new Promise<void>((_, reject) => {
          fail = reject;
        });
      setup({ deleteAccount });
      accept();
      click("History");
      act(() => {
        fail(new AuthFailure("dataErased"));
      });
      await settledCalls();
      click("Profile");
      expect(screen.getByRole("alert")).toHaveTextContent(/already erased/);
    });

    it("keeps a resumed deletion and its failure when the user moved on first", async () => {
      let confirm: (confirmed: boolean) => void = () => undefined;
      const deleteAccount = vi.fn(() => Promise.reject(new AuthFailure("network")));
      setup({
        deleteAccount,
        deletionConfirmedByRedirect: () =>
          new Promise<boolean>((resolve) => {
            confirm = resolve;
          }),
      });
      click("History");
      act(() => {
        confirm(true);
      });
      await settledCalls();
      expect(deleteAccount).toHaveBeenCalledOnce();
      // A resumed deletion brings the user to Profile, where its progress and failures show.
      expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(/connection/);
    });

    it("deletes nothing and stays usable when checking for a pending deletion fails", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const deleteAccount = vi.fn(() => Promise.resolve());
      setup({
        deleteAccount,
        deletionConfirmedByRedirect: () => Promise.reject(new Error("boom")),
      });
      await settledCalls();
      expect(deleteAccount).not.toHaveBeenCalled();
      click("Profile");
      expect(screen.getByRole("button", { name: "Delete account" })).toBeEnabled();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(consoleError).toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it("deletes nothing on load when no redirect confirmed a deletion", async () => {
      const deleteAccount = vi.fn(() => Promise.resolve());
      setup({ deleteAccount, deletionConfirmedByRedirect: () => Promise.resolve(false) });
      await settledCalls();
      expect(deleteAccount).not.toHaveBeenCalled();
    });
  });

  describe("while the account data has not answered", () => {
    const silent = () => () => undefined;

    it("shows no empty message for saved workouts", () => {
      setup({ workouts: { ...createFakeWorkoutLibrary("test"), subscribe: silent } });
      click("Saved");
      expect(screen.queryByText(/Save your settings here/)).not.toBeInTheDocument();
      expect(screen.getByText("Loading…")).toBeInTheDocument();
    });

    it("shows no empty message for the history", () => {
      setup({ history: { ...createFakeHistoryLog("test"), subscribe: silent } });
      click("History");
      expect(screen.queryByText("No finished workouts yet.")).not.toBeInTheDocument();
      expect(screen.getByText("Loading…")).toBeInTheDocument();
    });
  });

  describe("saved workouts", () => {
    it("saves the current settings under a name and loads them back", () => {
      setup();
      click(/^EMOM/);
      click("Increase Rounds");
      typeName("  Morning EMOM ");
      click("Save");
      expect(nameInput()).toHaveValue("");

      click(/^Tabata/);
      click("Saved");
      click(/^Morning EMOM/);
      expect(screen.getByRole("button", { name: /^EMOM/ })).toHaveAttribute("aria-pressed", "true");
      expect(fieldValue("Rounds")).toBe("11");
    });

    it("saves the round names with the workout and loads them back", () => {
      setup();
      click(/^Tabata/);
      fireEvent.click(screen.getByText("Round names"));
      fireEvent.change(screen.getByRole("textbox", { name: "Round 1" }), {
        target: { value: " Burpees " },
      });
      typeName("Leg day");
      click("Save");

      fireEvent.change(screen.getByRole("textbox", { name: "Round 1" }), {
        target: { value: "" },
      });
      click(/^EMOM/);
      click("Saved");
      click(/^Leg day/);
      expect(screen.getByRole("button", { name: /^Tabata/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByRole("textbox", { name: "Round 1" })).toHaveValue("Burpees");
      expect(screen.getByRole("textbox", { name: "Round 2" })).toHaveValue("");
    });

    it("does not save a blank name", () => {
      setup();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      typeName("   ");
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("deletes a workout only after confirming in the app's own dialog", () => {
      setup();
      typeName("Leg day");
      click("Save");
      const confirm = vi.spyOn(window, "confirm");

      click("Saved");
      click("Delete Leg day");
      const dialog = screen.getByRole("alertdialog", { name: 'Delete "Leg day"?' });
      expect(dialog).toHaveTextContent("This cannot be undone.");
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Leg day/ })).toBeInTheDocument();

      click("Delete Leg day");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Leg day/ })).not.toBeInTheDocument();
      expect(confirm).not.toHaveBeenCalled();
      confirm.mockRestore();
    });

    it("closes the dialog with Escape and keeps the workout", () => {
      setup();
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Delete Leg day");
      expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
      fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Leg day/ })).toBeInTheDocument();
    });

    it("tells the user when a save is refused, and the timer still starts", async () => {
      const fake = createFakeWorkoutLibrary("test");
      setup({ workouts: { ...fake, save: () => Promise.reject(new Error("denied")) } });
      typeName("Leg day");
      click("Save");
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent("couldn't save");
      expect(screen.getByRole("alert")).toHaveTextContent("try again");

      click(/^Start/);
      expect(screen.getByRole("timer")).toBeInTheDocument();
    });

    it("tells the user when saved workouts cannot be read", () => {
      const fake = createFakeWorkoutLibrary("test");
      setup({
        workouts: {
          ...fake,
          subscribe(_onData, onError) {
            onError(new Error("denied"));
            return () => undefined;
          },
        },
      });
      expect(screen.getByRole("alert")).toHaveTextContent("couldn't load");
    });

    it("does not wait for the server, which never answers offline", () => {
      const fake = createFakeWorkoutLibrary("test");
      setup({
        workouts: {
          ...fake,
          save(draft) {
            void fake.save(draft);
            return new Promise(() => undefined);
          },
        },
      });
      typeName("Leg day");
      click("Save");
      expect(nameInput()).toHaveValue("");
      click("Saved");
      expect(screen.getByRole("button", { name: /^Leg day/ })).toBeInTheDocument();
    });
  });

  describe("editing a saved workout", () => {
    const savedNames = () =>
      within(screen.getByRole("list")).getAllByRole("button", { name: /^(?!Delete|Edit)/ });

    it("loads it into the Timer, saves every change over it, and stops editing", () => {
      setup();
      click(/^Tabata/);
      typeName("Leg day");
      click("Save");

      click("Saved");
      click("Edit Leg day");
      expect(screen.getByRole("button", { name: "Timer" })).toHaveAttribute("aria-current", "page");
      expect(screen.getByText("Editing “Leg day”")).toBeInTheDocument();
      expect(nameInput()).toHaveValue("Leg day");

      click(/^EMOM/);
      click("Increase Rounds");
      typeName("Leg day, harder");
      click("Save changes");

      expect(screen.queryByText(/^Editing/)).not.toBeInTheDocument();
      expect(nameInput()).toHaveValue("");
      click("Saved");
      expect(savedNames().map((button) => button.textContent)).toEqual(["Leg day, harderEMOM"]);
      click(/^Leg day, harder/);
      expect(fieldValue("Rounds")).toBe("11");
    });

    it("keeps the workout's place in the list", () => {
      const { advance } = setup();
      typeName("Older");
      click("Save");
      advance(1_000);
      typeName("Newer");
      click("Save");

      click("Saved");
      click("Edit Older");
      typeName("Older, edited");
      click("Save changes");

      click("Saved");
      expect(savedNames().map((button) => button.textContent)).toEqual([
        "NewerTabata",
        "Older, editedTabata",
      ]);
    });

    it("changes nothing when editing is cancelled", () => {
      setup();
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      typeName("Something else");
      click("Cancel");

      expect(screen.queryByText(/^Editing/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
      click("Saved");
      expect(savedNames().map((button) => button.textContent)).toEqual(["Leg dayTabata"]);
    });

    it("stops editing when the workout is deleted meanwhile", () => {
      setup();
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      click("Saved");
      click("Delete Leg day");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );
      click("Timer");
      expect(screen.queryByText(/^Editing/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    });

    it("tells the user when an edit is refused", async () => {
      const fake = createFakeWorkoutLibrary("test");
      setup({ workouts: { ...fake, update: () => Promise.reject(new Error("denied")) } });
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      click("Save changes");
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent("couldn't save");
    });

    it("keeps the typed changes when an edit is refused, so it can be saved again", async () => {
      const fake = createFakeWorkoutLibrary("test");
      let refuse = true;
      setup({
        workouts: {
          ...fake,
          update: (workout) =>
            refuse ? Promise.reject(refusal("permission-denied")) : fake.update(workout),
        },
      });
      click(/^Tabata/);
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      click(/^EMOM/);
      click("Increase Rounds");
      typeName("Leg day, harder");
      click("Save changes");
      await settledCalls();

      expect(screen.getByRole("alert")).toHaveTextContent("The server refused the change.");
      expect(screen.getByText("Editing “Leg day”")).toBeInTheDocument();
      expect(nameInput()).toHaveValue("Leg day, harder");
      expect(fieldValue("Rounds")).toBe("11");

      refuse = false;
      click("Save changes");
      await settledCalls();
      click("Saved");
      expect(savedNames().map((button) => button.textContent)).toEqual(["Leg day, harderEMOM"]);
    });

    it("leaves a later edit alone when an earlier one is refused", async () => {
      const fake = createFakeWorkoutLibrary("test");
      let refuseLater: (error: unknown) => void = () => undefined;
      setup({
        workouts: {
          ...fake,
          update: () =>
            new Promise<void>((_, reject) => {
              refuseLater = reject;
            }),
        },
      });
      typeName("Leg day");
      click("Save");
      typeName("Arms");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      typeName("Leg day, harder");
      click("Save changes");
      click("Saved");
      click("Edit Arms");

      refuseLater(refusal("permission-denied"));
      await settledCalls();

      expect(screen.getByText("Editing “Arms”")).toBeInTheDocument();
      expect(nameInput()).toHaveValue("Arms");
    });

    it("leaves settings changed since the save alone when the refusal comes late", async () => {
      const fake = createFakeWorkoutLibrary("test");
      let refuseLater: (error: unknown) => void = () => undefined;
      setup({
        workouts: {
          ...fake,
          update: () =>
            new Promise<void>((_, reject) => {
              refuseLater = reject;
            }),
        },
      });
      click(/^EMOM/);
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      typeName("Leg day, harder");
      click("Save changes");
      click("Increase Rounds");
      click("Increase Rounds");

      refuseLater(refusal("permission-denied"));
      await settledCalls();

      expect(screen.getByRole("alert")).toHaveTextContent("The server refused the change.");
      expect(screen.queryByText(/^Editing/)).not.toBeInTheDocument();
      expect(fieldValue("Rounds")).toBe("12");
      expect(nameInput()).toHaveValue("");
    });

    it("forgets a kept name once the Timer is left, like any unsaved name", async () => {
      const fake = createFakeWorkoutLibrary("test");
      setup({
        workouts: {
          ...fake,
          update: async ({ id }) => {
            await fake.remove(id);
            throw refusal("not-found");
          },
        },
      });
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      typeName("Leg day, harder");
      click("Save changes");
      await settledCalls();
      expect(nameInput()).toHaveValue("Leg day, harder");

      typeName("");
      click("Saved");
      click("Timer");
      expect(nameInput()).toHaveValue("");
    });

    it("keeps the typed name to save as new when the edited workout no longer exists", async () => {
      const fake = createFakeWorkoutLibrary("test");
      setup({
        workouts: {
          ...fake,
          update: async ({ id }) => {
            await fake.remove(id);
            throw refusal("not-found");
          },
        },
      });
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      typeName("Leg day, harder");
      click("Save changes");
      await settledCalls();

      expect(screen.getByRole("alert")).toHaveTextContent("That workout no longer exists");
      expect(screen.queryByText(/^Editing/)).not.toBeInTheDocument();
      expect(nameInput()).toHaveValue("Leg day, harder");
      click("Save");
      click("Saved");
      expect(savedNames().map((button) => button.textContent)).toEqual(["Leg day, harderTabata"]);
    });
  });

  describe("failure messages for saved workouts", () => {
    const withWorkouts = (overrides: Partial<WorkoutLibrary>) => {
      const fake = createFakeWorkoutLibrary("test");
      return { ...fake, ...overrides };
    };

    it.each([
      ["not-found", "That workout no longer exists: it was deleted on another device."],
      [
        "permission-denied",
        "The server refused the change. Update the app; if it keeps happening, write to us.",
      ],
      ["unauthenticated", "Your session expired. Sign in again."],
      ["unavailable", "Can't reach the server. Try again in a while."],
      ["deadline-exceeded", "Can't reach the server. Try again in a while."],
      ["resource-exhausted", "Too many attempts in a row. Wait a moment."],
      ["internal", "We couldn't save that to your account. Please try again."],
    ])("an edit refused with %s says so, and logs the code", async (code, message) => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      setup({ workouts: withWorkouts({ update: () => Promise.reject(refusal(code)) }) });
      typeName("Leg day");
      click("Save");
      click("Saved");
      click("Edit Leg day");
      click("Save changes");
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent(message);
      expect(consoleError).toHaveBeenCalledWith("Updating a saved workout failed:", code);
      consoleError.mockRestore();
    });

    it("logs which operation failed when saving", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      setup({
        workouts: withWorkouts({
          save: () => Promise.reject(refusal("permission-denied")),
        }),
      });
      typeName("Leg day");
      click("Save");
      await settledCalls();
      expect(consoleError).toHaveBeenCalledWith("Saving a workout failed:", "permission-denied");
      expect(screen.getByRole("alert")).toHaveTextContent("The server refused the change.");
      consoleError.mockRestore();
    });

    it("says why saved workouts could not be read, and logs the code", () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      setup({
        workouts: withWorkouts({
          subscribe(_onData, onError) {
            onError(refusal("unavailable"));
            return () => undefined;
          },
        }),
      });
      click("Saved");
      expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server.");
      expect(consoleError).toHaveBeenCalledWith("Loading saved workouts failed:", "unavailable");
      consoleError.mockRestore();
    });

    it("keeps the general message, and logs that there was no code, for an unexplained failure", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      setup({ workouts: withWorkouts({ save: () => Promise.reject(new Error("boom")) }) });
      typeName("Leg day");
      click("Save");
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent("We couldn't save that to your account.");
      expect(consoleError).toHaveBeenCalledWith("Saving a workout failed:", "no code");
      consoleError.mockRestore();
    });
  });

  describe("history", () => {
    const finishStopwatch = (advance: (ms: number) => void) => {
      click(/^Stopwatch/);
      click(/^Start/);
      advance(65_000);
      click("Finish");
    };

    it("deletes a finished session only after confirming", () => {
      const { advance } = setup();
      finishStopwatch(advance);
      click("New workout");
      click("History");
      expect(screen.getAllByRole("listitem")).toHaveLength(1);

      click(/^Delete session/);
      const dialog = screen.getByRole("alertdialog", { name: "Delete this session?" });
      expect(dialog).toHaveTextContent("This cannot be undone.");
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(screen.getAllByRole("listitem")).toHaveLength(1);

      click(/^Delete session/);
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.queryAllByRole("listitem")).toHaveLength(0);
      expect(screen.getByText("No finished workouts yet.")).toBeInTheDocument();
    });

    const openDeleteSession = () => {
      const opener = screen.getByRole("button", { name: /^Delete session/ });
      // A browser focuses a button it clicks; jsdom does not.
      opener.focus();
      fireEvent.click(opener);
      return opener;
    };

    it("gives focus back to the delete button when the dialog closes", () => {
      const { advance } = setup();
      finishStopwatch(advance);
      click("New workout");
      click("History");

      const opener = openDeleteSession();
      expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
      click("Cancel");
      expect(opener).toHaveFocus();

      openDeleteSession();
      fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(opener).toHaveFocus();
    });

    it("keeps Tab inside the dialog", () => {
      const { advance } = setup();
      finishStopwatch(advance);
      click("New workout");
      click("History");
      openDeleteSession();
      const dialog = screen.getByRole("alertdialog");
      const cancel = within(dialog).getByRole("button", { name: "Cancel" });
      const remove = within(dialog).getByRole("button", { name: "Delete" });

      remove.focus();
      fireEvent.keyDown(remove, { key: "Tab" });
      expect(cancel).toHaveFocus();
      fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
      expect(remove).toHaveFocus();
    });

    it("closes with Escape even when focus has left the dialog", () => {
      const { advance } = setup();
      finishStopwatch(advance);
      click("New workout");
      click("History");
      openDeleteSession();
      (document.activeElement as HTMLElement).blur();
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
    });

    it("closes when the backdrop is clicked, and keeps the session", () => {
      const { advance } = setup();
      finishStopwatch(advance);
      click("New workout");
      click("History");
      const opener = openDeleteSession();
      const backdrop = screen.getByRole("alertdialog").parentElement;
      if (!backdrop) throw new Error("no backdrop");
      fireEvent.click(backdrop);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
      expect(opener).toHaveFocus();
    });

    it("tells the user when a session cannot be deleted, and keeps it listed", async () => {
      const fake = createFakeHistoryLog("test");
      const { advance } = setup({
        history: { ...fake, remove: () => Promise.reject(new Error("denied")) },
      });
      finishStopwatch(advance);
      click("New workout");
      click("History");
      click(/^Delete session/);
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent("We couldn't delete that session.");
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
    });

    it("starts empty", () => {
      setup();
      click("History");
      expect(screen.getByText("No finished workouts yet.")).toBeInTheDocument();
    });

    it("lists a finished workout with its mode, time and laps", () => {
      const { advance } = setup();
      click(/^Stopwatch/);
      click(/^Start/);
      advance(5_000);
      click("Lap");
      advance(60_000);
      click("Finish");
      click("New workout");

      click("History");
      const [entry] = screen.getAllByRole("listitem");
      expect(entry).toHaveTextContent("Stopwatch");
      expect(entry).toHaveTextContent("1:05");
      expect(entry).toHaveTextContent("Laps: 1");
    });

    it("records nothing when leaving a workout early", () => {
      const { advance } = setup();
      click(/^Stopwatch/);
      click(/^Start/);
      advance(5_000);
      click("Pause");
      click("Exit");

      click("History");
      expect(screen.getByText("No finished workouts yet.")).toBeInTheDocument();
    });

    it("records each repeat of a workout", () => {
      const { advance } = setup();
      finishStopwatch(advance);
      click("Go again");
      advance(1_000);
      click("Finish");
      click("New workout");

      click("History");
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
    });

    it("returns to the timer from the tab bar", () => {
      setup();
      click("History");
      click("Timer");
      expect(screen.getByRole("button", { name: /^Start/ })).toBeInTheDocument();
    });

    it("keeps the finished screen and warns afterwards when the entry is refused", async () => {
      const fake = createFakeHistoryLog("test");
      const { advance } = setup({
        history: { ...fake, add: () => Promise.reject(new Error("denied")) },
      });
      finishStopwatch(advance);
      await settledCalls();
      expect(screen.getByRole("region", { name: "Workout complete" })).toBeInTheDocument();
      click("New workout");
      expect(screen.getByRole("alert")).toHaveTextContent("last session");
      expect(screen.getByRole("alert")).not.toHaveTextContent("try again");
    });

    it("says why a finished session was refused, and logs the code", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const fake = createFakeHistoryLog("test");
      const { advance } = setup({
        history: { ...fake, add: () => Promise.reject(refusal("unauthenticated")) },
      });
      finishStopwatch(advance);
      await settledCalls();
      click("New workout");
      expect(screen.getByRole("alert")).toHaveTextContent("Your session expired. Sign in again.");
      expect(consoleError).toHaveBeenCalledWith(
        "Saving a finished session failed:",
        "unauthenticated",
      );
      consoleError.mockRestore();
    });

    it("says why a session could not be deleted, and logs the code", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const fake = createFakeHistoryLog("test");
      const { advance } = setup({
        history: { ...fake, remove: () => Promise.reject(refusal("unavailable")) },
      });
      finishStopwatch(advance);
      click("New workout");
      click("History");
      click(/^Delete session/);
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );
      await settledCalls();
      expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server.");
      expect(consoleError).toHaveBeenCalledWith(
        "Deleting a finished session failed:",
        "unavailable",
      );
      consoleError.mockRestore();
    });

    it("says why the history could not be read, and logs the code", () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const fake = createFakeHistoryLog("test");
      setup({
        history: {
          ...fake,
          subscribe(_onData, onError) {
            onError(refusal("permission-denied"));
            return () => undefined;
          },
        },
      });
      click("History");
      expect(screen.getByRole("alert")).toHaveTextContent("The server refused");
      expect(consoleError).toHaveBeenCalledWith("Loading the history failed:", "permission-denied");
      consoleError.mockRestore();
    });

    it("tells the user when the history cannot be read", () => {
      const fake = createFakeHistoryLog("test");
      setup({
        history: {
          ...fake,
          subscribe(_onData, onError) {
            onError(new Error("denied"));
            return () => undefined;
          },
        },
      });
      click("History");
      expect(screen.getByRole("alert")).toHaveTextContent("couldn't load");
    });
  });
});

describe("sound settings", () => {
  const openSettings = () => {
    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("heading", { name: "Sound settings" })).toBeVisible();
  };
  const option = (name: string) => screen.getByRole("switch", { name });

  it("lists every option, starting with the voice off and its own options unavailable", () => {
    setup();
    openSettings();
    expect(option("Voice announcements")).not.toBeChecked();
    for (const name of ["10 seconds left", "Halfway", "Interval name"]) {
      expect(option(name)).toBeDisabled();
    }
    expect(option("3-2-1 countdown")).toBeEnabled();
    expect(option("3-2-1 countdown")).toBeChecked();
    expect(option("Interval sound")).toBeEnabled();
    expect(option("Interval sound")).toBeChecked();
    expect(option("Beep before the voice")).toBeChecked();
    expect(option("Beep before the voice")).toBeDisabled();
    expect(screen.getByRole("slider", { name: "Volume" })).toHaveValue("100");
    expect(screen.getByText("100%")).toBeVisible();
  });

  it("offers the beep before the voice once the voice is on, saved at once", () => {
    const { timer } = setup();
    openSettings();
    fireEvent.click(option("Voice announcements"));
    expect(option("Beep before the voice")).toBeEnabled();
    fireEvent.click(option("Beep before the voice"));
    expect(timer.soundStore.set).toHaveBeenLastCalledWith(
      expect.objectContaining({ voice: true, beforeVoice: false }),
    );
    expect(option("Beep before the voice")).not.toBeChecked();
  });

  it("saves the volume as soon as the slider moves, and starts a workout with it", () => {
    const { timer } = setup();
    timer.voice.canSpeak = () => true;
    openSettings();
    const volume = screen.getByRole("slider", { name: "Volume" });
    expect(volume).toHaveAttribute("min", "0");
    expect(volume).toHaveAttribute("max", "100");
    expect(volume).toHaveAttribute("step", "10");
    fireEvent.change(volume, { target: { value: "70" } });
    expect(timer.soundStore.set).toHaveBeenLastCalledWith(expect.objectContaining({ volume: 70 }));
    expect(volume).toHaveValue("70");
    expect(screen.getByText("70%")).toBeVisible();
    fireEvent.click(option("Voice announcements"));
    fireEvent.click(screen.getByRole("button", { name: "Timer" }));
    fireEvent.click(screen.getByRole("button", { name: /^Start/ }));
    expect(timer.cues.unlock).toHaveBeenLastCalledWith(0.7);
    expect(timer.voice.unlock).toHaveBeenLastCalledWith(0.7);
  });

  it("saves a change at once and enables the voice's own options", () => {
    const { timer } = setup();
    openSettings();
    fireEvent.click(option("Voice announcements"));
    expect(timer.soundStore.set).toHaveBeenLastCalledWith(
      expect.objectContaining({ voice: true, halfway: true }),
    );
    expect(option("Halfway")).toBeEnabled();
    fireEvent.click(option("Halfway"));
    expect(timer.soundStore.set).toHaveBeenLastCalledWith(
      expect.objectContaining({ voice: true, halfway: false }),
    );
  });

  it("warns when the voice is on but this browser cannot speak the app's language", () => {
    const { timer } = setup();
    openSettings();
    const warning = /no voice for this language/;
    expect(screen.queryByText(warning)).toBeNull();
    fireEvent.click(option("Voice announcements"));
    expect(screen.getByRole("status")).toHaveTextContent(warning);

    timer.voice.canSpeak = () => true;
    fireEvent.click(option("Halfway"));
    expect(screen.queryByText(warning)).toBeNull();
  });

  it("starts a workout with the settings chosen, spoken in the app's language", () => {
    const { timer } = setup();
    timer.voice.canSpeak = () => true;
    openSettings();
    fireEvent.click(option("Voice announcements"));
    fireEvent.click(screen.getByRole("button", { name: "Timer" }));
    fireEvent.click(screen.getByRole("button", { name: /^Start/ }));
    expect(timer.voice.say).toHaveBeenLastCalledWith("Get ready", "en");
  });
});

describe("routines", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  /** A fake library whose writes are spied on, already holding `existing`. */
  const routineLibrary = async (
    existing: (Partial<RoutineDraft> & { name: string; createdAt: number })[] = [],
  ) => {
    const fake = createFakeRoutineLibrary("test");
    for (const routine of existing) await fake.save({ stages: [], ...routine });
    return {
      ...fake,
      save: vi.fn((draft: RoutineDraft) => fake.save(draft)),
      update: vi.fn((routine: Routine) => fake.update(routine)),
      remove: vi.fn((id: string) => fake.remove(id)),
    };
  };
  const openRoutines = () => {
    click("Profile");
    click("Routines");
  };
  const type = (name: string, value: string, within_: HTMLElement = document.body) => {
    fireEvent.change(within(within_).getByRole("textbox", { name }), { target: { value } });
  };
  const items = () =>
    within(screen.getByRole("list", { name: "Routines" })).getAllByRole("listitem");
  const stage = (label: string) => screen.getByRole("group", { name: label });
  const exercise = (stageLabel: string, number: number) =>
    within(stage(stageLabel)).getByRole("group", { name: `Exercise ${number}` });
  const settle = () => act(() => Promise.resolve());

  it("is not offered on Profile without a routine library", () => {
    setup();
    click("Profile");
    expect(screen.queryByRole("button", { name: "Routines" })).not.toBeInTheDocument();
  });

  it("opens from Profile, says there are none yet and goes back", async () => {
    setup({ routines: await routineLibrary() });
    openRoutines();
    expect(screen.getByRole("heading", { level: 1, name: "Routines" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText(/No routines yet/)).toBeInTheDocument();
    click("Back");
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
  });

  it("shows loading until the library answers", () => {
    setup({
      routines: { ...createFakeRoutineLibrary("test"), subscribe: () => () => undefined },
    });
    openRoutines();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(/No routines yet/)).not.toBeInTheDocument();
  });

  it("says when the routines cannot be read", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setup({
      routines: {
        ...createFakeRoutineLibrary("test"),
        subscribe(_onData, onError) {
          onError(new Error("boom"));
          return () => undefined;
        },
      },
    });
    openRoutines();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your routines.");
    consoleError.mockRestore();
  });

  it("lists routines newest first with their number of stages", async () => {
    setup({
      routines: await routineLibrary([
        { name: "Older", createdAt: 1_000 },
        { name: "Newer", createdAt: 2_000 },
      ]),
    });
    openRoutines();
    const [first, second] = items();
    expect(first).toHaveTextContent("Newer");
    expect(first).toHaveTextContent("No stages");
    expect(second).toHaveTextContent("Older");
  });

  it("creates a routine with only a name, and needs one", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    expect(screen.getByRole("heading", { level: 1, name: "New routine" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Routine name" })).toHaveAttribute(
      "maxLength",
      "40",
    );
    expect(screen.getByRole("button", { name: "Save routine" })).toBeDisabled();
    type("Routine name", "   ");
    expect(screen.getByRole("button", { name: "Save routine" })).toBeDisabled();

    type("Routine name", "  Leg day ");
    click("Save routine");
    expect(routines.save).toHaveBeenCalledWith({
      name: "Leg day",
      stages: [],
      createdAt: expect.any(Number) as number,
    });
    expect(screen.getByRole("heading", { level: 1, name: "Routines" })).toBeInTheDocument();
    expect(items()[0]).toHaveTextContent("Leg day");
  });

  it("saves a stage with an exercise's reps, rest and weight, and shows them when editing", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Push");
    type("Notes", "Warm up first");
    click("Add stage");
    expect(stage("Stage 1")).toBeInTheDocument();
    const row = exercise("Stage 1", 1);
    type("Exercise name", "Bench press", row);
    type("Reps", "8 - 10", row);
    type("Rest", "90", row);
    type("Weight", "62,5", row);
    expect(within(row).getByRole("button", { name: "kg" })).toHaveAttribute("aria-pressed", "true");
    click("Save routine");

    expect(routines.save).toHaveBeenCalledWith({
      name: "Push",
      notes: "Warm up first",
      createdAt: expect.any(Number) as number,
      stages: [
        {
          exercises: [
            {
              name: "Bench press",
              repsMin: 8,
              repsMax: 10,
              restSeconds: 90,
              weight: 62.5,
              weightUnit: "kg",
            },
          ],
        },
      ],
    });
    expect(items()[0]).toHaveTextContent("Push");
    expect(items()[0]).toHaveTextContent("1 stage");

    click("Edit \u2068Push\u2069");
    const edited = exercise("Stage 1", 1);
    expect(within(edited).getByRole("textbox", { name: "Reps" })).toHaveValue("8 - 10");
    expect(within(edited).getByRole("textbox", { name: "Rest" })).toHaveValue("90''");
    expect(within(edited).getByRole("textbox", { name: "Weight" })).toHaveValue("62.5");
  });

  it("names a stage, and stores a weight in pounds when chosen", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Pull");
    click("Add stage");
    type("Stage name", "Warm-up", stage("Stage 1"));
    const row = exercise("Warm-up", 1);
    type("Weight", "20", row);
    fireEvent.click(within(row).getByRole("button", { name: "lb" }));
    click("Save routine");
    expect(routines.save).toHaveBeenCalledWith(
      expect.objectContaining({
        stages: [{ name: "Warm-up", exercises: [{ weight: 20, weightUnit: "lb" }] }],
      }),
    );
  });

  it("keeps an exercise with a single field and drops empty exercises and stages", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Core");
    click("Add stage");
    type("Rest", "60", exercise("Stage 1", 1));
    fireEvent.click(within(stage("Stage 1")).getByRole("button", { name: "Add exercise" }));
    expect(exercise("Stage 1", 2)).toBeInTheDocument();
    click("Add stage");
    expect(stage("Stage 2")).toBeInTheDocument();
    click("Save routine");
    expect(routines.save).toHaveBeenCalledWith({
      name: "Core",
      createdAt: expect.any(Number) as number,
      stages: [{ exercises: [{ restSeconds: 60 }] }],
    });
  });

  it("removes stages and exercises", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Core");
    click("Add stage");
    type("Exercise name", "Plank", exercise("Stage 1", 1));
    click("Add stage");
    type("Exercise name", "Crunch", exercise("Stage 2", 1));
    fireEvent.click(within(stage("Stage 1")).getByRole("button", { name: "Remove exercise 1" }));
    click("Remove Stage 1");
    expect(screen.queryByRole("group", { name: "Stage 2" })).not.toBeInTheDocument();
    click("Save routine");
    expect(routines.save).toHaveBeenCalledWith(
      expect.objectContaining({ stages: [{ exercises: [{ name: "Crunch" }] }] }),
    );
  });

  it("shows an error for reps it cannot read and saves nothing until fixed", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Arms");
    click("Add stage");
    const row = exercise("Stage 1", 1);
    type("Reps", "diez", row);
    expect(within(row).getByRole("textbox", { name: "Reps" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(within(row).getByText("Use a number like 10 or a range like 8 - 10.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save routine" })).toBeDisabled();

    type("Rest", "soon", row);
    type("Weight", "heavy", row);
    expect(within(row).getByText("Use seconds like 90 or minutes like 1:30.")).toBeVisible();
    expect(within(row).getByText("Use a number like 62.5.")).toBeVisible();

    type("Reps", "10", row);
    type("Rest", "1:30", row);
    type("Weight", "", row);
    expect(within(row).queryByText(/^Use /)).not.toBeInTheDocument();
    click("Save routine");
    expect(routines.save).toHaveBeenCalledWith(
      expect.objectContaining({ stages: [{ exercises: [{ repsMin: 10, restSeconds: 90 }] }] }),
    );
  });

  it("saves an exercise's link, and the view opens it with a View button in its row", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Push");
    click("Add stage");
    const row = exercise("Stage 1", 1);
    const input = within(row).getByRole("textbox", { name: "Link" });
    expect(input).toHaveAttribute("type", "url");
    // A longer pasted link is shown as invalid instead of being silently cut.
    expect(input).not.toHaveAttribute("maxLength");
    type("Exercise name", "Bench press", row);
    type("Link", " https://www.youtube.com/watch?v=abc ", row);
    click("Save routine");
    expect(routines.save).toHaveBeenCalledWith(
      expect.objectContaining({
        stages: [
          { exercises: [{ name: "Bench press", link: "https://www.youtube.com/watch?v=abc" }] },
        ],
      }),
    );

    click(routineSummary("Push"));
    const link = screen.getByRole("link", { name: "View youtube.com (\u2068Bench press\u2069)" });
    expect(link.textContent).toBe("");
    expect(link).toHaveAttribute("title", "youtube.com");
    expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=abc");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    const table = screen.getByRole("table", { name: "Stage 1" });
    // The icon follows the exercise's name, in its own cell: no column of its own.
    const nameCell = link.closest("td");
    expect(nameCell?.textContent).toBe("Bench press");
    expect(nameCell?.parentElement?.firstElementChild).toBe(nameCell);
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Exercise"]);

    click("Edit \u2068Push\u2069");
    expect(within(exercise("Stage 1", 1)).getByRole("textbox", { name: "Link" })).toHaveValue(
      "https://www.youtube.com/watch?v=abc",
    );
  });

  it("shows an error for a link that is not https and saves nothing until fixed", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Arms");
    click("Add stage");
    const row = exercise("Stage 1", 1);
    for (const link of ["http://x.com", "javascript:alert(1)", "youtube.com/watch"]) {
      type("Link", link, row);
      expect(within(row).getByRole("textbox", { name: "Link" })).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(within(row).getByText("Use a full link that starts with https://.")).toBeVisible();
      expect(screen.getByRole("button", { name: "Save routine" })).toBeDisabled();
    }
    click("Save routine");
    expect(routines.save).not.toHaveBeenCalled();

    type("Link", "https://youtu.be/abc", row);
    expect(within(row).queryByText(/^Use /)).not.toBeInTheDocument();
    click("Save routine");
    expect(routines.save).toHaveBeenCalledWith(
      expect.objectContaining({ stages: [{ exercises: [{ link: "https://youtu.be/abc" }] }] }),
    );
  });

  it("shows an error for a link longer than 300 characters and saves nothing", async () => {
    const routines = await routineLibrary();
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Arms");
    click("Add stage");
    const row = exercise("Stage 1", 1);
    const long = `https://x.com/${"a".repeat(301 - "https://x.com/".length)}`;
    expect(long).toHaveLength(301);
    type("Link", long, row);
    const input = within(row).getByRole("textbox", { name: "Link" });
    expect(input).toHaveValue(long);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(within(row).getByText("Use a full link that starts with https://.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save routine" })).toBeDisabled();
    click("Save routine");
    expect(routines.save).not.toHaveBeenCalled();

    type("Link", long.slice(0, 300), row);
    expect(within(row).queryByText(/^Use /)).not.toBeInTheDocument();
    click("Save routine");
    expect(routines.save).toHaveBeenCalledWith(
      expect.objectContaining({ stages: [{ exercises: [{ link: long.slice(0, 300) }] }] }),
    );
  });

  it("never shows a stored link that is not a safe https link", async () => {
    const routines = await routineLibrary([
      {
        name: "Old",
        createdAt: 1_000,
        stages: [{ exercises: [{ name: "Row", link: "javascript:alert(1)" }] }],
      },
    ]);
    setup({ routines });
    openRoutines();
    click(routineSummary("Old"));
    expect(screen.getByRole("table", { name: "Stage 1" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("edits a routine keeping its id and creation time", async () => {
    const routines = await routineLibrary([{ name: "Old", createdAt: 1_000 }]);
    let id = "";
    routines.subscribe(
      ([stored]) => {
        id = stored?.id ?? "";
      },
      () => undefined,
    )();
    setup({ routines });
    openRoutines();
    click("Edit \u2068Old\u2069");
    expect(screen.getByRole("heading", { level: 1, name: "Edit routine" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Routine name" })).toHaveValue("Old");
    type("Routine name", "New");
    click("Save changes");
    expect(routines.update).toHaveBeenCalledWith(
      expect.objectContaining({ id, name: "New", createdAt: 1_000 }),
    );
    expect(routines.save).not.toHaveBeenCalled();
    expect(items()).toHaveLength(1);
    expect(items()[0]).toHaveTextContent("New");
  });

  it("changes nothing when editing is cancelled", async () => {
    const routines = await routineLibrary([{ name: "Old", createdAt: 1_000 }]);
    setup({ routines });
    openRoutines();
    click("Edit \u2068Old\u2069");
    type("Routine name", "Something else");
    click("Cancel");
    expect(routines.update).not.toHaveBeenCalled();
    expect(items()[0]).toHaveTextContent("Old");
  });

  it("deletes a routine only after confirming", async () => {
    const routines = await routineLibrary([{ name: "Old", createdAt: 1_000 }]);
    setup({ routines });
    openRoutines();
    click("Delete \u2068Old\u2069");
    const dialog = screen.getByRole("alertdialog", { name: 'Delete "\u2068Old\u2069"?' });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(routines.remove).not.toHaveBeenCalled();
    expect(items()).toHaveLength(1);

    click("Delete \u2068Old\u2069");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    expect(routines.remove).toHaveBeenCalledOnce();
    expect(screen.getByText(/No routines yet/)).toBeInTheDocument();
  });

  it("does not wait for the server, and reports a refused save", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const routines = await routineLibrary();
    routines.save.mockImplementation(() => Promise.reject(refusal("permission-denied")));
    setup({ routines });
    openRoutines();
    click("New routine");
    type("Routine name", "Leg day");
    click("Save routine");
    expect(screen.getByRole("heading", { level: 1, name: "Routines" })).toBeInTheDocument();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("The server refused the change.");
    expect(consoleError).toHaveBeenCalledWith("Saving a routine failed:", "permission-denied");
    consoleError.mockRestore();
  });

  it("says a routine edited here was deleted on another device", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const routines = await routineLibrary([{ name: "Old", createdAt: 1_000 }]);
    routines.update.mockImplementation(() => Promise.reject(refusal("not-found")));
    setup({ routines });
    openRoutines();
    click("Edit \u2068Old\u2069");
    type("Routine name", "New");
    click("Save changes");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "That routine no longer exists: it was deleted on another device.",
    );
    consoleError.mockRestore();
  });

  describe("viewed as tables", () => {
    const push = {
      name: "Push",
      notes: "Warm up first\nThen stretch",
      createdAt: 1_000,
      stages: [
        {
          exercises: [
            {
              name: "Press banca",
              repsMin: 8,
              repsMax: 10,
              restSeconds: 90,
              weight: 62.5,
              weightUnit: "kg" as const,
              notes: "Slow on the way down",
            },
            { name: "Fondos", repsMin: 12 },
          ],
        },
        {
          name: "Core",
          notes: "Finish strong\nNo rest",
          exercises: [{ name: "Plank" }, { restSeconds: 60 }],
        },
        { name: "Stretch", notes: "Five minutes", exercises: [] },
      ],
    };
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    const headers = (table: HTMLElement) =>
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent);
    const idOf = (routines: RoutineLibrary) => {
      let id = "";
      routines.subscribe(
        ([stored]) => {
          id = stored?.id ?? "";
        },
        () => undefined,
      )();
      return id;
    };

    it("opens from the list with the routine's notes and a table per stage", async () => {
      setup({ routines: await routineLibrary([push]) });
      openRoutines();
      click(routineSummary("Push"));

      expect(screen.getByRole("heading", { level: 1, name: "Push" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(screen.getByText(/^Warm up first/).textContent).toBe("Warm up first\nThen stretch");
      expect(screen.getAllByRole("table")).toHaveLength(2);

      expect(screen.getByRole("heading", { level: 2, name: "Stage 1" })).toBeInTheDocument();
      const first = screen.getByRole("table", { name: "Stage 1" });
      expect(headers(first)).toEqual(["Exercise", "Reps", "Rest", "Weight"]);
      const [, bench, benchNotes, dips] = within(first).getAllByRole("row");
      expect(cells(bench!)).toEqual(["Press banca", "8 - 10", "90''", "62.5 kg"]);
      expect(cells(benchNotes!)).toEqual(["Slow on the way down"]);
      expect(within(benchNotes!).getByRole("cell")).toHaveAttribute("colspan", "4");
      expect(cells(dips!)).toEqual(["Fondos", "12", "—", "—"]);

      const core = screen.getByRole("table", { name: "Core" });
      expect(screen.getByText(/^Finish strong/).textContent).toBe("Finish strong\nNo rest");
      expect(headers(core)).toEqual(["Exercise", "Rest"]);
      const [, plank, last] = within(core).getAllByRole("row");
      expect(within(core).getAllByRole("row")).toHaveLength(3);
      expect(cells(plank!)).toEqual(["Plank", "—"]);
      expect(cells(last!)).toEqual(["—", "60''"]);

      expect(screen.getByRole("heading", { level: 2, name: "Stretch" })).toBeInTheDocument();
      expect(screen.queryByRole("table", { name: "Stretch" })).not.toBeInTheDocument();
      expect(screen.getByText("Five minutes")).toBeInTheDocument();

      click("Back");
      expect(screen.getByRole("heading", { level: 1, name: "Routines" })).toBeInTheDocument();
    });

    it("says when a routine has no stages", async () => {
      setup({ routines: await routineLibrary([{ name: "Old", createdAt: 1_000 }]) });
      openRoutines();
      click(routineSummary("Old"));
      expect(screen.getByRole("heading", { level: 1, name: "Old" })).toBeInTheDocument();
      expect(screen.getByText("No stages yet")).toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    });

    it("edits from the view and comes back to it, saved or cancelled", async () => {
      const routines = await routineLibrary([push]);
      setup({ routines });
      openRoutines();
      click(routineSummary("Push"));
      click("Edit \u2068Push\u2069");
      expect(screen.getByRole("heading", { level: 1, name: "Edit routine" })).toBeInTheDocument();
      type("Routine name", "Something else");
      click("Cancel");
      expect(screen.getByRole("heading", { level: 1, name: "Push" })).toBeInTheDocument();
      expect(routines.update).not.toHaveBeenCalled();

      click("Edit \u2068Push\u2069");
      type("Routine name", "Push day");
      click("Save changes");
      await settle();
      expect(routines.update).toHaveBeenCalledOnce();
      expect(screen.getByRole("heading", { level: 1, name: "Push day" })).toBeInTheDocument();
      expect(screen.getByRole("table", { name: "Stage 1" })).toBeInTheDocument();
    });

    it("deletes from the view only after confirming, then shows the list", async () => {
      const routines = await routineLibrary([push]);
      const id = idOf(routines);
      setup({ routines });
      openRoutines();
      click(routineSummary("Push"));
      click("Delete \u2068Push\u2069");
      const dialog = screen.getByRole("alertdialog", { name: 'Delete "\u2068Push\u2069"?' });
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(routines.remove).not.toHaveBeenCalled();
      expect(screen.getByRole("heading", { level: 1, name: "Push" })).toBeInTheDocument();

      click("Delete \u2068Push\u2069");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );
      expect(routines.remove).toHaveBeenCalledWith(id);
      expect(screen.getByRole("heading", { level: 1, name: "Routines" })).toBeInTheDocument();
      expect(screen.getByText(/No routines yet/)).toBeInTheDocument();
    });

    it("goes back to the list when the routine is deleted elsewhere", async () => {
      const routines = await routineLibrary([push]);
      const id = idOf(routines);
      setup({ routines });
      openRoutines();
      click(routineSummary("Push"));
      await act(() => routines.remove(id));
      expect(screen.getByRole("heading", { level: 1, name: "Routines" })).toBeInTheDocument();
      expect(screen.getByText(/No routines yet/)).toBeInTheDocument();
    });
  });

  it("reports a refused deletion", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const routines = await routineLibrary([{ name: "Old", createdAt: 1_000 }]);
    routines.remove.mockImplementation(() => Promise.reject(new Error("boom")));
    setup({ routines });
    openRoutines();
    click("Delete \u2068Old\u2069");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't delete that routine.");
    expect(consoleError).toHaveBeenCalledWith("Deleting a routine failed:", "no code");
    consoleError.mockRestore();
  });

  describe("exercise name suggestions (T5, S7)", () => {
    const suggestions = (input: HTMLElement) =>
      [
        ...(document.getElementById(input.getAttribute("list") ?? "")?.querySelectorAll("option") ??
          []),
      ].map((option) => option.getAttribute("value"));

    it("suggests the exercise names of the user's routines, once each, in the editor", async () => {
      const routines = await routineLibrary([
        {
          name: "Old",
          createdAt: 1_000,
          stages: [{ exercises: [{ name: "press  BANCA" }, { name: "Row" }] }],
        },
        { name: "New", createdAt: 2_000, stages: [{ exercises: [{ name: "Press banca" }] }] },
      ]);
      setup({ routines });
      openRoutines();
      click("New routine");
      click("Add stage");
      const name = within(exercise("Stage 1", 1)).getByRole("combobox", { name: "Exercise name" });
      expect(suggestions(name)).toEqual(["Press banca", "Row"]);
    });

    it("suggests nothing while the user has no exercise names", async () => {
      setup({ routines: await routineLibrary([{ name: "Old", createdAt: 1_000 }]) });
      openRoutines();
      click("New routine");
      click("Add stage");
      const name = within(exercise("Stage 1", 1)).getByRole("textbox", { name: "Exercise name" });
      expect(name).not.toHaveAttribute("list");
    });
  });

  describe("duplicating a routine (T6, S8)", () => {
    const push = {
      name: "Push",
      notes: "Warm up",
      createdAt: 1_000,
      receivedFrom: { uid: "ana", name: "Ana", email: "ana@example.com" },
      stages: [{ name: "Main", exercises: [{ name: "Bench press", repsMin: 8 }] }],
    };
    const openPush = async () => {
      const routines = await routineLibrary([push]);
      setup({ routines });
      openRoutines();
      click(routineSummary("Push"));
      click("Duplicate \u2068Push\u2069");
      return routines;
    };

    it("opens the editor on a copy as a new routine", async () => {
      await openPush();
      expect(screen.getByRole("heading", { level: 1, name: "New routine" })).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Routine name" })).toHaveValue("Push (copy)");
      expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("Warm up");
      expect(screen.getByRole("group", { name: "Main" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save routine" })).toBeEnabled();
    });

    it("saves the copy as a second routine of one's own, leaving the original unchanged", async () => {
      const routines = await openPush();
      click("Save routine");
      expect(routines.update).not.toHaveBeenCalled();
      expect(routines.save).toHaveBeenCalledTimes(1);
      const copy = routines.save.mock.calls[0]![0];
      expect(copy).toEqual({
        name: "Push (copy)",
        notes: "Warm up",
        createdAt: expect.any(Number) as number,
        stages: [{ name: "Main", exercises: [{ name: "Bench press", repsMin: 8 }] }],
      });
      await settle();
      expect(screen.getByRole("heading", { level: 1, name: "Routines" })).toBeInTheDocument();
      expect(items().map((item) => item.textContent)).toEqual(
        expect.arrayContaining([expect.stringContaining("Push (copy)")]),
      );
      expect(items()).toHaveLength(2);
      click(routineSummary("Push"));
      expect(screen.getByText(/Received from/)).toBeInTheDocument();
      expect(screen.getByText("Warm up")).toBeInTheDocument();
    });

    it("creates nothing when cancelled, back on the original", async () => {
      const routines = await openPush();
      click("Cancel");
      expect(routines.save).not.toHaveBeenCalled();
      expect(routines.update).not.toHaveBeenCalled();
      expect(screen.getByRole("heading", { level: 1, name: "Push" })).toBeInTheDocument();
      click("Back");
      expect(items()).toHaveLength(1);
    });
  });
});

describe("duplicating a routine in Spanish (T6, S8)", () => {
  it("names the copy '(copia)'", async () => {
    localStorage.clear();
    const routines = createFakeRoutineLibrary("test");
    await routines.save({ name: "Piernas", createdAt: 1, stages: [] });
    const timer = {
      clock: { now: () => 0 },
      cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
      voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
      soundStore: { get: () => null, set: vi.fn() },
      screenAwake: { acquire: vi.fn(), release: vi.fn() },
    };
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
        <App
          timer={timer}
          workouts={createFakeWorkoutLibrary("test")}
          history={createFakeHistoryLog("test")}
          routines={routines}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </I18nProvider>,
    );
    click("Perfil");
    click("Rutinas");
    click(routineSummary("Piernas"));
    click("Duplicar \u2068Piernas\u2069");
    expect(screen.getByRole("heading", { level: 1, name: "Nueva rutina" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nombre de la rutina" })).toHaveValue(
      "Piernas (copia)",
    );
  });
});

describe("adding from a contact QR", () => {
  const bob = {
    id: "bob",
    name: "Bob Stone",
    email: "Bob@Example.com",
    photoUrl: null,
  };
  const settle = () => act(() => Promise.resolve());
  const pending = (email: string) => ({ read: () => email, clear: vi.fn() });
  const savedContacts = () =>
    JSON.parse(localStorage.getItem("sportime.fakeContacts.alice") ?? "[]") as Contact[];

  beforeEach(async () => {
    localStorage.clear();
    await createFakeDirectoryListing(bob).list();
  });

  it("asks first, showing who it is, then adds them and opens Contacts", async () => {
    const pendingAdd = pending("bob@example.com");
    setup({ contacts: createFakeContactStore("alice"), pendingAdd });
    expect(screen.getByRole("heading", { name: "Add contact" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    await settle();
    expect(screen.getByText("Bob Stone")).toBeInTheDocument();
    expect(screen.getByText("bob@example.com")).toBeInTheDocument();
    expect(pendingAdd.clear).toHaveBeenCalled();
    expect(savedContacts()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Add contact" }));
    await settle();
    expect(screen.getByRole("heading", { name: "Contacts" })).toBeInTheDocument();
    expect(savedContacts().map(({ uid }) => uid)).toEqual(["bob"]);
    expect(screen.getByText("Bob Stone")).toBeInTheDocument();
  });

  it("adds nobody when cancelled", async () => {
    setup({ contacts: createFakeContactStore("alice"), pendingAdd: pending("bob@example.com") });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("heading", { name: "Add contact" })).not.toBeInTheDocument();
    expect(savedContacts()).toEqual([]);
  });

  it("says why someone cannot be added, and offers no Add", async () => {
    setup({ contacts: createFakeContactStore("alice"), pendingAdd: pending("carol@example.com") });
    await settle();
    expect(
      screen.getByText(
        "Nobody can be found by that email. Ask them to turn on “Let people find me by email” in their Profile.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add contact" })).not.toBeInTheDocument();
    expect(savedContacts()).toEqual([]);
  });

  it("says so when they are already a contact", async () => {
    const contacts = createFakeContactStore("alice");
    await contacts.add("bob@example.com");
    setup({ contacts, pendingAdd: pending("bob@example.com") });
    await settle();
    expect(screen.getByText("That person is already in your contacts.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add contact" })).not.toBeInTheDocument();
  });

  it("offers nothing without contacts", () => {
    setup({ pendingAdd: pending("bob@example.com") });
    expect(screen.queryByRole("heading", { name: "Add contact" })).not.toBeInTheDocument();
  });
});

describe("my contact QR", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const me = {
    id: "u1",
    name: "Ana Pérez",
    email: "Ana@Example.com",
    photoUrl: null,
  };
  const contactLink = `${window.location.origin}/?add=Ana%40Example.com`;
  const settle = () => act(() => Promise.resolve());
  /** Opens My contact QR and waits for its screen, which loads only when opened (S10). */
  const open = async (stores: Stores) => {
    setup({ contacts: createFakeContactStore(me.id), ownEmail: me.email, ...stores });
    click("Profile");
    click("My contact QR");
    await screen.findByRole("heading", { name: "My contact QR" });
    // Its effects may not have run yet when it first shows.
    await settle();
  };

  it("is offered only with contacts, the directory and my email", () => {
    const directory = createFakeDirectoryListing(me);
    setup({ directory, contacts: createFakeContactStore(me.id) });
    click("Profile");
    expect(screen.queryByRole("button", { name: "My contact QR" })).not.toBeInTheDocument();
    cleanup();
    setup({ directory, ownEmail: me.email });
    click("Profile");
    expect(screen.queryByRole("button", { name: "My contact QR" })).not.toBeInTheDocument();
    cleanup();
    setup({ contacts: createFakeContactStore(me.id), ownEmail: me.email });
    click("Profile");
    expect(screen.queryByRole("button", { name: "My contact QR" })).not.toBeInTheDocument();
  });

  it("shows a QR code with a link that adds me, when people can find me by email", async () => {
    await createFakeDirectoryListing(me).list();
    await open({ directory: createFakeDirectoryListing(me) });
    expect(screen.getByRole("heading", { name: "My contact QR" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("img", { name: `QR code: ${contactLink}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ana@Example.com Copy" })).toHaveTextContent(
      "Ana@Example.com",
    );
    click("Back");
    expect(screen.getByRole("heading", { name: "Profile" })).toBeInTheDocument();
  });

  it("explains why it is needed and offers to let people find me, then shows the code", async () => {
    const fake = createFakeDirectoryListing(me);
    const directory = { ...fake, list: vi.fn(() => fake.list()) };
    await open({ directory });
    expect(
      screen.getByText("To add you from your code, people need to be able to find you by email."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /^QR code/ })).not.toBeInTheDocument();
    expect(localStorage.getItem("sportime.fakeDirectory.ana@example.com")).toBeNull();

    click("Let people find me");
    await settle();
    expect(directory.list).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("img", { name: `QR code: ${contactLink}` })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Let people find me" })).not.toBeInTheDocument();
  });

  it("says so when letting people find me is refused, and shows no code", async () => {
    const fake = createFakeDirectoryListing(me);
    await open({ directory: { ...fake, list: () => Promise.reject(new Error("denied")) } });
    click("Let people find me");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't change whether people can find you by email.",
    );
    expect(screen.queryByRole("img", { name: /^QR code/ })).not.toBeInTheDocument();
  });

  it("shows no code while it is unknown whether people can find me", async () => {
    const fake = createFakeDirectoryListing(me);
    await open({ directory: { ...fake, subscribe: () => () => undefined } });
    expect(screen.queryByRole("img", { name: /^QR code/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Let people find me" })).not.toBeInTheDocument();
  });
});

describe("finding me by email", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const me = {
    id: "u1",
    name: "Ana Pérez",
    email: "Ana@Example.com",
    photoUrl: "https://lh3.googleusercontent.com/a/ana=s96-c",
  };
  /** A fake directory whose writes are spied on. */
  const directoryListing = () => {
    const fake = createFakeDirectoryListing(me);
    return { ...fake, list: vi.fn(() => fake.list()), unlist: vi.fn(() => fake.unlist()) };
  };
  const stored = () => localStorage.getItem("sportime.fakeDirectory.ana@example.com");
  const toggle = () => screen.getByRole("switch", { name: "Let people find me by email" });
  const settle = () => act(() => Promise.resolve());

  it("is not offered without a directory", () => {
    setup();
    click("Profile");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("is off by default, and on lists my Google name and photo, off removes them", async () => {
    const directory = directoryListing();
    setup({ directory });
    click("Profile");
    expect(toggle()).not.toBeChecked();
    expect(stored()).toBeNull();

    fireEvent.click(toggle());
    await settle();
    expect(directory.list).toHaveBeenCalledTimes(1);
    expect(toggle()).toBeChecked();
    expect(JSON.parse(stored() ?? "null")).toEqual({
      uid: "u1",
      name: "Ana Pérez",
      photo: "https://lh3.googleusercontent.com/a/ana=s96-c",
    });

    fireEvent.click(toggle());
    await settle();
    expect(directory.unlist).toHaveBeenCalledTimes(1);
    expect(toggle()).not.toBeChecked();
    expect(stored()).toBeNull();
  });

  it("shows on when my entry already exists", async () => {
    await createFakeDirectoryListing(me).list();
    setup({ directory: directoryListing() });
    click("Profile");
    expect(toggle()).toBeChecked();
  });

  it("waits, disabled, until the directory answers", () => {
    setup({ directory: { ...directoryListing(), subscribe: () => () => undefined } });
    click("Profile");
    expect(toggle()).toBeDisabled();
  });

  it("says when the change was refused, and stays as stored", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setup({
      directory: {
        ...directoryListing(),
        list: () => Promise.reject(refusal("permission-denied")),
      },
    });
    click("Profile");
    fireEvent.click(toggle());
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't change whether people can find you by email.",
    );
    expect(toggle()).not.toBeChecked();
    expect(stored()).toBeNull();
    consoleError.mockRestore();
  });

  it("says when it cannot tell whether I am listed", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setup({
      directory: {
        ...directoryListing(),
        subscribe(_onListed, onError) {
          onError(new Error("boom"));
          return () => undefined;
        },
      },
    });
    click("Profile");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't check whether people can find you by email.",
    );
    consoleError.mockRestore();
  });

  it("is labelled in Spanish", () => {
    const store = { get: () => "es", set: vi.fn() };
    render(
      <I18nProvider store={store} browserLanguages={["es"]}>
        <UpdateProvider updater={createAppUpdater(() => undefined)}>
          <App
            timer={{
              clock: { now: () => 0 },
              cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
              voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
              soundStore: { get: () => null, set: vi.fn() },
              screenAwake: { acquire: vi.fn(), release: vi.fn() },
            }}
            workouts={createFakeWorkoutLibrary("test")}
            history={createFakeHistoryLog("test")}
            directory={directoryListing()}
            deleteAccount={() => Promise.resolve()}
            deletionConfirmedByRedirect={() => Promise.resolve(false)}
          />
        </UpdateProvider>
      </I18nProvider>,
    );
    click("Perfil");
    expect(
      screen.getByRole("switch", { name: "Permitir que me encuentren por email" }),
    ).not.toBeChecked();
  });
});

describe("contacts", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Plain-text names are wrapped in first-strong isolates, so bidi controls stay inside. */
  const isolated = (name: string) => `\u2068${name}\u2069`;
  /** Someone who chose to be found by email, in the fake directory. */
  const listed = (id: string, name: string, email: string, photoUrl: string | null = null) =>
    createFakeDirectoryListing({ id, name, email, photoUrl }).list();
  /** Contacts already kept by the account "me", as the fake list stores them. */
  const keep = (contacts: Contact[]) => {
    localStorage.setItem("sportime.fakeContacts.me", JSON.stringify(contacts));
  };
  /** A fake list for the account "me" whose writes are spied on. */
  const contactList = () => {
    const fake = createFakeContactStore("me");
    return {
      ...fake,
      add: vi.fn((email: string) => fake.add(email)),
      remove: vi.fn((uid: string) => fake.remove(uid)),
    };
  };
  const openContacts = () => {
    click("Profile");
    click(/^Contacts\b/);
  };
  const MAX = CONTACT_LIMITS.contacts;
  /** The count shown on the Contacts screen. */
  const countOf = (total: number) => `${total} of ${MAX} contacts`;
  const anyCount = new RegExp(` of ${MAX} contacts$`);
  const emailInput = () => screen.getByRole("textbox", { name: "Contact's email" });
  const add = (email: string) => {
    fireEvent.change(emailInput(), { target: { value: email } });
    click("Add");
  };
  /** Lets the list answer, which may take several steps. */
  const settle = () =>
    act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        }),
    );
  const items = () =>
    within(screen.getByRole("list", { name: "Contacts" })).getAllByRole("listitem");
  /** The listed contact at `index`, by name. */
  const item = (index: number) => {
    const found = items()[index];
    if (!found) throw new Error(`No contact at ${index}`);
    return found;
  };
  const bob: Contact = {
    uid: "bob",
    name: "Bob Stone",
    photo: "https://lh3.googleusercontent.com/a/bob",
    email: "bob@example.com",
  };

  it("is not offered on Profile without a contact list", () => {
    setup();
    click("Profile");
    expect(screen.queryByRole("button", { name: /^Contacts\b/ })).not.toBeInTheDocument();
  });

  it("opens from Profile, says there are none yet, with the count out of the limit, and goes back", () => {
    setup({ contacts: contactList() });
    openContacts();
    expect(screen.getByRole("heading", { level: 1, name: "Contacts" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText(/No contacts yet/)).toHaveTextContent("Let people find me by email");
    expect(screen.getByText(countOf(0))).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Contacts" })).not.toBeInTheDocument();
    click("Back");
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
  });

  it("adds someone by email, disabled while adding, and clears the field", async () => {
    await listed("bob", "Bob Stone", "Bob@Example.com", bob.photo);
    const contacts = contactList();
    setup({ contacts });
    openContacts();
    add("  BOB@example.com ");
    expect(screen.getByRole("button", { name: "Adding…" })).toBeDisabled();
    expect(emailInput()).toBeDisabled();
    await settle();
    // An email field drops the spaces around its value; the list normalizes the rest.
    expect(contacts.add).toHaveBeenCalledExactlyOnceWith("BOB@example.com");
    expect(emailInput()).toHaveValue("");
    expect(emailInput()).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("Contact added.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
    expect(item(0)).toHaveTextContent("Bob Stone");
    expect(item(0)).toHaveTextContent("bob@example.com");
    expect(screen.getByText(countOf(1))).toBeInTheDocument();
  });

  it("does not add a blank email", () => {
    const contacts = contactList();
    setup({ contacts });
    openContacts();
    fireEvent.change(emailInput(), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    const form = emailInput().closest("form");
    if (!form) throw new Error("no form");
    fireEvent.submit(form);
    expect(contacts.add).not.toHaveBeenCalled();
  });

  describe("says why someone cannot be added, keeping the email and the list", () => {
    const cases: {
      kind: string;
      email: string;
      before?: () => Promise<void> | void;
      message: string;
    }[] = [
      {
        kind: "invalidEmail",
        email: "not-an-email",
        message: "Enter a full email address, like name@example.com.",
      },
      {
        kind: "notListed",
        email: "nobody@example.com",
        message:
          "Nobody can be found by that email. Ask them to turn on “Let people find me by email” in their Profile.",
      },
      {
        kind: "self",
        email: "me@example.com",
        before: () => listed("me", "Me", "me@example.com"),
        message: "That is your own email.",
      },
      {
        kind: "duplicate",
        email: "bob@example.com",
        before: async () => {
          await listed("bob", "Bob Stone", "bob@example.com");
          keep([bob]);
        },
        message: "That person is already in your contacts.",
      },
      {
        kind: "full",
        email: "bob@example.com",
        before: async () => {
          await listed("bob", "Bob Stone", "bob@example.com");
          keep(
            Array.from({ length: CONTACT_LIMITS.contacts }, (_, index) => ({
              uid: `u${index}`,
              name: `Person ${index}`,
              photo: "",
              email: `p${index}@example.com`,
            })),
          );
        },
        message: `You already have ${CONTACT_LIMITS.contacts} contacts. Remove one to add someone else.`,
      },
      {
        kind: "offline",
        email: "bob@example.com",
        before: async () => {
          await listed("bob", "Bob Stone", "bob@example.com");
          vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
        },
        message: "Adding a contact needs a connection. Try again when you are online.",
      },
    ];

    it.each(cases)("$kind", async ({ email, before, message }) => {
      await before?.();
      const stored = localStorage.getItem("sportime.fakeContacts.me");
      setup({ contacts: contactList() });
      openContacts();
      const count = screen.getByText(anyCount).textContent;
      add(email);
      await settle();
      expect(screen.getByRole("alert")).toHaveTextContent(message);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(emailInput()).toHaveValue(email);
      expect(emailInput()).toBeEnabled();
      expect(screen.getByText(anyCount)).toHaveTextContent(count ?? "");
      expect(localStorage.getItem("sportime.fakeContacts.me")).toBe(stored);
    });
  });

  it("clears the last refusal when trying again", async () => {
    await listed("bob", "Bob Stone", "bob@example.com");
    setup({ contacts: contactList() });
    openContacts();
    add("nobody@example.com");
    await settle();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    add("bob@example.com");
    await settle();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
  });

  it("never shows a raw error, such as one for an email the store cannot look up", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const contacts = contactList();
    contacts.add.mockImplementation(() =>
      Promise.reject(
        Object.assign(new Error("Invalid document reference: directory/__a@b__ is reserved"), {
          code: "invalid-argument",
        }),
      ),
    );
    setup({ contacts });
    openContacts();
    add("__a@b__");
    await settle();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/^We couldn't add that contact\. Try again\.$/);
    expect(alert).not.toHaveTextContent("__a@b__");
    expect(consoleError).toHaveBeenCalledWith("Adding a contact failed:", "invalid-argument");
    expect(emailInput()).toHaveValue("__a@b__");
    expect(emailInput()).toBeEnabled();
  });

  it("says so when an error without a code comes back", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const contacts = contactList();
    contacts.add.mockImplementation(() => Promise.reject(new Error("boom")));
    setup({ contacts });
    openContacts();
    add("bob@example.com");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^We couldn't add that contact\. Try again\.$/,
    );
    expect(consoleError).toHaveBeenCalledWith("Adding a contact failed:", "no code");
  });

  it("says so when the server later refuses a contact added on this device", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const contacts = contactList();
    contacts.add.mockImplementation(() =>
      Promise.resolve<AddedContact>({
        contact: bob,
        saved: Promise.reject(refusal("permission-denied")),
      }),
    );
    setup({ contacts });
    openContacts();
    add("bob@example.com");
    await settle();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(isolated("Bob Stone"));
    expect(alert).toHaveTextContent(
      "The server refused the change. Update the app; if it keeps happening, write to us.",
    );
    expect(consoleError).toHaveBeenCalledWith("Saving a contact failed:", "permission-denied");
  });

  describe("when the server later refuses the only add", () => {
    /** A list whose add's server answer the test settles by hand. */
    const heldSave = () => {
      let refuse: (error: unknown) => void = () => undefined;
      const saved = new Promise<void>((_resolve, reject) => {
        refuse = reject;
      });
      const contacts = contactList();
      contacts.add.mockImplementation(() => Promise.resolve<AddedContact>({ contact: bob, saved }));
      return { contacts, refuse: (error: unknown) => refuse(error) };
    };

    it("no longer says the contact was added", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { contacts, refuse } = heldSave();
      setup({ contacts });
      openContacts();
      add("bob@example.com");
      await settle();
      expect(screen.getByRole("status")).toHaveTextContent("Contact added.");
      refuse(refusal("permission-denied"));
      await settle();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.queryByText("Contact added.")).not.toBeInTheDocument();
      const alerts = screen.getAllByRole("alert");
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toHaveTextContent(isolated("Bob Stone"));
    });

    it("keeps a refusal that arrives after leaving Contacts, and shows it there once", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { contacts, refuse } = heldSave();
      setup({ contacts });
      openContacts();
      add("bob@example.com");
      await settle();
      click("Back");
      refuse(refusal("permission-denied"));
      await settle();
      expect(consoleError).toHaveBeenCalledWith("Saving a contact failed:", "permission-denied");
      click(/^Contacts\b/);
      const alerts = screen.getAllByRole("alert");
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toHaveTextContent(
        `We couldn't save ${isolated("Bob Stone")} on the server, so they are not in your list.`,
      );
      expect(alerts[0]).toHaveTextContent("The server refused the change.");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      // Seen once; leaving Contacts again lets it go.
      click("Back");
      click(/^Contacts\b/);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("when the server refuses an earlier add after a later one succeeded", () => {
    /** A list whose first add's server answer the test settles by hand. */
    const overlapping = () => {
      const fake = createFakeContactStore("me");
      let refuse: (error: unknown) => void = () => undefined;
      const firstSaved = new Promise<void>((_resolve, reject) => {
        refuse = reject;
      });
      let calls = 0;
      const contacts = {
        ...fake,
        add: vi.fn(async (email: string) => {
          const added = await fake.add(email);
          calls += 1;
          return calls === 1 ? { ...added, saved: firstSaved } : added;
        }),
      };
      return { fake, contacts, refuse: (error: unknown) => refuse(error) };
    };

    const addBothThenRefuseFirst = async () => {
      await listed("bob", "Bob Stone", "bob@example.com");
      await listed("carl", "", "carl@example.com");
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { contacts, refuse } = overlapping();
      setup({ contacts });
      openContacts();
      add("bob@example.com");
      await settle();
      add("carl@example.com");
      await settle();
      expect(screen.getByRole("status")).toHaveTextContent("Contact added.");
      refuse(refusal("permission-denied"));
      await settle();
      expect(consoleError).toHaveBeenCalledWith("Saving a contact failed:", "permission-denied");
    };

    it("names the contact, keeps the later success, and says it is still listed", async () => {
      await addBothThenRefuseFirst();
      // The later add's own feedback stays as it was.
      expect(screen.getByRole("status")).toHaveTextContent("Contact added.");
      const alerts = screen.getAllByRole("alert");
      expect(alerts).toHaveLength(1);
      const [alert] = alerts;
      expect(alert).toHaveTextContent(
        `We couldn't save ${isolated("Bob Stone")} on the server; they still show in your list for now.`,
      );
      expect(alert).toHaveTextContent("The server refused the change.");
      expect(alert).not.toHaveTextContent("carl@example.com");
      expect(items()).toHaveLength(2);
      expect(screen.getByText(countOf(2))).toBeInTheDocument();
    });

    it("names a contact without a name by email, and says when it is no longer listed", async () => {
      await listed("bob", "Bob Stone", "bob@example.com");
      await listed("carl", "", "carl@example.com");
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { fake, contacts, refuse } = overlapping();
      setup({ contacts });
      openContacts();
      add("carl@example.com");
      await settle();
      add("bob@example.com");
      await settle();
      // The store drops the refused write, as Firestore does.
      await act(() => fake.remove("carl"));
      refuse(refusal("permission-denied"));
      await settle();
      expect(consoleError).toHaveBeenCalledWith("Saving a contact failed:", "permission-denied");
      expect(screen.getByRole("status")).toHaveTextContent("Contact added.");
      expect(screen.getByRole("alert")).toHaveTextContent(
        `We couldn't save ${isolated("carl@example.com")} on the server, so they are not in your list.`,
      );
      expect(items()).toHaveLength(1);
      expect(item(0)).toHaveTextContent("Bob Stone");
    });

    it("keeps the refusal shown when another add starts", async () => {
      await addBothThenRefuseFirst();
      add("nobody@example.com");
      await settle();
      const alerts = screen.getAllByRole("alert").map((alert) => alert.textContent);
      expect(alerts).toHaveLength(2);
      expect(alerts.some((text) => text?.includes(isolated("Bob Stone")))).toBe(true);
      expect(alerts.some((text) => text?.startsWith("Nobody can be found"))).toBe(true);
    });
  });

  it("lists contacts by name, with the Google photo or else the initial", () => {
    keep([
      { uid: "z", name: "Zoe", photo: "", email: "zoe@example.com" },
      bob,
      { uid: "c", name: "", photo: "", email: "carl@example.com" },
      { uid: "a", name: "ana", photo: "https://evil.example.com/a.png", email: "ana@example.com" },
    ]);
    setup({ contacts: contactList() });
    openContacts();
    expect(items()).toHaveLength(4);
    const [ana, bobItem, carl, zoe] = [item(0), item(1), item(2), item(3)];
    expect(ana).toHaveTextContent(/^Aana\s*ana@example\.com/);
    expect(ana.querySelector("img")).toBeNull();
    expect(bobItem.querySelector("img")).toHaveAttribute("src", bob.photo);
    expect(bobItem.querySelector("img")).toHaveAttribute("alt", "");
    expect(bobItem.querySelector("img")).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(bobItem).toHaveTextContent("Bob Stone");
    // Without a name, the email stands for it, once.
    expect(carl.querySelector("img")).toBeNull();
    expect(carl).toHaveTextContent(/^Ccarl@example\.com/);
    expect(carl.textContent?.match(/carl@example\.com/g)).toHaveLength(1);
    expect(zoe).toHaveTextContent(/^ZZoe\s*zoe@example\.com/);
    expect(screen.getByText(countOf(4))).toBeInTheDocument();
  });

  it("shows the initial when the photo does not load", () => {
    keep([bob]);
    setup({ contacts: contactList() });
    openContacts();
    const image = item(0).querySelector("img");
    if (!image) throw new Error("no photo");
    fireEvent.error(image);
    expect(item(0).querySelector("img")).toBeNull();
    expect(item(0)).toHaveTextContent(/^BBob Stone/);
  });

  it("keeps names as isolated text, so bidi controls and markup cannot change what is around them", () => {
    const tricky = "\u202Egnp.exe <b>x</b>";
    keep([{ uid: "t", name: tricky, photo: "", email: "t@example.com" }]);
    setup({ contacts: contactList() });
    openContacts();
    const isolates = item(0).querySelectorAll("bdi");
    expect([...isolates].map((node) => node.textContent)).toEqual([tricky, "t@example.com"]);
    expect(item(0).querySelector("b")).toBeNull();
    // The initial skips what is not a letter.
    expect(item(0)).toHaveTextContent(/^G/);
    expect(
      screen.getByRole("button", { name: `Remove ${isolated(tricky.replace("\u202E", ""))}` }),
    ).toBeInTheDocument();
  });

  it("removes a contact only after confirming", async () => {
    keep([bob]);
    const contacts = contactList();
    setup({ contacts });
    openContacts();
    click(`Remove ${isolated("Bob Stone")}`);
    const dialog = screen.getByRole("alertdialog", {
      name: `Remove ${isolated("Bob Stone")} from your contacts?`,
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(contacts.remove).not.toHaveBeenCalled();
    expect(items()).toHaveLength(1);

    click(`Remove ${isolated("Bob Stone")}`);
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" }),
    );
    await settle();
    expect(contacts.remove).toHaveBeenCalledExactlyOnceWith("bob");
    expect(screen.getByText(/No contacts yet/)).toBeInTheDocument();
    expect(screen.getByText(countOf(0))).toBeInTheDocument();
  });

  it("names a contact without a name by their email when removing", () => {
    keep([{ uid: "c", name: "", photo: "", email: "carl@example.com" }]);
    setup({ contacts: contactList() });
    openContacts();
    expect(
      screen.getByRole("button", { name: `Remove ${isolated("carl@example.com")}` }),
    ).toBeInTheDocument();
  });

  it("reports a refused removal", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    keep([bob]);
    const contacts = contactList();
    contacts.remove.mockImplementation(() => Promise.reject(new Error("boom")));
    setup({ contacts });
    openContacts();
    click(`Remove ${isolated("Bob Stone")}`);
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" }),
    );
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't remove that contact.");
    expect(consoleError).toHaveBeenCalledWith("Removing a contact failed:", "no code");
    // The store kept the contact, and the list shows it.
    expect(JSON.parse(localStorage.getItem("sportime.fakeContacts.me") ?? "[]")).toEqual([bob]);
    expect(items()).toHaveLength(1);
    expect(item(0)).toHaveTextContent("Bob Stone");
    expect(screen.getByText(countOf(1))).toBeInTheDocument();
    expect(screen.queryByText(/No contacts yet/)).not.toBeInTheDocument();
  });

  it("shows loading until the list answers", () => {
    setup({ contacts: { ...contactList(), subscribe: () => () => undefined } });
    openContacts();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(/No contacts yet/)).not.toBeInTheDocument();
    expect(screen.queryByText(anyCount)).not.toBeInTheDocument();
  });

  it("says when the contacts cannot be read, without calling them none", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    setup({
      contacts: {
        ...contactList(),
        subscribe(_onData, onError) {
          onError(new Error("boom"));
          return () => undefined;
        },
      },
    });
    openContacts();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your contacts.");
    expect(screen.queryByText(anyCount)).not.toBeInTheDocument();
    expect(screen.queryByText(/No contacts yet/)).not.toBeInTheDocument();
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
  });

  it("keeps showing what it had when a later read fails", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    keep([bob]);
    const fake = contactList();
    setup({
      contacts: {
        ...fake,
        subscribe(onData, onError) {
          const stop = fake.subscribe(onData, onError);
          onError(new Error("boom"));
          return stop;
        },
      },
    });
    openContacts();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your contacts.");
    expect(items()).toHaveLength(1);
    expect(screen.getByText(countOf(1))).toBeInTheDocument();
  });

  it("reads the contacts again when Contacts opens after a failed read, with the count on Profile", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    keep([bob]);
    const fake = contactList();
    let fail: (error: Error) => void = () => undefined;
    let reads = 0;
    setup({
      contacts: {
        ...fake,
        subscribe(onData, onError) {
          reads += 1;
          fail = onError;
          return fake.subscribe(onData, onError);
        },
      },
    });
    openContacts();
    expect(items()).toHaveLength(1);
    // The listener stops for good after an error, as Firestore's does.
    act(() => {
      fail(new Error("boom"));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your contacts.");
    expect(consoleError).toHaveBeenCalledWith("Loading contacts failed:", "no code");
    click("Back");
    expect(screen.getByRole("button", { name: /^Contacts\b/ })).toHaveAccessibleName("Contacts");
    const readsBefore = reads;
    click(/^Contacts\b/);
    expect(reads).toBe(readsBefore + 1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
    expect(screen.getByText(countOf(1))).toBeInTheDocument();
    click("Back");
    expect(screen.getByRole("button", { name: /^Contacts\b/ })).toHaveAccessibleName(
      "Contacts, 1 contact",
    );
    // A list that reads fine is not read again on every visit.
    click(/^Contacts\b/);
    expect(reads).toBe(readsBefore + 1);
  });

  it("shows loading, not the old failure, while the read again has not answered", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let answer: (contacts: Contact[]) => void = () => undefined;
    let fail: (error: Error) => void = () => undefined;
    // Answers later, as the server does.
    setup({
      contacts: {
        ...contactList(),
        subscribe(onData, onError) {
          answer = onData;
          fail = onError;
          return () => undefined;
        },
      },
    });
    openContacts();
    act(() => {
      fail(new Error("boom"));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your contacts.");
    click("Back");
    click(/^Contacts\b/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(anyCount)).not.toBeInTheDocument();
    click("Back");
    expect(screen.getByRole("button", { name: /^Contacts\b/ })).toHaveAccessibleName("Contacts");
    click(/^Contacts\b/);
    act(() => {
      answer([bob]);
    });
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
    expect(screen.getByText(countOf(1))).toBeInTheDocument();
    click("Back");
    expect(screen.getByRole("button", { name: /^Contacts\b/ })).toHaveAccessibleName(
      "Contacts, 1 contact",
    );
  });

  describe("count on the Profile menu", () => {
    const menuItem = () => screen.getByRole("button", { name: /^Contacts\b/ });

    it("shows how many contacts there are, and says so to screen readers", async () => {
      keep([bob, { uid: "c", name: "", photo: "", email: "carl@example.com" }]);
      await listed("zoe", "Zoe", "zoe@example.com");
      setup({ contacts: contactList() });
      click("Profile");
      expect(menuItem()).toHaveTextContent(/^Contacts · 2$/);
      expect(menuItem()).toHaveAccessibleName("Contacts, 2 contacts");
      click(/^Contacts\b/);
      add("zoe@example.com");
      await settle();
      click("Back");
      expect(menuItem()).toHaveTextContent(/^Contacts · 3$/);
      expect(menuItem()).toHaveAccessibleName("Contacts, 3 contacts");
    });

    it("names one contact in the singular", () => {
      keep([bob]);
      setup({ contacts: contactList() });
      click("Profile");
      expect(menuItem()).toHaveTextContent(/^Contacts · 1$/);
      expect(menuItem()).toHaveAccessibleName("Contacts, 1 contact");
    });

    it("shows no count while loading", () => {
      setup({ contacts: { ...contactList(), subscribe: () => () => undefined } });
      click("Profile");
      expect(menuItem()).toHaveTextContent(/^Contacts$/);
      expect(menuItem()).toHaveAccessibleName("Contacts");
    });

    it("shows no count when the list cannot be read", () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      setup({
        contacts: {
          ...contactList(),
          subscribe(_onData, onError) {
            onError(new Error("boom"));
            return () => undefined;
          },
        },
      });
      click("Profile");
      expect(menuItem()).toHaveTextContent(/^Contacts$/);
      expect(menuItem()).toHaveAccessibleName("Contacts");
    });
  });

  describe("the switch to be found by email", () => {
    const me = { id: "me", name: "Me", email: "me@example.com", photoUrl: null };
    const toggle = () => screen.getByRole("switch", { name: "Let people find me by email" });

    it("is at the top of the Contacts screen, saying that it lets others add me", () => {
      setup({ contacts: contactList(), directory: createFakeDirectoryListing(me) });
      openContacts();
      expect(toggle()).not.toBeChecked();
      expect(toggle()).toHaveAccessibleDescription(
        /^Turn it on so others can add you as a contact and send you routines\. Anyone signed in/,
      );
      // Before the add form.
      expect(
        toggle().compareDocumentPosition(emailInput()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("is the same setting as on Profile", async () => {
      setup({ contacts: contactList(), directory: createFakeDirectoryListing(me) });
      openContacts();
      fireEvent.click(toggle());
      await settle();
      expect(toggle()).toBeChecked();
      expect(localStorage.getItem("sportime.fakeDirectory.me@example.com")).not.toBeNull();
      click("Back");
      expect(toggle()).toBeChecked();
      // Profile keeps its own hint, without the one about contacts.
      expect(toggle()).toHaveAccessibleDescription(/^Anyone signed in/);
      fireEvent.click(toggle());
      await settle();
      click(/^Contacts\b/);
      expect(toggle()).not.toBeChecked();
      expect(localStorage.getItem("sportime.fakeDirectory.me@example.com")).toBeNull();
    });

    it("is not offered without a directory", () => {
      setup({ contacts: contactList() });
      openContacts();
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });
  });

  it("is in Spanish", async () => {
    const store = { get: () => "es", set: vi.fn() };
    render(
      <I18nProvider store={store} browserLanguages={["es"]}>
        <UpdateProvider updater={createAppUpdater(() => undefined)}>
          <App
            timer={{
              clock: { now: () => 0 },
              cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
              voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
              soundStore: { get: () => null, set: vi.fn() },
              screenAwake: { acquire: vi.fn(), release: vi.fn() },
            }}
            workouts={createFakeWorkoutLibrary("test")}
            history={createFakeHistoryLog("test")}
            contactStore={contactList()}
            deleteAccount={() => Promise.resolve()}
            deletionConfirmedByRedirect={() => Promise.resolve(false)}
          />
        </UpdateProvider>
      </I18nProvider>,
    );
    click("Perfil");
    const menuItem = screen.getByRole("button", { name: /^Contactos\b/ });
    expect(menuItem).toHaveTextContent(/^Contactos · 0$/);
    expect(menuItem).toHaveAccessibleName("Contactos, 0 contactos");
    fireEvent.click(menuItem);
    expect(screen.getByRole("heading", { level: 1, name: "Contactos" })).toBeInTheDocument();
    expect(screen.getByText(`0 de ${CONTACT_LIMITS.contacts} contactos`)).toBeInTheDocument();
    expect(screen.getByText(/Todavía no tienes contactos/)).toHaveTextContent(
      "Permitir que me encuentren por email",
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Email del contacto" }), {
      target: { value: "nadie@example.com" },
    });
    click("Agregar");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Nadie se puede encontrar con ese email. Pídele que active «Permitir que me encuentren por email» en su Perfil.",
    );
  });
});

describe("sharing a routine (T25, S12, S7)", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const isolated = (name: string) => `\u2068${name}\u2069`;
  const me = { id: "me", name: "Me", email: "me@example.com", photoUrl: null };
  const ana: Contact = { uid: "ana", name: "Ana", photo: "", email: "ana@example.com" };
  const bob: Contact = {
    uid: "bob",
    name: "Bob Stone",
    photo: "https://lh3.googleusercontent.com/a/bob=s96-c",
    email: "bob@example.com",
  };
  const keep = (contacts: Contact[]) => {
    localStorage.setItem("sportime.fakeContacts.me", JSON.stringify(contacts));
    // They still let people find them by email, so copies may reach them (T29 W1).
    for (const { uid, name, photo, email } of contacts) {
      localStorage.setItem(`sportime.fakeDirectory.${email}`, JSON.stringify({ uid, name, photo }));
    }
  };
  const legs = {
    name: "Legs",
    createdAt: 1_000,
    stages: [{ name: "A", exercises: [{ name: "Squat", repsMin: 8, repsMax: 10 }] }],
  };
  const routinesWith = async (routine: RoutineDraft = legs) => {
    const library = createFakeRoutineLibrary("test");
    await library.save(routine);
    return library;
  };
  const settle = () =>
    act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        }),
    );
  const openLegs = async (name = "Legs") => {
    click("Profile");
    click("Routines");
    click(routineSummary(name));
    await settle();
  };
  const recipients = () => screen.getByRole("group", { name: "Choose who gets a copy" });
  const choose = (name: string) => {
    fireEvent.click(within(recipients()).getByRole("checkbox", { name: isolated(name) }));
  };

  it("keeps names with a stray isolate end from reordering the question (L64 B1)", async () => {
    keep([{ ...ana, name: "Ana\u2069\u202e" }]);
    setup({
      routines: await routinesWith({ ...legs, name: "Legs\u2069\u202e" }),
      contacts: createFakeContactStore("me"),
      sharing: createFakeRoutineSharing(me),
    });
    click("Profile");
    click("Routines");
    fireEvent.click(
      within(screen.getByRole("list", { name: "Routines" })).getAllByRole("button")[0]!,
    );
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Share / }));
    await settle();
    fireEvent.click(within(recipients()).getByRole("checkbox"));
    click("Continue");
    const question = document.activeElement!;
    expect(question.tagName).toBe("H2");
    const outside = (question.textContent ?? "").replace(
      /\u2068[^\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]*\u2069/gu,
      "",
    );
    expect(outside).not.toMatch(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u);
    expect(question.textContent).toBe(`Send "${isolated("Legs")}" to ${isolated("Ana")}?`);
  });

  it("is offered in a routine's view only where sharing and contacts are", async () => {
    setup({ routines: await routinesWith(), contacts: createFakeContactStore("me") });
    await openLegs();
    expect(
      screen.queryByRole("button", { name: "Share \u2068Legs\u2069" }),
    ).not.toBeInTheDocument();
  });

  it("picks contacts with their photo or initial, confirms and sends each a copy", async () => {
    keep([bob, ana]);
    setup({
      routines: await routinesWith(),
      contacts: createFakeContactStore("me"),
      sharing: createFakeRoutineSharing(me),
    });
    await openLegs();
    click("Share \u2068Legs\u2069");
    await settle();

    expect(screen.getByRole("heading", { level: 1, name: "Share routine" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    const items = within(recipients()).getAllByRole("listitem");
    expect(items.map((item) => item.querySelector("bdi")?.textContent)).toEqual([
      "Ana",
      "Bob Stone",
    ]);
    expect(within(items[0]!).getByText("A")).toHaveAttribute("aria-hidden", "true");
    expect(items[1]!.querySelector("img")).toHaveAttribute("src", bob.photo);
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    choose("Ana");
    choose("Bob Stone");
    click("Continue");
    const question = screen.getByRole("heading", {
      name: `Send "${isolated("Legs")}" to ${isolated("Ana")} and ${isolated("Bob Stone")}?`,
    });
    expect(question).toHaveFocus();
    expect(screen.getByText(/with your Google name, photo and email/)).toBeInTheDocument();

    click("Send");
    await settle();
    const result = screen.getByRole("heading", { name: "Result" });
    expect(result).toHaveFocus();
    const deliveries = within(screen.getByRole("list", { name: "Result" })).getAllByRole(
      "listitem",
    );
    expect(deliveries.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Sent."),
      expect.stringContaining("Sent."),
    ]);
    expect(Object.values(fakeInboxOf("ana"))).toEqual([
      expect.objectContaining({ fromUid: "me", fromEmail: "me@example.com", name: "Legs" }),
    ]);
    expect(Object.values(fakeInboxOf("bob"))).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    click("Done");
    expect(screen.getByRole("heading", { level: 1, name: "Legs" })).toBeInTheDocument();
  });

  it("goes back from the question to the picked contacts, keeping them picked", async () => {
    keep([ana]);
    setup({
      routines: await routinesWith(),
      contacts: createFakeContactStore("me"),
      sharing: createFakeRoutineSharing(me),
    });
    await openLegs();
    click("Share \u2068Legs\u2069");
    await settle();
    choose("Ana");
    click("Continue");
    click("Cancel");
    expect(within(recipients()).getByRole("checkbox", { name: isolated("Ana") })).toBeChecked();
    expect(fakeInboxOf("ana")).toEqual({});
  });

  it("points to Contacts when there are none yet", async () => {
    setup({
      routines: await routinesWith(),
      contacts: createFakeContactStore("me"),
      sharing: createFakeRoutineSharing(me),
    });
    await openLegs();
    click("Share \u2068Legs\u2069");
    await settle();
    expect(screen.getByText(/You have no contacts yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
    click("Go to Contacts");
    expect(screen.getByRole("heading", { level: 1, name: "Contacts" })).toBeInTheDocument();
  });

  it("refuses a routine the inbox rules refuse before sending anything, naming what to fix", async () => {
    keep([ana]);
    setup({
      routines: await routinesWith({
        ...legs,
        stages: [{ name: "A", exercises: [{ name: "Video", link: "https://x_y.com" }] }],
      }),
      contacts: createFakeContactStore("me"),
      sharing: createFakeRoutineSharing(me),
    });
    await openLegs();
    click("Share \u2068Legs\u2069");
    await settle();
    choose("Ana");
    click("Continue");
    click("Send");
    await settle();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("This routine can't be shared yet:");
    expect(alert).toHaveTextContent(
      `Check the link of exercise "${isolated("Video")}" of stage 1:`,
    );
    expect(fakeInboxOf("ana")).toEqual({});
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("says sharing needs a connection, and sends nothing offline", async () => {
    keep([ana]);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    setup({
      routines: await routinesWith(),
      contacts: createFakeContactStore("me"),
      sharing: createFakeRoutineSharing(me),
    });
    await openLegs();
    click("Share \u2068Legs\u2069");
    await settle();
    choose("Ana");
    click("Continue");
    click("Send");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("You need a connection to share.");
    expect(fakeInboxOf("ana")).toEqual({});
  });

  describe("with each recipient's own result", () => {
    /** A sharing whose sends answer when the test says, with the given outcomes. */
    const scripted = (...rounds: Delivery["outcome"][][]) => {
      const answers: (() => void)[] = [];
      const prepare = vi.fn((_routine: RoutineDraft, contacts: readonly Contact[]) => {
        let round = 0;
        const send = vi.fn(
          () =>
            new Promise<Delivery[]>((resolve) => {
              const outcomes = rounds[round++] ?? [];
              answers.push(() => {
                resolve(
                  contacts.map((contact, index) => ({
                    contact,
                    outcome: outcomes[index] ?? "sent",
                  })),
                );
              });
            }),
        );
        return Promise.resolve({ kind: "ready" as const, share: { recipients: contacts, send } });
      });
      return {
        sharing: { prepare } satisfies RoutineSharing,
        prepare,
        /** Lets the oldest pending send answer. */
        answer: () => {
          answers.shift()?.();
        },
      };
    };
    const ben: Contact = { uid: "ben", name: "Ben", photo: "", email: "ben@example.com" };

    it("shows sent, refused and may-have-arrived, never a false failure, and retries", async () => {
      keep([ana, ben, bob]);
      const fake = scripted(["sent", "refused", "mayHaveArrived"], ["sent", "refused", "sent"]);
      setup({
        routines: await routinesWith(),
        contacts: createFakeContactStore("me"),
        sharing: fake.sharing,
      });
      await openLegs();
      click("Share \u2068Legs\u2069");
      await settle();
      choose("Ana");
      choose("Ben");
      choose("Bob Stone");
      click("Continue");
      click("Send");
      await settle();

      const send = screen.getByRole("button", { name: "Sending…" });
      expect(send).toBeDisabled();
      fireEvent.click(send);
      expect(fake.prepare).toHaveBeenCalledTimes(1);

      fake.answer();
      await settle();
      const results = () =>
        within(screen.getByRole("list", { name: "Result" }))
          .getAllByRole("listitem")
          .map((item) => item.textContent);
      expect(results()).toEqual([
        expect.stringMatching(/Ana.*Sent\.$/),
        expect.stringMatching(/Ben.*Not sent: the server refused it\./),
        expect.stringMatching(/Bob Stone.*It may have arrived: the answer was lost\./),
      ]);
      expect(screen.queryByText(/failed/i)).not.toBeInTheDocument();

      click("Try again");
      expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
      fake.answer();
      await settle();
      expect(results()).toEqual([
        expect.stringMatching(/Sent\.$/),
        expect.stringMatching(/Not sent: the server refused it\./),
        expect.stringMatching(/Sent\.$/),
      ]);
      // One confirmation, one set of copy ids: the retry reuses the same share.
      expect(fake.prepare).toHaveBeenCalledTimes(1);
    });
  });
});

describe("sharing a routine in Spanish", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("asks '¿Enviar \"Piernas\" a Beto y Ana?'", async () => {
    const isolated = (name: string) => `\u2068${name}\u2069`;
    localStorage.setItem(
      "sportime.fakeContacts.me",
      JSON.stringify([
        { uid: "ana", name: "Ana", photo: "", email: "ana@example.com" },
        { uid: "beto", name: "Beto", photo: "", email: "beto@example.com" },
      ]),
    );
    const routines = createFakeRoutineLibrary("test");
    await routines.save({ name: "Piernas", createdAt: 1, stages: [] });
    const timer = {
      clock: { now: () => 0 },
      cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
      voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
      soundStore: { get: () => null, set: vi.fn() },
      screenAwake: { acquire: vi.fn(), release: vi.fn() },
    };
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
        <App
          timer={timer}
          workouts={createFakeWorkoutLibrary("test")}
          history={createFakeHistoryLog("test")}
          routines={routines}
          contactStore={createFakeContactStore("me")}
          sharing={createFakeRoutineSharing({
            id: "me",
            name: "Yo",
            email: "me@example.com",
            photoUrl: null,
          })}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </I18nProvider>,
    );
    click("Perfil");
    click("Rutinas");
    click(routineSummary("Piernas"));
    click("Compartir \u2068Piernas\u2069");
    await act(() => Promise.resolve());
    const group = screen.getByRole("group", { name: "Elige quién recibe una copia" });
    fireEvent.click(within(group).getByRole("checkbox", { name: isolated("Beto") }));
    fireEvent.click(within(group).getByRole("checkbox", { name: isolated("Ana") }));
    click("Continuar");
    // In the order of the list, which is by name.
    expect(
      screen.getByRole("heading", {
        name: `¿Enviar "${isolated("Piernas")}" a ${isolated("Ana")} y ${isolated("Beto")}?`,
      }),
    ).toHaveFocus();
    expect(screen.getByRole("button", { name: "Enviar" })).toBeEnabled();
  });
});

describe("receiving routines from contacts (T26, S12)", () => {
  const sent = {
    fromUid: "alice",
    fromEmail: "alice@example.com",
    fromName: "Alice",
    name: "Piernas",
    stages: [{ name: "A", exercises: "Sentadilla\t8-10\t90\t\t\t" }],
    sentAt: 1_750_000_000_000,
  };
  const label = "Received from \u2068Alice\u2069 (\u2068alice@example.com\u2069)";
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("sportime.fakeInbox.test", JSON.stringify({ "copy-1": sent }));
  });

  const receivingInto = (routines: ReturnType<typeof createFakeRoutineLibrary>) =>
    createInboxReceiver({ inbox: createFakeInboxReader("test"), routines });

  it("saves each copy as the user's own routine, marked with who sent it, and empties the inbox", async () => {
    const routines = createFakeRoutineLibrary("test");
    setup({ routines, receiving: receivingInto(routines) });
    await settle();

    expect(fakeInboxOf("test")).toEqual({});
    click("Profile");
    click("Routines");
    const list = screen.getByRole("list", { name: "Routines" });
    expect(
      within(list).getByRole("button", { name: routineSummary("Piernas") }),
    ).toHaveAccessibleName(expect.stringContaining(label));
    click(routineSummary("Piernas"));
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "A" })).toHaveTextContent("Sentadilla");
  });

  it("receives nothing while the account is signing out, so nothing is written meanwhile", async () => {
    const routines = createFakeRoutineLibrary("test");
    setup({ routines, receiving: receivingInto(routines), signingOut: true });
    await settle();
    expect(Object.keys(fakeInboxOf("test"))).toEqual(["copy-1"]);
    expect(localStorage.getItem("sportime.fakeRoutines.test")).toBeNull();
  });

  it("stops while another tab signs out, and receives again afterwards", async () => {
    const routines = createFakeRoutineLibrary("test");
    const { setOtherTabs } = setup({ routines, receiving: receivingInto(routines) });
    await settle();
    expect(fakeInboxOf("test")).toEqual({});

    setOtherTabs("signingOut");
    localStorage.setItem("sportime.fakeInbox.test", JSON.stringify({ "copy-2": sent }));
    window.dispatchEvent(new StorageEvent("storage", { key: "sportime.fakeInbox.test" }));
    await settle();
    expect(Object.keys(fakeInboxOf("test"))).toEqual(["copy-2"]);

    setOtherTabs("idle");
    await settle();
    expect(fakeInboxOf("test")).toEqual({});
  });
});

describe("new received routines (T27, S7)", () => {
  const alice = { uid: "alice", name: "Alice", email: "alice@example.com" };
  const received = (id: string, name: string): Routine => ({
    id,
    name,
    createdAt: 1_750_000_000_000,
    stages: [{ name: "A", exercises: [{ name: "Squat", repsMin: 8 }] }],
    receivedFrom: alice,
  });
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  const routinesMenu = () => screen.getByRole("button", { name: /^Routines\b/ });
  const list = () => screen.getByRole("list", { name: "Routines" });

  beforeEach(() => {
    localStorage.clear();
  });

  const library = async () => {
    const routines = createFakeRoutineLibrary("test");
    await routines.save({ name: "Mine", createdAt: 1, stages: [] });
    await routines.receive(received("r1", "Piernas"));
    await routines.receive(received("r2", "Brazos"));
    return routines;
  };

  it("counts received routines not yet seen on the Profile menu, said in its name", async () => {
    setup({ routines: await library(), seenRoutines: createLocalStorageSeenRoutines("test") });
    click("Profile");
    expect(routinesMenu()).toHaveTextContent(/^Routines · 2 new$/);
    expect(routinesMenu()).toHaveAccessibleName("Routines, 2 new routines");
  });

  it("marks them New in the list, in their accessible names, and never one's own", async () => {
    setup({ routines: await library(), seenRoutines: createLocalStorageSeenRoutines("test") });
    click("Profile");
    click(/^Routines\b/);
    await settle();
    const piernas = within(list()).getByRole("button", {
      name: routineSummary("Piernas", { isNew: true }),
    });
    expect(piernas).toHaveTextContent("New");
    expect(
      within(list()).getByRole("button", { name: routineSummary("Brazos", { isNew: true }) }),
    ).toHaveTextContent("New");
    const mine = within(list()).getByRole("button", { name: routineSummary("Mine") });
    expect(mine).not.toHaveTextContent("New");
  });

  it("keeps the marks while the routines are open, and drops them once Routines is left", async () => {
    const seenRoutines = createLocalStorageSeenRoutines("test");
    setup({ routines: await library(), seenRoutines });
    click("Profile");
    click(/^Routines\b/);
    await settle();
    // Seen now, on this device.
    expect([...seenRoutines.load()].sort()).toEqual(["r1", "r2"]);

    click(routineSummary("Piernas", { isNew: true }));
    await settle();
    click("Back");
    await settle();
    expect(
      within(list()).getByRole("button", { name: routineSummary("Brazos", { isNew: true }) }),
    ).toBeInTheDocument();

    click("Back");
    expect(routinesMenu()).toHaveTextContent(/^Routines$/);
    expect(routinesMenu()).toHaveAccessibleName("Routines");
    click("Routines");
    await settle();
    expect(
      within(list()).getByRole("button", { name: routineSummary("Brazos") }),
    ).not.toHaveTextContent("New");
  });

  it("remembers what was seen on this device, per account, after the app starts again", async () => {
    const routines = await library();
    setup({ routines, seenRoutines: createLocalStorageSeenRoutines("test") });
    click("Profile");
    click(/^Routines\b/);
    await settle();
    cleanup();

    await routines.receive(received("r3", "Core"));
    setup({ routines, seenRoutines: createLocalStorageSeenRoutines("test") });
    click("Profile");
    expect(routinesMenu()).toHaveTextContent(/^Routines · 1 new$/);
    expect(routinesMenu()).toHaveAccessibleName("Routines, 1 new routine");
    cleanup();

    setup({ routines, seenRoutines: createLocalStorageSeenRoutines("someone-else") });
    click("Profile");
    expect(routinesMenu()).toHaveTextContent(/^Routines · 3 new$/);
  });

  it("marks a routine received while the list is open, and counts it when it arrives elsewhere", async () => {
    const routines = await library();
    setup({ routines, seenRoutines: createLocalStorageSeenRoutines("test") });
    click("Profile");
    click(/^Routines\b/);
    await settle();
    await act(() => routines.receive(received("r3", "Core")));
    await settle();
    expect(
      within(list()).getByRole("button", { name: routineSummary("Core", { isNew: true }) }),
    ).toBeInTheDocument();
    click("Back");
    expect(routinesMenu()).toHaveTextContent(/^Routines$/);

    await act(() => routines.receive(received("r4", "Pecho")));
    expect(routinesMenu()).toHaveTextContent(/^Routines · 1 new$/);
  });

  it("shows nothing new without a place to keep what was seen", async () => {
    setup({ routines: await library() });
    click("Profile");
    expect(routinesMenu()).toHaveTextContent(/^Routines$/);
    click("Routines");
    await settle();
    expect(
      within(list()).getByRole("button", { name: routineSummary("Piernas") }),
    ).not.toHaveTextContent("New");
  });

  it("is translated", async () => {
    const store = { get: () => "es" as const, set: vi.fn() };
    const routines = await library();
    render(
      <I18nProvider store={store} browserLanguages={["es"]}>
        <UpdateProvider updater={createAppUpdater(() => undefined)}>
          <App
            timer={{
              clock: { now: () => 0 },
              cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
              voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
              soundStore: { get: () => null, set: vi.fn() },
              screenAwake: { acquire: vi.fn(), release: vi.fn() },
            }}
            workouts={createFakeWorkoutLibrary("test")}
            history={createFakeHistoryLog("test")}
            routines={routines}
            seenRoutines={createLocalStorageSeenRoutines("test")}
            deleteAccount={() => Promise.resolve()}
            deletionConfirmedByRedirect={() => Promise.resolve(false)}
          />
        </UpdateProvider>
      </I18nProvider>,
    );
    click("Perfil");
    const menu = screen.getByRole("button", { name: /^Rutinas\b/ });
    expect(menu).toHaveTextContent(/^Rutinas · 2 nuevas$/);
    expect(menu).toHaveAccessibleName("Rutinas, 2 rutinas nuevas");
    fireEvent.click(menu);
    await settle();
    expect(
      screen.getByRole("button", { name: routineSummary("Piernas", { isNew: true }) }),
    ).toHaveTextContent("Nueva");
  });
});

describe("blocking a sender (T27, S7)", () => {
  const alice = { uid: "alice", name: "Alice", email: "alice@example.com" };
  const received = (sender = alice): Routine => ({
    id: "r1",
    name: "Piernas",
    createdAt: 1_750_000_000_000,
    stages: [{ name: "A", exercises: [{ name: "Squat", repsMin: 8 }] }],
    receivedFrom: sender,
  });
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  const blockLabel = "Block \u2068Alice\u2069 (\u2068alice@example.com\u2069)";

  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const openReceived = async (sender = alice) => {
    const routines = createFakeRoutineLibrary("me");
    await routines.save({ name: "Mine", createdAt: 1, stages: [] });
    await routines.receive(received(sender));
    const blocked = createFakeBlockedSenders("me");
    const spied = {
      ...blocked,
      block: vi.fn((sender: BlockedSender) => blocked.block(sender)),
      unblock: vi.fn((uid: string) => blocked.unblock(uid)),
    };
    setup({ routines, blocked: spied, contacts: createFakeContactStore("me") });
    click("Profile");
    click("Routines");
    click(routineSummary("Piernas"));
    await settle();
    return { routines, blocked: spied };
  };

  it("is offered on a received routine, naming the sender, and never on one's own", async () => {
    await openReceived();
    expect(screen.getByRole("button", { name: blockLabel })).toHaveTextContent(blockLabel);
    click("Back");
    click(routineSummary("Mine"));
    expect(screen.queryByRole("button", { name: /^Block/ })).not.toBeInTheDocument();
  });

  it("names a sender without a name by their email", async () => {
    await openReceived({ ...alice, name: "" });
    expect(
      screen.getByRole("button", { name: "Block \u2068alice@example.com\u2069" }),
    ).toBeInTheDocument();
  });

  it("asks first, saying they won't send routines and received ones stay; Cancel blocks nothing", async () => {
    const { blocked } = await openReceived();
    click(blockLabel);
    const dialog = screen.getByRole("alertdialog", { name: `${blockLabel}?` });
    expect(dialog).toHaveAccessibleDescription(
      "They won't be able to send you routines. The routines you already received stay. You can unblock them from Contacts.",
    );
    click("Cancel");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(blocked.block).not.toHaveBeenCalled();
    expect(fakeBlockedOf("me")).toEqual([]);
  });

  it("blocks by uid with the name and email shown, and keeps the received routine", async () => {
    const { blocked } = await openReceived();
    click(blockLabel);
    click("Block");
    await settle();
    expect(blocked.block).toHaveBeenCalledWith(alice);
    expect(fakeBlockedOf("me")).toEqual([alice]);
    expect(screen.queryByRole("button", { name: blockLabel })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "You blocked \u2068Alice\u2069 (\u2068alice@example.com\u2069): they can't send you routines.",
      ),
    ).toBeInTheDocument();
    // The routine stays.
    expect(screen.getByRole("heading", { level: 1, name: "Piernas" })).toBeInTheDocument();
    click("Back");
    expect(screen.getByRole("button", { name: routineSummary("Piernas") })).toBeInTheDocument();
  });

  it("says so when the block is refused", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { blocked } = await openReceived();
    blocked.block.mockImplementation(() => Promise.reject(refusal("permission-denied")));
    click(blockLabel);
    click("Block");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't block that person. Try again.",
    );
  });

  it("shows a late block refusal only on that sender's routines, never on another's (L69 A4)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { routines, blocked } = await openReceived();
    await routines.receive({
      ...received({ uid: "carol", name: "Carol", email: "carol@example.com" }),
      id: "r2",
      name: "Brazos",
    });
    let refuse!: () => void;
    blocked.block.mockImplementation(
      () =>
        new Promise<void>((_resolve, reject) => {
          refuse = () => {
            reject(refusal("permission-denied"));
          };
        }),
    );
    click(blockLabel);
    click("Block");
    click("Back");
    click(routineSummary("Brazos"));
    await act(async () => {
      refuse();
      await Promise.resolve();
    });
    await settle();
    expect(screen.getByRole("heading", { level: 1, name: "Brazos" })).toBeInTheDocument();
    expect(screen.queryByText("We couldn't block that person. Try again.")).not.toBeInTheDocument();

    click("Back");
    click(routineSummary("Piernas"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't block that person. Try again.",
    );
  });

  it("lists who is blocked from Contacts, isolated, and unblocks them", async () => {
    localStorage.setItem(
      "sportime.fakeBlocked.me",
      JSON.stringify({
        alice: { name: "Alice", email: "alice@example.com" },
        mal: { name: "Mal\u2069\u202e", email: "mal@example.com" },
        nameless: { name: "", email: "zed@example.com" },
      }),
    );
    const blocked = createFakeBlockedSenders("me");
    const spied = { ...blocked, unblock: vi.fn((uid: string) => blocked.unblock(uid)) };
    setup({ blocked: spied, contacts: createFakeContactStore("me") });
    click("Profile");
    click(/^Contacts\b/);
    click("Blocked");
    expect(screen.getByRole("heading", { level: 1, name: "Blocked" })).toBeInTheDocument();
    const items = within(screen.getByRole("list", { name: "Blocked" })).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    const [first] = items;
    expect(first!.querySelector("bdi")).toHaveTextContent("Alice");
    expect(first).toHaveTextContent("alice@example.com");
    // A name holding bidi controls is shown inside <bdi>, and named with them removed.
    expect(screen.getByText("Mal\u2069\u202e").tagName).toBe("BDI");
    expect(screen.getByRole("button", { name: "Unblock \u2068Mal\u2069" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Unblock \u2068zed@example.com\u2069" }),
    ).toBeInTheDocument();

    click("Unblock \u2068Alice\u2069");
    await settle();
    expect(spied.unblock).toHaveBeenCalledWith("alice");
    expect(fakeBlockedOf("me").map(({ uid }) => uid)).toEqual(["mal", "nameless"]);
    expect(
      screen.queryByRole("button", { name: "Unblock \u2068Alice\u2069" }),
    ).not.toBeInTheDocument();

    click("Back");
    expect(screen.getByRole("heading", { level: 1, name: "Contacts" })).toBeInTheDocument();
  });

  it("says when nobody is blocked", () => {
    setup({ blocked: createFakeBlockedSenders("me"), contacts: createFakeContactStore("me") });
    click("Profile");
    click(/^Contacts\b/);
    click("Blocked");
    expect(
      screen.getByText(
        "You haven't blocked anyone. You can block someone from a routine they sent you.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Blocked" })).not.toBeInTheDocument();
  });

  it("says when unblocking is refused", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    localStorage.setItem(
      "sportime.fakeBlocked.me",
      JSON.stringify({ alice: { name: "Alice", email: "alice@example.com" } }),
    );
    const blocked = createFakeBlockedSenders("me");
    setup({
      blocked: { ...blocked, unblock: () => Promise.reject(refusal("permission-denied")) },
      contacts: createFakeContactStore("me"),
    });
    click("Profile");
    click(/^Contacts\b/);
    click("Blocked");
    click("Unblock \u2068Alice\u2069");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't unblock that person.");
  });

  it("offers no blocked list without a place to keep it", () => {
    setup({ contacts: createFakeContactStore("me") });
    click("Profile");
    click(/^Contacts\b/);
    expect(screen.queryByRole("button", { name: "Blocked" })).not.toBeInTheDocument();
  });

  it("deletes a blocked sender's copies from the inbox instead of receiving them", async () => {
    const sent = (fromUid: string) => ({
      fromUid,
      fromEmail: `${fromUid}@example.com`,
      fromName: fromUid,
      name: `From ${fromUid}`,
      stages: [{ name: "A", exercises: "Sentadilla\t8-10\t90\t\t\t" }],
      sentAt: 1_750_000_000_000,
    });
    localStorage.setItem(
      "sportime.fakeInbox.me",
      JSON.stringify({ c1: sent("alice"), c2: sent("carol") }),
    );
    const blocked = createFakeBlockedSenders("me");
    await blocked.block(alice);
    const routines = createFakeRoutineLibrary("me");
    setup({
      routines,
      blocked,
      receiving: createInboxReceiver({ inbox: createFakeInboxReader("me"), routines, blocked }),
    });
    await settle();
    expect(fakeInboxOf("me")).toEqual({});
    click("Profile");
    click("Routines");
    expect(screen.getByRole("button", { name: routineSummary("From carol") })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: routineSummary("From alice") }),
    ).not.toBeInTheDocument();
  });

  it("is translated", async () => {
    const routines = createFakeRoutineLibrary("me");
    await routines.receive(received());
    render(
      <I18nProvider store={{ get: () => "es" as const, set: vi.fn() }} browserLanguages={["es"]}>
        <UpdateProvider updater={createAppUpdater(() => undefined)}>
          <App
            timer={{
              clock: { now: () => 0 },
              cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
              voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
              soundStore: { get: () => null, set: vi.fn() },
              screenAwake: { acquire: vi.fn(), release: vi.fn() },
            }}
            workouts={createFakeWorkoutLibrary("test")}
            history={createFakeHistoryLog("test")}
            routines={routines}
            blocked={createFakeBlockedSenders("me")}
            contactStore={createFakeContactStore("me")}
            deleteAccount={() => Promise.resolve()}
            deletionConfirmedByRedirect={() => Promise.resolve(false)}
          />
        </UpdateProvider>
      </I18nProvider>,
    );
    click("Perfil");
    click("Rutinas");
    click(routineSummary("Piernas"));
    await settle();
    const label = "Bloquear a \u2068Alice\u2069 (\u2068alice@example.com\u2069)";
    click(label);
    expect(screen.getByRole("alertdialog", { name: `¿${label}?` })).toHaveAccessibleDescription(
      "No podrá enviarte rutinas. Las rutinas que ya recibiste se quedan. Puedes desbloquearlo desde Contactos.",
    );
    click("Bloquear");
    await settle();
    click("Volver");
    click("Perfil");
    click(/^Contactos\b/);
    click("Bloqueados");
    expect(
      screen.getByRole("button", { name: "Desbloquear a \u2068Alice\u2069" }),
    ).toHaveTextContent("Desbloquear");
  });
});

describe("a received copy the app cannot open (T29 W5)", () => {
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  /** A copy of a newer shape: its sender can be read, its routine cannot. */
  const unopenable = (fromUid: string) => ({
    fromUid,
    fromEmail: `${fromUid}@example.com`,
    fromName: "Mallory",
    name: "Rara",
    stages: [{ name: "A", exercises: "Sentadilla\t8-10\t90\t\t\t" }],
    sentAt: 1_750_000_000_000,
    version: 2,
  });
  const notice =
    "\u2068Mallory\u2069 (\u2068mallory@example.com\u2069) sent you a routine that couldn't be opened.";

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      "sportime.fakeInbox.me",
      JSON.stringify({ odd: unopenable("mallory"), unnamed: { name: "No sender" } }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function start() {
    const routines = createFakeRoutineLibrary("me");
    const blocked = createFakeBlockedSenders("me");
    setup({
      routines,
      blocked,
      receiving: createInboxReceiver({ inbox: createFakeInboxReader("me"), routines, blocked }),
    });
    return { routines, blocked };
  }

  it("is shown in Routines with its sender, and deleted with Delete", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    start();
    await settle();
    // One nobody can be named for is deleted by itself.
    expect(Object.keys(fakeInboxOf("me"))).toEqual(["odd"]);
    click("Profile");
    click("Routines");
    expect(screen.getByText(notice)).toBeInTheDocument();
    click("Delete the routine from \u2068Mallory\u2069 (\u2068mallory@example.com\u2069)");
    await settle();
    expect(fakeInboxOf("me")).toEqual({});
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    expect(localStorage.getItem("sportime.fakeRoutines.me")).toBeNull();
  });

  it("blocks its sender with Block sender, after confirming, and is deleted then", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    start();
    await settle();
    click("Profile");
    click("Routines");
    click("Block \u2068Mallory\u2069 (\u2068mallory@example.com\u2069)");
    const dialog = screen.getByRole("alertdialog", {
      name: "Block \u2068Mallory\u2069 (\u2068mallory@example.com\u2069)?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Block" }));
    await settle();
    await settle();
    expect(fakeBlockedOf("me")).toEqual([
      { uid: "mallory", name: "Mallory", email: "mallory@example.com" },
    ]);
    expect(fakeInboxOf("me")).toEqual({});
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
  });
});

describe("long lists show the 20 newest and Show more (T38)", () => {
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  const isolated = (name: string) => `\u2068${name}\u2069`;
  /** `count` saved workouts, newest first, named W1, W2…, all older than anything saved now. */
  const seedWorkouts = (count: number) => {
    localStorage.setItem(
      "sportime.fakeWorkouts.test",
      JSON.stringify(
        Array.from({ length: count }, (_, index) => ({
          id: `w${index + 1}`,
          name: `W${index + 1}`,
          config: defaultConfig("tabata"),
          createdAt: -1 - index,
        })),
      ),
    );
  };
  /** `count` routines, newest first, named R1, R2…; those in `received` came from a contact. */
  const seedRoutines = (count: number, received: readonly number[] = []) => {
    localStorage.setItem(
      "sportime.fakeRoutines.test",
      JSON.stringify(
        Array.from({ length: count }, (_, index) => ({
          id: `r${index + 1}`,
          name: `R${index + 1}`,
          stages: [],
          createdAt: -1 - index,
          ...(received.includes(index + 1)
            ? { receivedFrom: { uid: "alice", name: "Alice", email: "alice@example.com" } }
            : {}),
        })),
      ),
    );
  };
  const workoutNames = () =>
    screen
      .getAllByRole("button", { name: /^Edit / })
      .map((button) => button.getAttribute("aria-label")?.replace(/^Edit /, ""));
  const routineNames = () =>
    within(screen.getByRole("list", { name: "Routines" }))
      .getAllByRole("button", { name: /^(New )?\u2068/ })
      // The summary is named by what it shows, starting with the name (T9 B3).
      .map((button) => button.querySelector("bdi")?.textContent);
  const showMore = () => screen.queryByRole("button", { name: "Show more" });
  const range = (from: number, to: number, prefix: string) =>
    Array.from({ length: to - from + 1 }, (_, index) => `${prefix}${from + index}`);

  beforeEach(() => {
    localStorage.clear();
  });

  describe("saved workouts", () => {
    it("shows the 20 newest, then the rest with Show more, which then goes away", () => {
      seedWorkouts(25);
      setup();
      click("Saved");
      expect(workoutNames()).toEqual(range(1, 20, "W"));
      fireEvent.click(showMore() as HTMLElement);
      expect(workoutNames()).toEqual(range(1, 25, "W"));
      expect(showMore()).not.toBeInTheDocument();
    });

    it("offers no Show more when every workout fits", () => {
      seedWorkouts(20);
      setup();
      click("Saved");
      expect(workoutNames()).toHaveLength(20);
      expect(showMore()).not.toBeInTheDocument();
    });

    it("shows a new save at the top at once, still 20 at a time", async () => {
      seedWorkouts(25);
      setup();
      fireEvent.change(screen.getByRole("textbox", { name: "Workout name" }), {
        target: { value: "Fresh" },
      });
      click("Save");
      await settle();
      click("Saved");
      expect(workoutNames()).toEqual(["Fresh", ...range(1, 19, "W")]);
      expect(showMore()).toBeInTheDocument();
    });

    it("edits a workout shown only after Show more", async () => {
      seedWorkouts(25);
      setup();
      click("Saved");
      fireEvent.click(showMore() as HTMLElement);
      click("Edit W25");
      expect(screen.getByText("Editing “W25”")).toBeInTheDocument();
      fireEvent.change(screen.getByRole("textbox", { name: "Workout name" }), {
        target: { value: "W25 harder" },
      });
      click("Save changes");
      await settle();
      click("Saved");
      expect(workoutNames()).toEqual([...range(1, 24, "W"), "W25 harder"]);
    });

    it("keeps editing a workout that a newer save pushes past the 20 shown", async () => {
      seedWorkouts(21);
      const fake = createFakeWorkoutLibrary("test");
      const update = vi.fn((workout: SavedWorkout) => fake.update(workout));
      setup({ workouts: { ...fake, update } });
      click("Saved");
      click("Edit W20");
      // Saved on another device, say: W20 is now the 21st.
      await act(() =>
        fake.save({ name: "Elsewhere", config: defaultConfig("emom"), createdAt: 5 }),
      );
      expect(screen.getByText("Editing “W20”")).toBeInTheDocument();
      click("Save changes");
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: "w20", name: "W20" }));
    });

    it("fills the 20 again from older ones after a delete", async () => {
      seedWorkouts(25);
      setup();
      click("Saved");
      click("Delete W1");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );
      await settle();
      expect(workoutNames()).toEqual(range(2, 21, "W"));
      expect(showMore()).toBeInTheDocument();
    });
  });

  describe("routines", () => {
    const openRoutines = () => {
      click("Profile");
      click(/^Routines\b/);
    };

    it("shows the 20 newest, then the rest with Show more, which then goes away", () => {
      seedRoutines(25);
      setup({ routines: createFakeRoutineLibrary("test") });
      openRoutines();
      expect(routineNames()).toEqual(range(1, 20, "R").map(isolated));
      fireEvent.click(showMore() as HTMLElement);
      expect(routineNames()).toEqual(range(1, 25, "R").map(isolated));
      expect(showMore()).not.toBeInTheDocument();
    });

    it("shows a new routine at the top at once", async () => {
      seedRoutines(25);
      setup({ routines: createFakeRoutineLibrary("test") });
      openRoutines();
      click("New routine");
      fireEvent.change(screen.getByRole("textbox", { name: "Routine name" }), {
        target: { value: "Fresh" },
      });
      click("Save routine");
      await settle();
      expect(routineNames()).toEqual(["Fresh", ...range(1, 19, "R")].map(isolated));
      expect(showMore()).toBeInTheDocument();
    });

    it("opens and edits a routine shown only after Show more, and keeps showing it", async () => {
      seedRoutines(25);
      setup({ routines: createFakeRoutineLibrary("test") });
      openRoutines();
      fireEvent.click(showMore() as HTMLElement);
      click(routineSummary("R25"));
      expect(screen.getByRole("heading", { level: 1, name: "R25" })).toBeInTheDocument();
      click("Back");
      click(`Edit ${isolated("R25")}`);
      fireEvent.change(screen.getByRole("textbox", { name: "Routine name" }), {
        target: { value: "R25 harder" },
      });
      click("Save changes");
      await settle();
      expect(routineNames()).toEqual([...range(1, 24, "R"), "R25 harder"].map(isolated));
    });

    it("keeps showing a routine open to read that a newer one pushes past the 20 shown", async () => {
      seedRoutines(21);
      const routines = createFakeRoutineLibrary("test");
      setup({ routines });
      openRoutines();
      click(routineSummary("R20"));
      // Received meanwhile, say: R20 is now the 21st.
      await act(() => routines.save({ name: "Elsewhere", createdAt: 5, stages: [] }));
      expect(screen.getByRole("heading", { level: 1, name: "R20" })).toBeInTheDocument();
    });

    it("still leaves a routine open to read once it is deleted", async () => {
      seedRoutines(21);
      const routines = createFakeRoutineLibrary("test");
      setup({ routines });
      openRoutines();
      click(routineSummary("R20"));
      await act(() => routines.remove("r20"));
      expect(screen.getByRole("heading", { level: 1, name: "Routines" })).toBeInTheDocument();
    });

    it("does not mark New again an older received routine already seen, once Show more shows it", () => {
      seedRoutines(25, [2, 23]);
      localStorage.setItem("sportime.seenRoutines.test", JSON.stringify(["r23"]));
      setup({
        routines: createFakeRoutineLibrary("test"),
        seenRoutines: createLocalStorageSeenRoutines("test"),
      });
      openRoutines();
      expect(
        screen.getByRole("button", { name: routineSummary("R2", { isNew: true }) }),
      ).toBeInTheDocument();
      fireEvent.click(showMore() as HTMLElement);
      expect(screen.getByRole("button", { name: routineSummary("R23") })).toBeInTheDocument();
      click("Back");
      expect(screen.getByRole("button", { name: /^Routines\b/ })).toHaveTextContent(/^Routines$/);
    });
  });
});

describe("training a routine (T2, T3, S1-S4, S6)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const PUSH: RoutineDraft = {
    name: "Push",
    createdAt: 1,
    stages: [
      {
        name: "Main",
        exercises: [
          {
            name: "Bench press",
            repsMin: 8,
            repsMax: 10,
            restSeconds: 90,
            weight: 60,
            weightUnit: "kg",
            notes: "Slow down",
          },
          { repsMin: 12 },
        ],
      },
    ],
  };

  /** Opens Push and starts training it, with the history log's writes spied on. */
  const train = async (
    history: HistoryLog = createFakeHistoryLog("test"),
    trainingInProgress?: TrainingInProgressStore,
  ) => {
    const routines = createFakeRoutineLibrary("test");
    await routines.save(PUSH);
    const log = { ...history, add: vi.fn((draft: HistoryDraft) => history.add(draft)) };
    const app = setup({ routines, history: log, trainingInProgress });
    click("Profile");
    click("Routines");
    click(routineSummary("Push"));
    click("Train \u2068Push\u2069");
    return { ...app, log };
  };
  const field = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;
  const type = (name: string, value: string) => {
    fireEvent.change(field(name), { target: { value } });
  };
  const setsDone = () =>
    within(screen.getByRole("list", { name: "Sets done" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent);

  it("Train shows the routine's first exercise with its target, rest, weight and notes", async () => {
    await train();
    expect(screen.getByRole("heading", { level: 1, name: "Push" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Bench press" })).toBeInTheDocument();
    expect(screen.getByText("Main")).toBeInTheDocument();
    expect(screen.getByText("Exercise 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("8 - 10")).toBeInTheDocument();
    expect(screen.getByText("90''")).toBeInTheDocument();
    expect(screen.getByText("60 kg")).toBeInTheDocument();
    expect(screen.getByText("Slow down")).toBeInTheDocument();
    // Nothing done yet: the routine's own target fills the inputs.
    expect(field("Reps").value).toBe("8");
    expect(field("Weight").value).toBe("60");
    expect(screen.getByRole("combobox", { name: "Weight unit" })).toHaveValue("kg");
    expect(screen.queryByRole("list", { name: "Sets done" })).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("offers the plates for the set with the device's plate store, and Use fills its weight (plate calculator T3)", async () => {
    await train();
    type("Weight", "61");
    click("Plates for set 1 of \u2068Bench press\u2069");
    expect(
      screen.getByRole("dialog", { name: "Plates for set 1 of \u2068Bench press\u2069" }),
    ).toBeInTheDocument();
    click("Use 62.5 kg");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(field("Weight").value).toBe("62.5");
  });

  it("Set done logs the set and starts the rest, which ends by itself with the timer's cue", async () => {
    const { advance, timer } = await train();
    type("Reps", "10");
    click("Set done");
    expect(setsDone()).toEqual(["Set 1: 10 × 60 kg"]);
    expect(clock()).toBe("01:30");
    expect(timer.screenAwake.acquire).toHaveBeenCalled();
    // The next set starts from the one just done.
    expect(field("Reps").value).toBe("10");

    advance(30_000);
    expect(clock()).toBe("01:00");
    advance(60_000);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    // Beside the new-record status, which stays empty without a record.
    expect(screen.getByText("Rest over")).toHaveAttribute("role", "status");
    expect(timer.cues.play).toHaveBeenCalled();
    expect(timer.screenAwake.release).toHaveBeenCalled();
    // Back to work: the rest never ends like a whole workout (T10, JD-A-003).
    expect(timer.cues.play).toHaveBeenLastCalledWith("work");
    expect(timer.cues.play).not.toHaveBeenCalledWith("finish");
    expect(timer.cues.vibrate).not.toHaveBeenCalledWith("finish");
  });

  it("Skip rest stops the countdown, and an exercise without rest starts none", async () => {
    const { advance, timer } = await train();
    click("Set done");
    advance(10_000);
    click("Skip rest");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(timer.screenAwake.release).toHaveBeenCalled();

    click("Next exercise");
    expect(screen.getByRole("heading", { level: 2, name: "Exercise 2" })).toBeInTheDocument();
    expect(screen.getByText("Exercise 2 of 2")).toBeInTheDocument();
    expect(field("Reps").value).toBe("12");
    expect(field("Weight").value).toBe("");
    expect(screen.getByRole("button", { name: "Next exercise" })).toBeDisabled();
    click("Set done");
    expect(setsDone()).toEqual(["Set 1: 12"]);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Skip rest" })).not.toBeInTheDocument();

    click("Previous exercise");
    expect(screen.getByRole("heading", { level: 2, name: "Bench press" })).toBeInTheDocument();
    expect(setsDone()).toEqual(["Set 1: 8 × 60 kg"]);
    expect(screen.getByRole("button", { name: "Previous exercise" })).toBeDisabled();
  });

  it("Undo last set removes it, and invalid reps or weight cannot be logged", async () => {
    await train();
    click("Set done");
    click("Skip rest");
    type("Reps", "9");
    click("Set done");
    click("Skip rest");
    expect(setsDone()).toEqual(["Set 1: 8 × 60 kg", "Set 2: 9 × 60 kg"]);
    click("Undo last set");
    expect(setsDone()).toEqual(["Set 1: 8 × 60 kg"]);

    type("Reps", "0");
    expect(screen.getByText("Use a whole number from 1 to 999.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set done" })).toBeDisabled();
    type("Reps", "");
    type("Weight", "abc");
    expect(screen.getByText("Use a number like 62.5.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set done" })).toBeDisabled();
    type("Weight", "");
    click("Set done");
    expect(setsDone()).toEqual(["Set 1: 8 × 60 kg", "Set 2: —"]);
  });

  it("shows what was done last time and starts from its last set (T3, S4)", async () => {
    const history = createFakeHistoryLog("test");
    await history.add({
      routine: "Push",
      exercises: [
        {
          name: "bench  Press",
          sets: [
            { reps: 8, weight: 62.5, weightUnit: "kg" },
            { reps: 6, weight: 65, weightUnit: "kg" },
          ],
        },
      ],
      finishedAt: -1_000,
      activeMs: 600_000,
    });
    await train(history);
    expect(screen.getByText("Last time: 8 × 62.5 kg, 6 × 65 kg")).toBeInTheDocument();
    expect(field("Reps").value).toBe("6");
    expect(field("Weight").value).toBe("65");

    click("Next exercise");
    expect(screen.queryByText(/^Last time/)).not.toBeInTheDocument();
  });

  it("Finish keeps the session with the sets done and opens History (S4, S6)", async () => {
    const { advance, log } = await train();
    type("Reps", "10");
    type("Weight", "62,5");
    click("Set done");
    advance(45_000);
    click("Finish");
    const dialog = screen.getByRole("alertdialog", { name: "Finish this training?" });
    expect(dialog).toHaveAccessibleDescription("The sets you logged will be saved in History.");
    expect(log.add).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Finish" }));
    expect(log.add).toHaveBeenCalledTimes(1);
    expect(log.add).toHaveBeenCalledWith({
      routine: "Push",
      exercises: [{ name: "Bench press", sets: [{ reps: 10, weight: 62.5, weightUnit: "kg" }] }],
      finishedAt: 45_000,
      activeMs: 45_000,
    });
    expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
    // The sessions are the last list, after the personal records.
    const sessions = screen.getAllByRole("list").at(-1)!;
    expect(within(sessions).getByRole("listitem")).toHaveTextContent("Push");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("Finish with no set done says nothing will be saved, then goes back to the routine", async () => {
    const { log } = await train();
    click("Finish");
    const dialog = screen.getByRole("alertdialog", { name: "Finish this training?" });
    expect(dialog).toHaveAccessibleDescription(
      "You haven't logged any set, so nothing will be saved.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Bench press" })).toBeInTheDocument();

    click("Finish");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }),
    );
    expect(log.add).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Push" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Train \u2068Push\u2069" })).toBeInTheDocument();
  });

  it("says when the finished session could not be saved", async () => {
    const history = createFakeHistoryLog("test");
    const { log } = await train({
      ...history,
      add: () => Promise.reject(new Error("offline write failed")),
    });
    click("Set done");
    click("Finish");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }),
    );
    expect(log.add).toHaveBeenCalledTimes(1);
    await act(() => Promise.resolve());
    // Where finishing lands (T10, JD-A-002), and still on the Timer.
    expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't save your last session to your account.",
    );
    click("Timer");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't save your last session to your account.",
    );
  });

  it("asks before discarding a training with sets done", async () => {
    const { log } = await train();
    click("Exit");
    // Nothing done: it just leaves.
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Train \u2068Push\u2069" })).toBeInTheDocument();

    click("Train \u2068Push\u2069");
    click("Set done");
    click("Exit");
    const dialog = screen.getByRole("alertdialog", { name: "Discard this training?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(setsDone()).toEqual(["Set 1: 8 × 60 kg"]);

    click("Exit");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Train \u2068Push\u2069" })).toBeInTheDocument();
    expect(log.add).not.toHaveBeenCalled();
  });

  describe("Judgment Day fixes (T10, S12)", () => {
    it("stops at 20 sets on an exercise, saying why, and starts no rest (JD-A-007)", async () => {
      await train();
      for (let index = 0; index < 20; index++) {
        click("Set done");
        click("Skip rest");
      }
      expect(setsDone()).toHaveLength(20);
      const setDone = screen.getByRole("button", { name: "Set done" });
      expect(setDone).toBeDisabled();
      expect(setDone).toHaveAccessibleDescription("20 sets is the most per exercise.");
      expect(screen.getByText("20 sets is the most per exercise.")).toBeVisible();
      fireEvent.click(setDone);
      expect(setsDone()).toHaveLength(20);
      expect(screen.queryByRole("timer")).not.toBeInTheDocument();

      click("Undo last set");
      expect(screen.getByRole("button", { name: "Set done" })).toBeEnabled();
      expect(screen.queryByText("20 sets is the most per exercise.")).not.toBeInTheDocument();
    });

    it("moves focus off a button that turns off, and says which exercise is shown (JD-A-008)", async () => {
      await train();
      const live = () => document.querySelector('[aria-live="polite"]:not([role])');
      expect(live()).toHaveTextContent(/^$/);

      const next = screen.getByRole("button", { name: "Next exercise" });
      next.focus();
      fireEvent.click(next);
      expect(screen.getByRole("button", { name: "Next exercise" })).toBeDisabled();
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { level: 2, name: "Exercise 2" }),
      );
      expect(live()).toHaveTextContent("Exercise 2 of 2: Exercise 2");

      const previous = screen.getByRole("button", { name: "Previous exercise" });
      previous.focus();
      fireEvent.click(previous);
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { level: 2, name: "Bench press" }),
      );
      expect(live()?.textContent).toBe("Exercise 1 of 2: \u2068Bench press\u2069");

      click("Set done");
      click("Skip rest");
      const undo = screen.getByRole("button", { name: "Undo last set" });
      undo.focus();
      fireEvent.click(undo);
      expect(undo).toBeDisabled();
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { level: 2, name: "Bench press" }),
      );
    });

    it("offers to log a set typed but not logged before finishing (JD-B-006)", async () => {
      const { log } = await train();
      click("Set done");
      click("Skip rest");
      type("Reps", "9");
      click("Finish");
      const dialog = screen.getByRole("alertdialog", { name: "Finish this training?" });
      expect(dialog).toHaveAccessibleDescription("You typed a set you haven't logged: 9 × 60 kg.");
      expect(
        within(dialog)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toEqual(["Cancel", "Finish without it", "Log it and finish"]);
      expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(field("Reps").value).toBe("9");

      click("Finish");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Log it and finish" }),
      );
      expect(log.add).toHaveBeenCalledWith(
        expect.objectContaining({
          exercises: [
            {
              name: "Bench press",
              sets: [
                { reps: 8, weight: 60, weightUnit: "kg" },
                { reps: 9, weight: 60, weightUnit: "kg" },
              ],
            },
          ],
        }),
      );
      expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
      expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    });

    it("can finish without the set typed, which is then not kept", async () => {
      const { log } = await train();
      click("Set done");
      click("Skip rest");
      type("Weight", "65");
      click("Finish");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish without it" }),
      );
      expect(log.add).toHaveBeenCalledWith(
        expect.objectContaining({
          exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
        }),
      );
    });

    it("keeps a set typed as the only one when logged on finishing", async () => {
      const { log } = await train();
      type("Reps", "5");
      click("Finish");
      const dialog = screen.getByRole("alertdialog", { name: "Finish this training?" });
      expect(dialog).toHaveAccessibleDescription("You typed a set you haven't logged: 5 × 60 kg.");
      fireEvent.click(within(dialog).getByRole("button", { name: "Log it and finish" }));
      expect(log.add).toHaveBeenCalledWith(
        expect.objectContaining({
          exercises: [{ name: "Bench press", sets: [{ reps: 5, weight: 60, weightUnit: "kg" }] }],
        }),
      );
    });
  });

  describe("the training kept on the device (T11, S13)", () => {
    const ROUTINE = { ...PUSH, id: "push" };
    const kept = () => createLocalStorageTrainingInProgress("test");
    /** The app started again, as after a reload, with Push in the routines. */
    const restart = async (history: HistoryLog = createFakeHistoryLog("test")) => {
      cleanup();
      const routines = createFakeRoutineLibrary("test");
      const log = { ...history, add: vi.fn((draft: HistoryDraft) => history.add(draft)) };
      const app = setup({ routines, history: log, trainingInProgress: kept() });
      await act(() => Promise.resolve());
      return { ...app, log };
    };
    const offer = () => screen.queryByText("Resume your training of \u2068Push\u2069?");

    it("keeps each change, and offers it back after a reload exactly where it was", async () => {
      await train(undefined, kept());
      expect(kept().load()).toMatchObject({ routine: "Push", current: 0, sets: [[], []] });
      type("Reps", "10");
      click("Set done");
      click("Next exercise");
      expect(kept().load()).toMatchObject({
        routine: "Push",
        current: 1,
        sets: [[{ reps: 10, weight: 60, weightUnit: "kg" }], []],
      });

      const { log } = await restart();
      // Offered, not opened.
      expect(offer()).toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 1, name: "Push" })).not.toBeInTheDocument();
      click("Resume");
      expect(offer()).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Exercise 2" })).toBeInTheDocument();
      expect(screen.getByText("Exercise 2 of 2")).toBeInTheDocument();
      // Its rest goes on too, wherever it is by now (gym-mode D5).
      expect(screen.getByRole("timer", { name: "Resting" })).toHaveTextContent("01:30");
      click("Previous exercise");
      expect(setsDone()).toEqual(["Set 1: 10 × 60 kg"]);

      click("Finish");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }),
      );
      expect(log.add).toHaveBeenCalledTimes(1);
      expect(kept().load()).toBeNull();
      expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
    });

    it("finishes an old training with its own start", async () => {
      kept().save(logSet(startTraining(ROUTINE, -90_000_000), { reps: 8 }));
      const { log } = await restart();
      click("Resume");
      click("Finish");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }),
      );
      expect(log.add).toHaveBeenCalledWith({
        routine: "Push",
        exercises: [{ name: "Bench press", sets: [{ reps: 8 }] }],
        finishedAt: 0,
        activeMs: 90_000_000,
      });
    });

    it("Discard asks, then forgets it", async () => {
      kept().save(logSet(startTraining(ROUTINE, 0), { reps: 8 }));
      await restart();
      click("Discard");
      const dialog = screen.getByRole("alertdialog", { name: "Discard this training?" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(offer()).toBeInTheDocument();
      expect(kept().load()).not.toBeNull();

      click("Discard");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
      );
      expect(offer()).not.toBeInTheDocument();
      expect(kept().load()).toBeNull();
      await restart();
      expect(offer()).not.toBeInTheDocument();
    });

    it("forgets it when the training is left, with or without sets", async () => {
      await train(undefined, kept());
      click("Exit");
      expect(kept().load()).toBeNull();

      click("Train \u2068Push\u2069");
      click("Set done");
      click("Exit");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
      );
      expect(kept().load()).toBeNull();
    });

    it("does not offer what it cannot read, and drops it", async () => {
      localStorage.setItem("sportime.training.test", '{"routine":"Push"}');
      await restart();
      expect(screen.queryByText(/^Resume your training/)).not.toBeInTheDocument();
      expect(localStorage.getItem("sportime.training.test")).toBeNull();
    });
  });
});
