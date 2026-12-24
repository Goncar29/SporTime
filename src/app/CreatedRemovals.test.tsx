import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFirestoreHistoryLog } from "../history/infrastructure/firestoreHistoryLog";
import { createLocalStorageHistoryOutboxes } from "../history/infrastructure/historyOutboxStores";
import { device } from "../history/infrastructure/testing/deviceFirestore";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFirestoreRoutineLibrary } from "../routines/infrastructure/firestoreRoutineLibrary";
import { createLocalStorageSeenRoutines } from "../routines/infrastructure/localStorageSeenRoutines";
import { createLocalStorageRoutineOutbox } from "../routines/infrastructure/routineOutboxStores";
import { createLocalStorageOutboxStore } from "../shared/infrastructure/localStorageOutboxStore";
import { createInboxReceiver } from "../sharing/application/receiveInbox";
import { createFirestoreInboxReader } from "../sharing/infrastructure/firestoreInboxReader";
import { createAppUpdater } from "../update/application/appUpdater";
import { UpdateProvider } from "../update/ui/UpdateProvider";
import { createFirestoreWorkoutLibrary } from "../workouts/infrastructure/firestoreWorkoutLibrary";
import { createLocalStorageWorkoutOutbox } from "../workouts/infrastructure/workoutOutboxStores";
import { App } from "./App";

/**
 * What the user sees of a saved workout, a routine or a session removed here and not yet sent
 * (durable-removals S2, S3, D5): the whole App with the real adapters, over a Firestore in memory
 * that keeps nothing of a page whose start-up never ended.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("../history/infrastructure/testing/deviceFirestore")).firestoreModule,
);

const NOW = new Date(2026, 11, 10, 12).getTime();
const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

const settle = () =>
  act(async () => {
    for (let round = 0; round < 12; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });
const now = async (change: () => void) => {
  act(change);
  await settle();
};
const at = (collection: string, id: string) => `users/u1/${collection}/${id}`;
const never = () => new Promise<void>(() => undefined);
const notReady = () => new Promise<boolean>(() => undefined);

/** Loads the app as a page of this device. */
function openApp(whenReady: () => Promise<boolean> = device.whenStarted) {
  const db = {} as never;
  const wiring = { whenReady, wait: never };
  const routines = createFirestoreRoutineLibrary(db, "u1", {
    ...createLocalStorageRoutineOutbox("u1"),
    ...wiring,
  });
  render(
    <I18nProvider store={{ get: () => "en", set: () => undefined }} browserLanguages={["en"]}>
      <UpdateProvider updater={createAppUpdater(() => undefined)}>
        <App
          timer={{
            clock: { now: () => NOW },
            cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
            voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
            soundStore: { get: () => null, set: vi.fn() },
            screenAwake: { acquire: vi.fn(), release: vi.fn() },
          }}
          workouts={createFirestoreWorkoutLibrary(db, "u1", {
            ...createLocalStorageWorkoutOutbox("u1"),
            ...wiring,
          })}
          history={createFirestoreHistoryLog(db, "u1", {
            ...createLocalStorageHistoryOutboxes("u1"),
            ...wiring,
          })}
          routines={routines}
          receiving={createInboxReceiver({ inbox: createFirestoreInboxReader(db, "u1"), routines })}
          seenRoutines={createLocalStorageSeenRoutines("u1")}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>,
  );
}
const reopen = async (options?: { stalled?: boolean }, whenReady?: () => Promise<boolean>) => {
  cleanup();
  device.reload(options);
  openApp(whenReady);
  await settle();
};

const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const tab = (name: RegExp) => {
  fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name }));
};
const type = (label: string, value: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
};
const alerts = () => screen.queryAllByRole("alert").map(({ textContent }) => textContent);
const rows = () => screen.queryAllByRole("listitem").map(({ textContent }) => textContent ?? "");
const confirmDelete = () =>
  now(() => {
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
  });

const config = {
  mode: "tabata",
  prepareSeconds: 10,
  workSeconds: 20,
  restSeconds: 10,
  rounds: 8,
  sets: 1,
  setRestSeconds: 0,
};
const workout = (name: string, hoursAgo = 1) => ({
  name,
  config,
  createdAt: NOW - hoursAgo * HOUR,
});
const routine = (name: string, exercises = "Bench press\t8\t\t\t\t") => ({
  name,
  stages: [{ exercises }],
  createdAt: NOW - HOUR,
});
const session = (name: string, finishedAt: number, weight = 50) => ({
  routine: name,
  exercises: `Bench press\t8x${String(weight)}kg`,
  finishedAt,
  activeMs: 1_800_000,
});
const openRoutines = () => {
  tab(/^Profile/);
  press(/^Routines/);
};
/** The history is read when it is opened. */
const openHistory = () =>
  now(() => {
    tab(/^History/);
  });
