import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { HELP_TOPICS } from "../help/domain/helpTopic";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import type { Language } from "../i18n/domain/language";
import { MESSAGES } from "../i18n/messages";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { startTraining } from "../training/domain/training";
import { createLocalStorageTrainingInProgress } from "../training/infrastructure/localStorageTrainingInProgress";
import { createAppUpdater } from "../update/application/appUpdater";
import { UpdateProvider } from "../update/ui/UpdateProvider";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { App } from "./App";

const ALL = [
  "2026-12-feedback",
  "2026-12-gym-mode",
  "2026-12-weekly-muscles",
  "2026-12-progress-measures",
  "2026-12-next-weight",
  "2026-12-my-exercises",
  "2026-12-supersets",
  "2026-12-muscle-map",
];
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Bench press", repsMin: 8, restSeconds: 90 }] }],
};

const storedNews = () =>
  (JSON.parse(localStorage.getItem("sportime.help") ?? "null") as { news?: string[] } | null)?.news;
const seen = (...news: string[]) => {
  localStorage.setItem("sportime.help", JSON.stringify({ tips: [], news }));
};

/** This device has shown the welcome tour, which is for the accounts the entries are not for. */
const tourSeen = () => {
  localStorage.setItem("sportime.help", JSON.stringify({ tips: ["welcome-tour"], news: [] }));
};

/** An account from before the entries, and one created on their day (local time, D7). */
const EXISTING = new Date(2026, 2, 3).getTime();
const NEW = new Date(2026, 11, 29, 8).getTime();

/**
 * The app as started on this device, its help kept in localStorage, for an account created at
 * `createdAt`: by default one from before the entries.
 */
