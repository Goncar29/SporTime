import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OtherTabsStatus } from "../account/application/ports";
import { AuthFailure } from "../auth/domain/user";
import { createFakeContactStore } from "../contacts/infrastructure/fakeContactStore";
import { createFakeDirectoryListing } from "../directory/infrastructure/fakeDirectoryListing";
import type { NewsEntry } from "../help/domain/news";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import type { Language } from "../i18n/domain/language";
import { MESSAGES } from "../i18n/messages";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { createFakeRoutineSharing } from "../sharing/infrastructure/fakeRoutineSharing";
import { startTraining } from "../training/domain/training";
import { createLocalStorageTrainingInProgress } from "../training/infrastructure/localStorageTrainingInProgress";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { App } from "./App";

/** An entry that shipped after the tour, so that a new account can have What's new pending too. */
const later = vi.hoisted(() => ({ entries: [] as NewsEntry[] }));
vi.mock("../help/domain/news", async (importOriginal) => {
  const news = await importOriginal<typeof import("../help/domain/news")>();
  return {
    ...news,
    get NEWS() {
      return [...later.entries, ...news.NEWS];
    },
  };
});
const LATER: NewsEntry = { id: "2027-01-later", topic: "plates", date: "2027-01-05" };

const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Bench press", repsMin: 8, restSeconds: 90 }] }],
};

const TITLES = {
  en: ["Welcome to SporTime", "Timers", "Routines", "History and calendar"],
  es: ["Te damos la bienvenida a SporTime", "Timers", "Rutinas", "Historial y calendario"],
} as const;

const NOW = new Date(2027, 0, 10, 12).getTime();
const NEW = new Date(2026, 11, 28, 9).getTime();
const EXISTING = new Date(2026, 2, 3).getTime();

const stored = () => JSON.parse(localStorage.getItem("sportime.help") ?? "null") as unknown;
const SEEN = { tips: ["welcome-tour"], news: [] };

interface State {
  createdAt: number | null;
  signingOut: boolean;
  otherTabs: OtherTabsStatus;
}