const screens = {
  workouts: { open: () => tab(/^Saved/), remove: "Delete Gone", document: workout("Gone") },
  routines: { open: openRoutines, remove: /^Delete .*Gone/, document: routine("Gone") },
  routineSessions: {
    open: () => tab(/^History/),
    remove: /^Delete session of/,
    document: session("Gone", NOW - HOUR),
  },
};

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe.each(Object.entries(screens))(
  "one of %s removed here",
  (kind, { open, remove, document: stored }) => {
    const collection = kind === "routineSessions" ? "history" : kind;

    it("while the start-up stalls does not come back once the app was closed (S2)", async () => {
      device.serverSets(at(collection, "x"), stored);
      createLocalStorageOutboxStore(`sportime.outbox.${kind}.u1`).put?.({ id: "x", draft: stored });
      await reopen({ stalled: true });
      open();
      expect(rows()).toEqual([expect.stringContaining("Gone")]);
      press(remove);
      await confirmDelete();
      expect(rows()).toEqual([]);

      await reopen();
      open();
      await settle();
      expect(device.stored(at(collection, "x"))).toBeUndefined();
      expect(rows()).toEqual([]);
      expect(alerts()).toEqual([]);
    });
  },
);

describe("a session removed here and not sent yet (S3)", () => {
  /** Two sessions this week and one, the best, the week before; that one is removed. */
  const removeBest = async () => {
    device.serverSets(at("history", "a"), session("Push", NOW - HOUR));
    device.serverSets(at("history", "best"), session("Best", NOW - WEEK, 100));
    openApp(notReady);
    await settle();
    await openHistory();
    expect(screen.getByText("2 weeks in a row")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /^Delete session of/ })[1]!);
    await confirmDelete();
    expect(device.stored(at("history", "best"))).toBeDefined();
  };

  it("is out of the list, the streak, the calendar, the progress and the records", async () => {
    await removeBest();
    for (const reloaded of [false, true]) {
      if (reloaded) {
        await reopen({}, notReady);
        await openHistory();
      }
      expect(rows()).toEqual([expect.stringContaining("Push")]);
      expect(screen.getByText("1 week in a row")).toBeInTheDocument();
      press("Calendar");
      expect(screen.getAllByRole("button", { name: /^December \d+/ })).toHaveLength(1);
      press("Progress");
      expect(document.body).toHaveTextContent("50 kg");
      expect(document.body).not.toHaveTextContent("100 kg");
      press("Sessions");
    }
  });

  it("is neither the last time nor the record of a training", async () => {
    device.serverSets(at("routines", "push"), routine("Push"));
    device.serverSets(at("history", "best"), session("Best", NOW - 2 * HOUR, 100));
    device.serverSets(at("history", "a"), session("Push", NOW - 3 * HOUR, 50));
    openApp(notReady);
    await settle();
    await openHistory();
    fireEvent.click(screen.getAllByRole("button", { name: /^Delete session of/ })[0]!);
    await confirmDelete();
    openRoutines();
    press(/^Edit .*Push/);
    press("Cancel");
    fireEvent.click(within(screen.getByRole("list", { name: "Routines" })).getByText(/Push/));
    press(/^Train /);
    await settle();
    expect(screen.getByText("Last time: 8 × 50 kg")).toBeInTheDocument();
    expect(screen.getByText(/^Record:/)).toHaveTextContent(/^Record: 50 kg/);
  });

  it("leaves a full history known as such: older ones are still said and counted", async () => {
    // A hundred, the most that are read, over ten weeks, and one more in each of two before.
    for (let index = 0; index < 100; index += 1) {
      const finishedAt = NOW - HOUR - Math.floor(index / 10) * WEEK - (index % 10) * 1_000;
      device.serverSets(
        at("history", `s${String(index).padStart(3, "0")}`),
        session("Push", finishedAt),
      );
    }
    device.serverSets(at("history", "older"), session("Older", NOW - HOUR - 10 * WEEK));
    device.serverSets(at("history", "oldest"), session("Oldest", NOW - HOUR - 11 * WEEK));
    openApp(notReady);
    await settle();
    await openHistory();
    expect(screen.getByText("12 weeks in a row")).toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText(/^Delete session of/)[0]!);
    await now(() => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByText("Delete"));
    });
    expect(screen.getByText("12 weeks in a row")).toBeInTheDocument();
    press("Progress");
    expect(screen.getAllByText(/last 100/).length).toBeGreaterThan(0);
    await reopen({}, notReady);
    await openHistory();
    expect(screen.getAllByLabelText(/^Delete session of/)).toHaveLength(100);
    expect(screen.getByText("12 weeks in a row")).toBeInTheDocument();
  });
});

