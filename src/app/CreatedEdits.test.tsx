import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFirestoreHistoryLog } from "../history/infrastructure/firestoreHistoryLog";
import { createLocalStorageHistoryOutboxes } from "../history/infrastructure/historyOutboxStores";
import { device } from "../history/infrastructure/testing/deviceFirestore";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFirestoreRoutineLibrary } from "../routines/infrastructure/firestoreRoutineLibrary";
import { createLocalStorageRoutineOutbox } from "../routines/infrastructure/routineOutboxStores";
import { createLocalStorageOutboxStore } from "../shared/infrastructure/localStorageOutboxStore";
import { createAppUpdater } from "../update/application/appUpdater";
import { UpdateProvider } from "../update/ui/UpdateProvider";
import { createFirestoreWorkoutLibrary } from "../workouts/infrastructure/firestoreWorkoutLibrary";
import { createLocalStorageWorkoutOutbox } from "../workouts/infrastructure/workoutOutboxStores";
import { App } from "./App";

/**
 * What the user sees of a saved workout, a routine or a session edited here and not yet sent, and
 * of an edit that in the end could not be made (durable-edits S2-S4): the whole App with the real
 * adapters, over a Firestore in memory that keeps nothing of a page whose start-up never ended.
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
function openApp(whenReady: () => Promise<boolean> = device.whenStarted, language = "en") {
  const db = {} as never;
  const wiring = { whenReady, wait: never };
  render(
    <I18nProvider
      store={{ get: () => language, set: () => undefined }}
      browserLanguages={[language]}
    >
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
          routines={createFirestoreRoutineLibrary(db, "u1", {
            ...createLocalStorageRoutineOutbox("u1"),
            ...wiring,
          })}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>,
  );
}
const reopen = async (
  options?: { stalled?: boolean },
  whenReady?: () => Promise<boolean>,
  language?: string,
) => {
  cleanup();
  device.reload(options);
  openApp(whenReady, language);
  await settle();
};

const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const tab = (name: RegExp) => {
  fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name }));
};
const type = (label: string | RegExp, value: string) => {
  fireEvent.change(screen.getAllByRole("textbox", { name: label })[0]!, { target: { value } });
};
const alerts = () => screen.queryAllByRole("alert").map(({ textContent }) => textContent);
const rows = () => screen.queryAllByRole("listitem").map(({ textContent }) => textContent ?? "");

const config = {
  mode: "tabata",
  prepareSeconds: 10,
  workSeconds: 20,
  restSeconds: 10,
  rounds: 8,
  sets: 1,
  setRestSeconds: 0,
};
const workout = (name: string) => ({ name, config, createdAt: NOW - HOUR });
const routine = (name: string) => ({
  name,
  stages: [{ exercises: "Bench press\t8\t\t\t\t" }],
  createdAt: NOW - HOUR,
});
const session = (weight: number, finishedAt = NOW - HOUR) => ({
  routine: "Legs",
  exercises: `Bench press\t8x${String(weight)}kg`,
  finishedAt,
  activeMs: 1_800_000,
});
const saveSession = (weight: string) => {
  press("Edit");
  type(/^Weight/, weight);
  press("Save changes");
  return now(() => {
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Save changes" }),
    );
  });
};
/** How each kind is opened and edited; the version before says 1 or 50, and the edited 2 or 60. */
const screens = {
  workouts: {
    held: "workouts",
    before: workout("Legs"),
    elsewhere: workout("Other"),
    open: () => now(() => tab(/^Saved/)),
    edit: async () => {
      press("Edit Legs");
      type("Workout name", "Arms");
      await now(() => press("Save changes"));
      tab(/^Saved/);
    },
    shown: () => rows().join(),
    afterEdit: /Arms/,
    stored: { name: "Arms" },
    label: "\u2068Legs\u2069",
    notFound: "That workout no longer exists: it was deleted on another device.",
  },
  routines: {
    held: "routines",
    before: routine("Legs"),
    elsewhere: routine("Other"),
    open: async () => {
      await now(() => tab(/^Profile/));
      await now(() => press(/^Routines/));
    },
    edit: async () => {
      press(/^Edit .*Legs/);
      type("Routine name", "Arms");
      await now(() => press("Save changes"));
    },
    shown: () => rows().join(),
    afterEdit: /Arms/,
    stored: { name: "Arms" },
    label: "\u2068Legs\u2069",
    notFound: "That routine no longer exists: it was deleted on another device.",
  },
  history: {
    held: "routineSessions",
    before: session(50),
    elsewhere: session(70),
    open: () => now(() => tab(/^History/)),
    edit: async () => {
      press(/^Open .*Legs/);
      await saveSession("60");
      press("Back");
    },
    shown: () => {
      press("Progress");
      const text = document.body.textContent ?? "";
      press("Sessions");
      return text;
    },
    afterEdit: /60 kg/,
    stored: { exercises: "Bench press\t8x60kg" },
    label: "\u2068Legs\u2069 of Dec 10, 2026, 11:00 AM",
    notFound: "That workout no longer exists: it was deleted on another device.",
  },
};
type Kind = keyof typeof screens;
const kinds = Object.keys(screens) as Kind[];