async function start({
  language = "en" as Language,
  signingOut = false,
  keptTraining = false,
  createdAt = EXISTING as number | null,
} = {}) {
  const trainingInProgress = createLocalStorageTrainingInProgress("news");
  if (keptTraining) trainingInProgress.save(startTraining(PUSH, 0));
  const timer = {
    clock: { now: () => 0 },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const tree = (isSigningOut: boolean) => (
    <I18nProvider store={{ get: () => language, set: vi.fn() }} browserLanguages={[language]}>
      <UpdateProvider updater={createAppUpdater(() => undefined)}>
        <App
          timer={timer}
          workouts={createFakeWorkoutLibrary("news")}
          history={createFakeHistoryLog("news")}
          routines={createFakeRoutineLibrary("news")}
          trainingInProgress={trainingInProgress}
          signingOut={isSigningOut}
          accountCreatedAt={createdAt}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>
  );
  const view = render(tree(signingOut));
  await act(() => Promise.resolve());
  return {
    setSigningOut: (next: boolean) => {
      view.rerender(tree(next));
    },
  };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const sheet = (name = "What's new") => screen.queryByRole("dialog", { name });

beforeEach(() => {
  localStorage.clear();
});

describe("What's new when the app starts (feature-help T3, T5, D4, D7)", () => {
  it("an existing account sees every entry on a device that never saw any, once", async () => {
    await start();
    const shown = sheet()!;
    expect(within(shown).getAllByRole("listitem")).toHaveLength(7);
    fireEvent.click(within(shown).getByRole("button", { name: "Close" }));
    expect(storedNews()).toEqual(ALL);
    cleanup();
    await start();
    expect(sheet()).not.toBeInTheDocument();
  });

  it("an account created on the entries' day sees nothing, and nothing is marked", async () => {
    tourSeen();
    await start({ createdAt: NEW });
    expect(sheet()).not.toBeInTheDocument();
    expect(storedNews()).toEqual([]);
    cleanup();
    await start({ createdAt: NEW });
    expect(sheet()).not.toBeInTheDocument();
  });

  it("shows nothing while the account's creation time is unknown", async () => {
    await start({ createdAt: null });
    expect(sheet()).not.toBeInTheDocument();
    expect(storedNews()).toBeUndefined();
  });

  it("a returning device sees the entry it missed once; closing marks it seen", async () => {
    seen(
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-muscle-map",
    );
    await start();
    const shown = sheet()!;
    expect(within(shown).getAllByRole("listitem")).toHaveLength(1);
    expect(shown).toHaveTextContent(MESSAGES.en.help.topics.supersets.summary);
    fireEvent.click(within(shown).getByRole("button", { name: "Close" }));
    expect(sheet()).not.toBeInTheDocument();
    expect(storedNews()).toEqual([
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-muscle-map",
      "2026-12-supersets",
    ]);
    cleanup();
    await start();
    expect(sheet()).not.toBeInTheDocument();
  });

  it("a device that missed only the next weight sees only it (next-weight T3)", async () => {
    seen(
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
    );
    await start();
    const shown = sheet()!;
    expect(within(shown).getAllByRole("listitem")).toHaveLength(1);
    expect(shown).toHaveTextContent(MESSAGES.en.help.topics.nextWeight.summary);
    fireEvent.click(within(shown).getByRole("button", { name: "Close" }));
    expect(storedNews()).toEqual([
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
      "2026-12-next-weight",
    ]);
    cleanup();
    await start();
    expect(sheet()).not.toBeInTheDocument();
  });

  it("a device that saw the previous entry sees only the new one (progress-over-time T1)", async () => {
    seen(
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
    );
    await start();
    const shown = sheet()!;
    expect(within(shown).getAllByRole("listitem")).toHaveLength(1);
    expect(shown).toHaveTextContent(MESSAGES.en.help.topics.progress.summary);
    fireEvent.click(within(shown).getByRole("button", { name: "Close" }));
    expect(storedNews()).toEqual([
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
    ]);
    cleanup();
    await start();
    expect(sheet()).not.toBeInTheDocument();
  });

  it("a device that saw the measures of Progress sees only the muscles by week, once (weekly-muscles D9)", async () => {
    const before = ALL.filter((id) => id !== "2026-12-weekly-muscles");
    seen(...before);
    await start();
    const shown = sheet()!;
    expect(within(shown).getAllByRole("listitem")).toHaveLength(1);
    expect(shown).toHaveTextContent(/how many sets each muscle got each week/);
    fireEvent.click(within(shown).getByRole("button", { name: "Close" }));
    expect(storedNews()).toEqual([...before, "2026-12-weekly-muscles"]);
    cleanup();
    await start();
    expect(sheet()).not.toBeInTheDocument();
  });

  it("a device that saw every entry before sees only feedback, once (feedback D5)", async () => {
    const before = ALL.filter((id) => id !== "2026-12-feedback");
    seen(...before);
    await start();
    const shown = sheet()!;
    expect(within(shown).getAllByRole("listitem")).toHaveLength(1);
    expect(shown).toHaveTextContent(MESSAGES.en.help.topics.feedback.summary);
    fireEvent.click(within(shown).getByRole("button", { name: "Close" }));
    expect(storedNews()).toEqual([...before, "2026-12-feedback"]);
    cleanup();
    await start();
    expect(sheet()).not.toBeInTheDocument();
  });

  it("a device that saw every other entry sees only the gym mode, once (gym-mode T3)", async () => {
    const before = ALL.filter((id) => id !== "2026-12-gym-mode");
    seen(...before);
    await start();
    const shown = sheet()!;
    expect(within(shown).getAllByRole("listitem")).toHaveLength(1);
    expect(shown).toHaveTextContent(MESSAGES.en.help.topics.gymMode.summary);
    fireEvent.click(within(shown).getByRole("button", { name: "Close" }));
    expect(storedNews()).toEqual([...before, "2026-12-gym-mode"]);
    cleanup();
    await start();
    expect(sheet()).not.toBeInTheDocument();
  });

  it("says it in Spanish", async () => {
    seen();
    await start({ language: "es" });
    const shown = sheet("Novedades")!;
    expect(within(shown).getAllByRole("listitem")).toHaveLength(7);
    fireEvent.click(within(shown).getByRole("button", { name: "Cerrar" }));
    expect(storedNews()).toEqual(ALL);
  });

  it("never shows during a training: it waits for the training to end", async () => {
    seen();
    await start({ keptTraining: true });
    // A training kept from before is offered back first, with no sheet over it.
    expect(screen.getByText("Resume your training of \u2068Push\u2069?")).toBeInTheDocument();
    expect(sheet()).not.toBeInTheDocument();
    click("Resume");
    expect(screen.getByRole("heading", { level: 1, name: "Push" })).toBeInTheDocument();
    expect(sheet()).not.toBeInTheDocument();
    expect(storedNews()).toEqual([]);
    click("Exit");
    expect(sheet()).toBeInTheDocument();
  });

  it("never shows during a running workout", async () => {
    seen("2026-12-supersets");
    await start({ keptTraining: true });
    // While the kept training is offered, a timer can still be started.
    click(/^Start/);
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(sheet()).not.toBeInTheDocument();
    click("Pause");
    click("Exit");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(sheet()).not.toBeInTheDocument();
    // Once the kept training is gone, nothing is in progress any more.
    click("Discard");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    expect(sheet()).toBeInTheDocument();
    expect(storedNews()).toEqual(["2026-12-supersets"]);
  });

  it("never shows while the account is signing out", async () => {
    seen();
    const app = await start({ signingOut: true });
    expect(sheet()).not.toBeInTheDocument();
    app.setSigningOut(false);
    expect(sheet()).toBeInTheDocument();
  });
});

describe("Profile's How to use and What's new (feature-help T3, D4, D5)", () => {
  /** Opens the help named `title` from the control named `name`, then closes it. */
  const opensHelp = (name: string, title: string, close: string) => {
    click(name);
    const dialog = screen.getByRole("dialog", { name: title });
    fireEvent.click(within(dialog).getByRole("button", { name: close }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  };

  it("How to use lists the 18 topics, each opening its help, and goes back to Profile", async () => {
    tourSeen();
    await start({ createdAt: NEW });
    click("Profile");
    click("How to use");
    expect(screen.getByRole("heading", { level: 1, name: "How to use" })).toBeInTheDocument();
    // Profile stays marked in the tab bar.
    expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    const { help } = MESSAGES.en;
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(18);
    for (const topic of HELP_TOPICS) {
      opensHelp(help.topics[topic].title, help.topics[topic].title, "Close");
    }
    click("Back");
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
    // It opens the help of every topic, which takes seconds on a busy machine.
  }, 20_000);

  it("What's new lists every entry at any time, each opening its help", async () => {
    tourSeen();
    // Even to an account that never gets the sheet.
    await start({ createdAt: NEW });
    expect(sheet()).not.toBeInTheDocument();
    click("Profile");
    click("What's new");
    expect(screen.getByRole("heading", { level: 1, name: "What's new" })).toBeInTheDocument();
    const { help } = MESSAGES.en;
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(7);
    opensHelp(`How it works: ${help.topics.supersets.title}`, help.topics.supersets.title, "Close");
    opensHelp(`How it works: ${help.topics.muscleMap.title}`, help.topics.muscleMap.title, "Close");
    click("Back");
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
  });

  it("names them in Spanish", async () => {
    tourSeen();
    await start({ language: "es", createdAt: NEW });
    click("Perfil");
    click("Cómo usar");
    const { help } = MESSAGES.es;
    opensHelp(help.topics.language.title, help.topics.language.title, "Cerrar");
    click("Volver");
    click("Novedades");
    expect(screen.getByRole("heading", { level: 1, name: "Novedades" })).toBeInTheDocument();
    opensHelp(
      `Cómo funciona: ${help.topics.muscleMap.title}`,
      help.topics.muscleMap.title,
      "Cerrar",
    );
  });
});