describe("a routine or a workout removed here and not sent yet (S3, D4, D5)", () => {
  it("is not saved by an editor left open on it in another tab, which says so", async () => {
    device.serverSets(at("routines", "x"), routine("Legs"));
    openApp(notReady);
    await settle();
    openRoutines();
    press(/^Edit .*Legs/);
    await now(() => {
      const other = createFirestoreRoutineLibrary({} as never, "u1", {
        ...createLocalStorageRoutineOutbox("u1"),
        whenReady: notReady,
        wait: never,
      });
      other.subscribe(
        () => undefined,
        () => undefined,
      );
      void other.remove("x");
    });
    type("Routine name", "Arms");
    await now(() => {
      press("Save changes");
    });
    expect(alerts()).toEqual(["That routine no longer exists: it was deleted on another device."]);
    // Nobody told this tab yet: it hides the routine with the next change it hears of.
    expect(device.stored(at("routines", "x"))).toEqual(routine("Legs"));
    expect(device.taken()).toEqual([]);
  });

  it("is not received again from its copy in the inbox, nor counted as new, and both go", async () => {
    const receivedFrom = { uid: "bob", name: "Bob", email: "bob@example.com" };
    const legs = routine("Legs");
    device.serverSets(at("routines", "x"), { ...legs, receivedFrom });
    openApp(notReady);
    await settle();
    expect(device.stored(at("inbox", "x"))).toBeUndefined();
    openRoutines();
    press(/^Delete .*Legs/);
    await confirmDelete();
    // Its removal from the inbox had failed when it was received.
    device.serverSets(at("inbox", "x"), {
      fromUid: "bob",
      fromName: "Bob",
      fromEmail: "bob@example.com",
      sentAt: NOW - HOUR,
      name: "Legs",
      stages: legs.stages,
    });
    await reopen({}, notReady);
    tab(/^Profile/);
    expect(screen.getByRole("button", { name: /^Routines/ })).toHaveAccessibleName("Routines");
    openRoutines();
    expect(screen.getByText(/^No routines yet/)).toBeInTheDocument();
    expect(device.stored(at("inbox", "x"))).toBeDefined();
    await reopen();
    openRoutines();
    await settle();
    expect(screen.getByText(/^No routines yet/)).toBeInTheDocument();
    expect(device.stored(at("inbox", "x"))).toBeUndefined();
    expect(device.stored(at("routines", "x"))).toBeUndefined();
    await reopen();
    expect(device.stored(at("routines", "x"))).toBeUndefined();
  });

  it("keeps Show more, even when every one shown was removed", async () => {
    for (let index = 0; index < 23; index += 1) {
      const name = `W${String(index).padStart(2, "0")}`;
      device.serverSets(at("workouts", name), workout(name, index + 1));
      device.serverSets(at("routines", name), { ...routine(name), createdAt: NOW - index * HOUR });
    }
    openApp(notReady);
    await settle();
    for (const [open, remove] of [
      [screens.workouts.open, /^Delete W/],
      [openRoutines, /^Delete .*W/],
    ] as const) {
      open();
      // One more than a page is read, so there is one to take the place of the first.
      for (let removed = 0; removed < 21; removed += 1) {
        // By their labels, which is far quicker than by role in a list this long.
        fireEvent.click(screen.getAllByLabelText(remove)[0]!);
        fireEvent.click(within(screen.getByRole("alertdialog")).getByText("Delete"));
      }
      await settle();
      expect(rows()).toEqual([]);
      expect(screen.queryByText(/yet\.|to use them again/)).not.toBeInTheDocument();
      await now(() => {
        press("Show more");
      });
      expect(rows()).toHaveLength(2);
      expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
    }
  });
});