/** A page whose start-up stalls, showing an item held from an earlier visit that another tab sent. */
const stalledOver = async (kind: Kind) => {
  const { before, held } = screens[kind];
  device.serverSets(at(kind, "x"), before);
  const outbox = createLocalStorageOutboxStore(`sportime.outbox.${held}.u1`);
  outbox.put?.({ id: "x", draft: before });
  await reopen({ stalled: true });
  await screens[kind].open();
  outbox.remove?.("x");
};
const changed = (what: string) =>
  `We couldn't save your changes to ${what}: it was changed elsewhere meanwhile, and that version stays. Check it, and edit it again if needed.`;

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe.each(kinds)("one of %s edited here", (kind) => {
  const { open, edit, shown, afterEdit, stored, label, before, elsewhere, notFound } =
    screens[kind];

  it("while the start-up stalls shows the edit, and keeps it once the app was closed (S2)", async () => {
    await stalledOver(kind);
    await edit();
    expect(shown()).toMatch(afterEdit);
    await reopen({ stalled: true });
    await open();
    expect(shown()).toMatch(afterEdit);
    expect(device.stored(at(kind, "x"))).toEqual(before);

    await reopen();
    await open();
    expect(device.stored(at(kind, "x"))).toMatchObject(stored);
    expect(shown()).toMatch(afterEdit);
    expect(alerts()).toEqual([]);
  });

  it("and changed elsewhere is told once the app is opened again, until dismissed (S4)", async () => {
    await stalledOver(kind);
    await edit();
    device.serverSets(at(kind, "x"), elsewhere);
    for (const visit of ["first", "second"]) {
      await reopen();
      await open();
      expect(alerts(), visit).toEqual([changed(label)]);
    }
    expect(device.stored(at(kind, "x"))).toEqual(elsewhere);
    press(`Dismiss the notice for ${label}`);
    expect(alerts()).toEqual([]);
    await reopen();
    await open();
    expect(alerts()).toEqual([]);
  });

  it("is told the same in Spanish", async () => {
    await stalledOver(kind);
    await edit();
    device.serverSets(at(kind, "x"), null);
    await reopen({}, undefined, "es");
    if (kind === "workouts") tab(/^Guardados/);
    else if (kind === "history") tab(/^Historial/);
    else {
      await now(() => tab(/^Perfil/));
      press(/^Rutinas/);
    }
    await settle();
    expect(alerts()).toEqual([
      expect.stringMatching(
        /^No pudimos guardar tus cambios en \u2068Legs\u2069.*: se borró en otro lugar\.$/,
      ),
    ]);
    press(/^Cerrar el aviso de \u2068Legs\u2069/);
    expect(alerts()).toEqual([]);
  });

  it("told where it was made is not told again, there or after a reload (S4)", async () => {
    for (const how of ["changed", "deleted"] as const) {
      localStorage.clear();
      device.reset();
      await stalledOver(kind);
      await edit();
      device.serverSets(at(kind, "x"), how === "changed" ? elsewhere : null);
      device.start();
      await settle();
      const said =
        how === "deleted"
          ? notFound
          : "It was changed elsewhere meanwhile: that version stays, and yours was not saved.";
      expect(alerts(), how).toHaveLength(1);
      expect(alerts()[0], how).toContain(said);
      await reopen();
      await open();
      expect(alerts(), how).toEqual([]);
    }
  });

  it("is told though its screen was left before the answer came, also after a reload (S4)", async () => {
    await stalledOver(kind);
    await edit();
    await now(() => tab(/^Profile/));
    device.serverSets(at(kind, "x"), elsewhere);
    device.start();
    await settle();
    await open();
    expect(alerts()).toEqual([changed(label)]);
    await reopen();
    await open();
    expect(alerts()).toEqual([changed(label)]);
  });
});

it("a workout's edit that could not be made is told on the Timer too, where it was edited (S4)", async () => {
  await stalledOver("workouts");
  await screens.workouts.edit();
  device.serverSets(at("workouts", "x"), screens.workouts.elsewhere);
  await reopen();
  expect(alerts()).toEqual([changed("\u2068Legs\u2069")]);
  press("Dismiss the notice for \u2068Legs\u2069");
  expect(alerts()).toEqual([]);
  await now(() => tab(/^Saved/));
  expect(alerts()).toEqual([]);
});