/** The app as started on this device, its help kept in localStorage, for a new account. */
async function start({
  language = "en" as Language,
  now = NOW,
  createdAt = NEW as number | null,
  signingOut = false,
  otherTabs = "idle" as OtherTabsStatus,
  keptTraining = false,
  account = "new",
  withRoutines = true,
  /** The routines are still being read: the list has not answered. */
  routinesLoading = false,
  scanned = null as string | null,
  deleteAccount = () => Promise.resolve(),
} = {}) {
  const trainingInProgress = createLocalStorageTrainingInProgress(account);
  if (keptTraining) trainingInProgress.save(startTraining(PUSH, 0));
  const timer = {
    clock: { now: () => now },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const fixed = {
    timer,
    workouts: createFakeWorkoutLibrary(account),
    history: createFakeHistoryLog(account),
    routines: withRoutines
      ? {
          ...createFakeRoutineLibrary(account),
          ...(routinesLoading ? { subscribe: () => () => undefined } : {}),
        }
      : undefined,
    sharing: createFakeRoutineSharing({
      id: account,
      name: account,
      email: `${account}@example.com`,
      photoUrl: null,
    }),
    contactStore: createFakeContactStore(account),
    pendingAdd: { read: () => scanned, clear: vi.fn() },
    trainingInProgress,
    deleteAccount,
    deletionConfirmedByRedirect: () => Promise.resolve(false),
  };
  const languageStore = { get: () => language, set: vi.fn() };
  let state: State = { createdAt, signingOut, otherTabs };
  const tree = () => (
    <I18nProvider store={languageStore} browserLanguages={[language]}>
      <App
        {...fixed}
        accountCreatedAt={state.createdAt}
        signingOut={state.signingOut}
        otherTabs={state.otherTabs}
      />
    </I18nProvider>
  );
  const view = render(tree());
  await act(() => Promise.resolve());
  return {
    set: (next: Partial<State>) => {
      state = { ...state, ...next };
      view.rerender(tree());
    },
  };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
/** The tour, by the title of the step it is on, or null when it is not shown. */
const tour = () => {
  const dialog = screen.queryByRole("dialog", {
    name: /^(Welcome to SporTime|Timers|Routines|History and calendar)$/,
  });
  return dialog &&
    /^Step \d of 4$/.test(dialog.getAttribute("aria-describedby") ? describedBy(dialog) : "")
    ? dialog
    : null;
};
const describedBy = (dialog: HTMLElement) =>
  document.getElementById(dialog.getAttribute("aria-describedby")!)?.textContent ?? "";
const sheet = () => screen.queryByRole("dialog", { name: "What's new" });
const inDialog = () =>
  within(screen.getByRole("dialog"))
    .getAllByRole("button")
    .map((each) => each.textContent);
const goToLast = () => {
  for (let step = 1; step < 4; step += 1) click("Next");
};

beforeEach(() => {
  localStorage.clear();
  later.entries = [];
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("the welcome tour (welcome-tour T1, D1, D2, D6, D8)", () => {
  it.each(["en", "es"] as const)(
    "takes a new account through four steps, with the texts of the help catalogue (%s)",
    async (language) => {
      await start({ language });
      const { topics } = MESSAGES[language].help;
      const texts = [
        [language === "en" ? /see your progress/ : /mira tu progreso/],
        [topics.timers.summary],
        [topics.routines.summary],
        [topics.history.summary, topics.progress.summary],
      ];
      const [skip, back, next, create, leave] =
        language === "en"
          ? ["Skip", "Back", "Next", "Create my first routine", "Go to the app"]
          : ["Saltar", "Atrás", "Siguiente", "Crear mi primera rutina", "Ir a la app"];
      const buttons = [
        [skip, next],
        [skip, back, next],
        [skip, back, next],
        [back, leave, create],
      ];
      for (const [index, title] of TITLES[language].entries()) {
        const dialog = screen.getByRole("dialog", { name: title });
        expect(dialog).toHaveAttribute("aria-modal", "true");
        const said = language === "en" ? `Step ${index + 1} of 4` : `Paso ${index + 1} de 4`;
        expect(dialog).toHaveAccessibleDescription(said);
        // The focus goes with the step, to its title, which says the step too.
        const heading = within(dialog).getByRole("heading", { level: 2, name: title });
        expect(heading).toHaveFocus();
        expect(heading).toHaveAccessibleDescription(said);
        for (const text of texts[index]!) expect(dialog).toHaveTextContent(text);
        expect(inDialog()).toEqual(buttons[index]);
        // Its drawing adds nothing to say.
        const drawing = dialog.querySelector("svg");
        expect(drawing).toHaveAttribute("aria-hidden", "true");
        if (index < 3) click(next!);
      }
      click(back!);
      expect(screen.getByRole("dialog", { name: TITLES[language][2] })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: TITLES[language][2] })).toHaveFocus();
      expect(localStorage.getItem("sportime.help")).not.toContain("welcome-tour");
    },
  );

  it("keeps Tab inside, also backwards from the title", async () => {
    await start();
    const heading = screen.getByRole("heading", { name: "Welcome to SporTime" });
    fireEvent.keyDown(heading, { key: "Tab", shiftKey: true });
    expect(button("Next")).toHaveFocus();
    fireEvent.keyDown(button("Next"), { key: "Tab" });
    expect(button("Skip")).toHaveFocus();
  });
});

describe("who sees it by itself (D3)", () => {
  const day = (month: number, date: number, hours: number, year = 2026) =>
    new Date(year, month - 1, date, hours).getTime();

  it.each([
    ["created the day before it shipped", day(12, 26, 23), day(12, 27, 10), false],
    ["created the day it shipped", day(12, 27, 0), day(12, 27, 10), true],
    ["created 30 days ago", day(12, 27, 9), day(1, 26, 9, 2027), true],
    ["created 31 days ago", day(12, 27, 9), day(1, 27, 9, 2027), false],
    ["created today, on a device whose clock is behind", day(12, 27, 9), day(12, 20, 9), true],
  ])("an account %s", async (_, createdAt, now, shown) => {
    await start({ createdAt, now });
    expect(tour() !== null).toBe(shown);
  });

  it("nobody while the date is unknown; once it arrives, a new account does", async () => {
    const app = await start({ createdAt: null });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stored()).toBeNull();
    app.set({ createdAt: NEW });
    expect(tour()).toBeInTheDocument();
  });

  it("never an account from before it, whose What's new shows as always", async () => {
    await start({ createdAt: EXISTING });
    expect(tour()).toBeNull();
    expect(sheet()).toBeInTheDocument();
    fireEvent.click(within(sheet()!).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("seen once per device (D4)", () => {
  it.each([
    [
      "finishing",
      () => {
        goToLast();
        click("Go to the app");
      },
    ],
    ["skipping the first step", () => click("Skip")],
    [
      "skipping the third step",
      () => {
        click("Next");
        click("Next");
        click("Skip");
      },
    ],
    ["Escape", () => fireEvent.keyDown(document.activeElement!, { key: "Escape" })],
    [
      "leaving for the first routine",
      () => {
        goToLast();
        click("Create my first routine");
      },
    ],
  ] as const)("%s marks it, so it never comes back", async (_, leave) => {
    await start();
    expect(tour()).toBeInTheDocument();
    leave();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stored()).toEqual(SEEN);
    cleanup();
    await start();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the tips dismissed and the news seen before", async () => {
    localStorage.setItem(
      "sportime.help",
      JSON.stringify({ tips: ["supersets-editor"], news: ["2026-12-supersets"] }),
    );
    await start();
    click("Skip");
    expect(stored()).toEqual({
      tips: ["supersets-editor", "welcome-tour"],
      news: ["2026-12-supersets"],
    });
  });

  it("a reload in the middle starts it again, from the first step", async () => {
    await start();
    click("Next");
    click("Next");
    cleanup();
    await start();
    expect(tour()).toHaveAccessibleName("Welcome to SporTime");
  });

  it("another new account on the same device does not see it", async () => {
    await start({ account: "one" });
    click("Skip");
    cleanup();
    await start({ account: "two" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows nothing by itself where storage is full or blocked", async () => {
    const full = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(full);
    await start();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    cleanup();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation((name) => {
      if (name === "sportime.help") throw new DOMException("blocked", "SecurityError");
      return null;
    });
    await start();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Still there for whoever asks for it.
    click("Profile");
    click("Welcome tour");
    expect(tour()).toBeInTheDocument();
    click("Skip");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("seen in another tab while it waited here, it does not show", async () => {
    const app = await start({ signingOut: true });
    localStorage.setItem("sportime.help", JSON.stringify(SEEN));
    app.set({ signingOut: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("it waits for what is in progress, and shows after (D5)", () => {
  it("a running workout", async () => {
    const app = await start({ createdAt: null });
    click(/^Start/);
    app.set({ createdAt: NEW });
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(tour()).toBeNull();
    click("Pause");
    click("Exit");
    expect(tour()).toBeInTheDocument();
  });

  it("a training to resume, and then the training itself", async () => {
    await start({ keptTraining: true });
    expect(screen.getByText("Resume your training of \u2068Push\u2069?")).toBeInTheDocument();
    expect(tour()).toBeNull();
    click("Resume");
    expect(screen.getByRole("heading", { level: 1, name: "Push" })).toBeInTheDocument();
    expect(tour()).toBeNull();
    click("Exit");
    expect(tour()).toBeInTheDocument();
  });

  it("a training to resume that is discarded", async () => {
    await start({ keptTraining: true });
    click("Discard");
    expect(tour()).toBeNull();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    expect(tour()).toBeInTheDocument();
  });

  it("a session that is ending here", async () => {
    const app = await start({ signingOut: true });
    expect(tour()).toBeNull();
    app.set({ signingOut: false });
    expect(tour()).toBeInTheDocument();
  });

  it.each(["signingOut", "deletingAccount", "lostChange"] as const)(
    "another tab ending the session (%s)",
    async (otherTabs) => {
      const app = await start({ otherTabs });
      expect(tour()).toBeNull();
      app.set({ otherTabs: "idle" });
      expect(tour()).toBeInTheDocument();
    },
  );

  it("a deletion here: while it is asked, and while it runs", async () => {
    let fail: (error: unknown) => void = () => undefined;
    const deleteAccount = () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      });
    const app = await start({ createdAt: null, deleteAccount });
    click("Profile");
    click("Delete account");
    app.set({ createdAt: NEW });
    expect(screen.getByRole("alertdialog", { name: "Delete account" })).toBeInTheDocument();
    expect(tour()).toBeNull();
    click("Delete my account");
    expect(screen.getByRole("status")).toHaveTextContent(MESSAGES.en.deletingAccount);
    expect(tour()).toBeNull();
    await act(async () => {
      fail(new AuthFailure("cancelled"));
      await Promise.resolve();
    });
    expect(tour()).toBeInTheDocument();
  });

  it("a contact added from a QR, then shows over the contacts", async () => {
    await createFakeDirectoryListing({
      id: "bob",
      name: "Bob Stone",
      email: "bob@example.com",
      photoUrl: null,
    }).list();
    await start({ scanned: "bob@example.com" });
    await act(() => Promise.resolve());
    expect(screen.getByText("Bob Stone")).toBeInTheDocument();
    expect(tour()).toBeNull();
    click("Add contact");
    expect(tour()).toBeNull();
    await act(() => Promise.resolve());
    expect(screen.getByRole("heading", { level: 1, name: "Contacts" })).toBeInTheDocument();
    expect(tour()).toBeInTheDocument();
  });

  it("a contact from a QR that is not added, then shows over the timer", async () => {
    await start({ scanned: "bob@example.com" });
    expect(
      screen.getByRole("heading", { level: 1, name: MESSAGES.en.addFromQr }),
    ).toBeInTheDocument();
    expect(tour()).toBeNull();
    click(/^(Cancel|Back)$/);
    expect(tour()).toBeInTheDocument();
  });

  it("a routine being written", async () => {
    const app = await start({ createdAt: null });
    click("Profile");
    click("Routines");
    click("New routine");
    const name = screen.getByRole("textbox", { name: "Routine name" });
    fireEvent.change(name, { target: { value: "Legs" } });
    app.set({ createdAt: NEW });
    expect(tour()).toBeNull();
    expect(name).toHaveValue("Legs");
    click("Cancel");
    expect(tour()).toBeInTheDocument();
  });

  it("a routine being shared", async () => {
    await createFakeRoutineLibrary("new").save(PUSH);
    const app = await start({ createdAt: null });
    click("Profile");
    click("Routines");
    click(/^\u2068Push\u2069 /);
    click("Share \u2068Push\u2069");
    app.set({ createdAt: NEW });
    expect(screen.getByRole("heading", { level: 1, name: "Share routine" })).toBeInTheDocument();
    expect(tour()).toBeNull();
    click("Back");
    expect(tour()).toBeInTheDocument();
  });

  it("goes while another tab ends the session, and comes back on the same step", async () => {
    const app = await start();
    click("Next");
    app.set({ otherTabs: "deletingAccount" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stored()).toEqual({ tips: [], news: [] });
    app.set({ otherTabs: "idle" });
    expect(tour()).toHaveAccessibleName("Timers");
  });
});

describe("with What's new pending (D5)", () => {
  it("the tour goes first, alone in that start; What's new shows in the next", async () => {
    later.entries = [LATER];
    await start();
    expect(tour()).toBeInTheDocument();
    expect(sheet()).toBeNull();
    click("Skip");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    cleanup();
    await start();
    expect(tour()).toBeNull();
    expect(within(sheet()!).getAllByRole("listitem")).toHaveLength(1);
  });

  it("What's new does not take the turn of a tour that waits", async () => {
    later.entries = [LATER];
    const app = await start({ signingOut: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    app.set({ signingOut: false });
    expect(tour()).toBeInTheDocument();
    expect(sheet()).toBeNull();
  });
});

describe("the first routine (S4, D6)", () => {
  it("opens the editor of a new routine, which saves it", async () => {
    await start();
    goToLast();
    click("Create my first routine");
    expect(screen.getByRole("heading", { level: 1, name: "New routine" })).toHaveFocus();
    fireEvent.change(screen.getByRole("textbox", { name: "Routine name" }), {
      target: { value: "Legs" },
    });
    click("Save routine");
    expect(
      within(screen.getByRole("list", { name: "Routines" })).getByText(/Legs/),
    ).toBeInTheDocument();
  });

  it("is not offered where routines are not available", async () => {
    await start({ withRoutines: false });
    goToLast();
    expect(inDialog()).toEqual(["Back", "Go to the app"]);
    click("Go to the app");
    expect(button(/^Start/)).toBeInTheDocument();
  });

  it("is offered to a new account whose routines are still loading", async () => {
    await start({ routinesLoading: true });
    goToLast();
    expect(inDialog()).toEqual(["Back", "Go to the app", "Create my first routine"]);
  });

  it("is not called the first to an account known to have routines", async () => {
    await createFakeRoutineLibrary("new").save(PUSH);
    await start();
    goToLast();
    expect(inDialog()).toEqual(["Back", "Go to the app"]);
  });
});

describe("Profile's Welcome tour (S3, D7)", () => {
  it("shows it to anyone, seen or not, and goes back to Profile", async () => {
    localStorage.setItem("sportime.help", JSON.stringify({ tips: ["welcome-tour"], news: [] }));
    await start({ createdAt: null });
    click("Profile");
    for (const leave of ["Skip", "Go to the app", "Escape"]) {
      button("Welcome tour").focus();
      click("Welcome tour");
      expect(tour()).toHaveAccessibleName("Welcome to SporTime");
      if (leave === "Escape") fireEvent.keyDown(document.activeElement!, { key: "Escape" });
      else {
        if (leave === "Go to the app") goToLast();
        click(leave);
      }
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
      expect(button("Welcome tour")).toHaveFocus();
    }
  });

  it("gives the focus back even where a click does not focus a button", async () => {
    await start({ createdAt: null });
    click("Profile");
    click("Welcome tour");
    click("Skip");
    expect(button("Welcome tour")).toHaveFocus();
  });

  it("offers the first routine to someone without routines", async () => {
    await start({ createdAt: null });
    click("Profile");
    click("Welcome tour");
    goToLast();
    click("Create my first routine");
    expect(screen.getByRole("heading", { level: 1, name: "New routine" })).toBeInTheDocument();
  });

  it("does not offer it to someone with routines", async () => {
    await createFakeRoutineLibrary("new").save(PUSH);
    await start({ createdAt: null });
    click("Profile");
    click("Welcome tour");
    goToLast();
    expect(inDialog()).toEqual(["Back", "Go to the app"]);
  });

  it("does not offer it while it is not known whether there are any", async () => {
    await start({ createdAt: null, routinesLoading: true });
    click("Profile");
    click("Welcome tour");
    goToLast();
    expect(inDialog()).toEqual(["Back", "Go to the app"]);
  });

  it("seen from there before the account's date arrives, What's new never opens over it (D5)", async () => {
    const app = await start({ createdAt: null });
    click("Profile");
    click("Welcome tour");
    app.set({ createdAt: EXISTING });
    expect(tour()).toBeInTheDocument();
    expect(sheet()).toBeNull();
    click("Skip");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    cleanup();
    await start({ createdAt: EXISTING });
    expect(sheet()).toBeInTheDocument();
  });

  it("seen from there while it waited, it does not show again, nor What's new after it", async () => {
    later.entries = [LATER];
    await start({ keptTraining: true });
    click("Profile");
    click("Welcome tour");
    click("Skip");
    click("Discard");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