it.each([true, false])(
  "two edits of a held session changed elsewhere since are told once, History left: %s (S4)",
  async (left) => {
    device.serverSets(at("history", "x"), session(50));
    openApp();
    await settle();
    createLocalStorageOutboxStore("sportime.outbox.routineSessions.u1").put?.({
      id: "x",
      draft: session(50),
    });
    await reopen({ stalled: true });
    await screens.history.open();
    await screens.history.edit();
    press(/^Open .*Legs/);
    await saveSession("65");
    press("Back");
    if (left) await now(() => tab(/^Profile/));
    device.serverSets(at("history", "x"), session(70));
    device.start();
    await settle();
    if (left) await screens.history.open();
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]).toContain("changed elsewhere meanwhile");
    expect(device.stored(at("history", "x"))).toEqual(session(70));
  },
);

it("two edits of a session, one before History was left and one after, are told once (S4)", async () => {
  device.serverSets(at("history", "x"), session(50));
  openApp();
  await settle();
  await screens.history.open();
  device.goOffline();
  await screens.history.edit();
  await now(() => tab(/^Profile/));
  await screens.history.open();
  press(/^Open .*Legs/);
  await saveSession("65");
  press("Back");
  device.serverSets(at("history", "x"), null);
  device.goOnline();
  await settle();
  expect(alerts()).toHaveLength(1);
});

it("two edits of a session never sent, refused after History was left and opened again, are told once (S4)", async () => {
  createLocalStorageOutboxStore("sportime.outbox.routineSessions.u1").put?.({
    id: "x",
    draft: session(50),
  });
  await reopen({ stalled: true });
  await screens.history.open();
  await screens.history.edit();
  await now(() => tab(/^Profile/));
  await screens.history.open();
  press(/^Open .*Legs/);
  await saveSession("65");
  press("Back");
  device.refuse(() => true);
  device.start();
  await settle();
  expect(alerts()).toHaveLength(1);
});

it("a workout's edit refused while another one runs is told once back on the Timer (S4)", async () => {
  await stalledOver("workouts");
  await screens.workouts.edit();
  await now(() => tab(/^Timer/));
  await now(() => press(/^Start/));
  device.serverSets(at("workouts", "x"), screens.workouts.elsewhere);
  device.start();
  await settle();
  expect(alerts()).toEqual([]);
  // The app is closed before it ends.
  await reopen();
  expect(alerts()).toEqual([changed("\u2068Legs\u2069")]);
});

it("a notice another tab leaves or lets go shows and goes here too (S4)", async () => {
  openApp();
  await settle();
  const key = "sportime.outbox.unmadeWorkoutEdits#x.u1";
  const tell = (value: string | null) =>
    now(() => {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: value }));
    });
  const draft = { id: "x", name: "Legs", why: "refused", since: "" };
  await tell(JSON.stringify({ id: "x", draft }));
  expect(alerts()).toEqual([
    "We couldn't save your changes to \u2068Legs\u2069: the server refused them.",
  ]);
  await tell(null);
  expect(alerts()).toEqual([]);
});

describe("a session edited here and not sent yet (S3)", () => {
  it("counts as edited in the detail, the calendar, the streak and the records, also after a reload", async () => {
    device.serverSets(at("history", "x"), session(50));
    device.serverSets(at("history", "y"), session(40, NOW - WEEK - HOUR));
    openApp(notReady);
    await settle();
    await now(() => tab(/^History/));
    fireEvent.click(screen.getAllByRole("button", { name: /^Open / })[0]!);
    await saveSession("60");
    press("Back");
    for (const reloaded of [false, true]) {
      if (reloaded) {
        await reopen({}, notReady);
        await now(() => tab(/^History/));
      }
      expect(screen.getByText("2 weeks in a row")).toBeInTheDocument();
      press("Progress");
      expect(document.body).toHaveTextContent("60 kg");
      expect(document.body).not.toHaveTextContent("50 kg");
      press("Calendar");
      expect(screen.getAllByRole("button", { name: /^December \d+/ })).toHaveLength(2);
      press("Sessions");
      fireEvent.click(screen.getAllByRole("button", { name: /^Open / })[0]!);
      expect(screen.getByText("Edited")).toBeInTheDocument();
      expect(screen.getByRole("table")).toHaveTextContent("60 kg");
      press("Back");
    }
    expect(device.stored(at("history", "x"))).toEqual(session(50));
  });

  it("is the last time and the record of a training of a routine edited too", async () => {
    device.serverSets(at("history", "x"), session(50));
    device.serverSets(at("routines", "x"), routine("Legs"));
    openApp(notReady);
    await settle();
    await now(() => tab(/^History/));
    await screens.history.edit();
    await screens.routines.open();
    await screens.routines.edit();
    fireEvent.click(within(screen.getByRole("list", { name: "Routines" })).getByText(/Arms/));
    press(/^Train /);
    await settle();
    expect(screen.getByText("Last time: 8 × 60 kg")).toBeInTheDocument();
    expect(screen.getByText(/^Record:/)).toHaveTextContent(/^Record: 60 kg/);
  });
});
