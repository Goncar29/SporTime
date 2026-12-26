import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OtherTabsStatus } from "../../account/application/ports";
import { App } from "../../app/App";
import { isolate } from "../../i18n/messages/isolate";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { RoutineLibrary } from "../../routines/application/ports";
import type { Routine } from "../../routines/domain/routine";
import { createFakeRoutineLibrary } from "../../routines/infrastructure/fakeRoutineLibrary";
import { createAppUpdater } from "../../update/application/appUpdater";
import { UpdateProvider } from "../../update/ui/UpdateProvider";
import { createFakeWorkoutLibrary } from "../../workouts/infrastructure/fakeWorkoutLibrary";
import type { HistoryLog, MuscleCorrections, WeightSteps } from "../application/ports";
import type { MuscleCorrection } from "../domain/muscles/corrections";
import type { HistoryEntry } from "../domain/historyEntry";
import type { WeightStep } from "../domain/weightStep";
import { createFakeHistoryLog } from "../infrastructure/fakeHistoryLog";
import {
  createFakeMuscleCorrections,
  fakeCorrectionsReadKey,
} from "../infrastructure/fakeMuscleCorrections";
import { createFakeWeightSteps, fakeWeightStepsReadKey } from "../infrastructure/fakeWeightSteps";

/** "My exercises" in Profile (muscle-map T4b; S4, D13), through the whole App, which wires it. */

const routine = (id: string, createdAt: number, ...names: string[]): Routine => ({
  id,
  name: id,
  createdAt,
  stages: [{ exercises: names.map((name) => ({ name })) }],
});
const session = (id: string, finishedAt: number, ...names: string[]): HistoryEntry => ({
  id,
  routine: "Push",
  exercises: names.map((name) => ({ name, sets: [{ reps: 8 }] })),
  finishedAt,
  activeMs: 1_800_000,
});

const TEXT = {
  en: {
    profile: "Profile",
    title: "My exercises",
    edit: (name: string) => `Edit ${isolate(name)}'s muscles`,
    filter: "Only the ones not recognised",
  },
  es: {
    profile: "Perfil",
    title: "Mis ejercicios",
    edit: (name: string) => `Editar músculos de ${isolate(name)}`,
    filter: "Solo los no reconocidos",
  },
};
type Language = keyof typeof TEXT;

interface Stored {
  routines?: Routine[];
  sessions?: HistoryEntry[];
  corrections?: MuscleCorrection[];
}

interface Stores {
  routines: RoutineLibrary;
  history: HistoryLog;
  corrections: MuscleCorrections;
  steps?: WeightSteps;
}

/** The device's stores, some of whose functions a test replaces. */
function stores({ routines = [], sessions = [], corrections = [] }: Stored = {}): Stores {
  const put = (list: string, value: unknown) => {
    localStorage.setItem(`sportime.${list}.u1`, JSON.stringify(value));
  };
  put("fakeRoutines", routines);
  put("fakeHistory", sessions);
  put(
    "fakeExerciseMuscles",
    corrections.map(({ key, ...muscles }) => ({ id: key, key, ...muscles })),
  );
  return {
    routines: createFakeRoutineLibrary("u1"),
    history: createFakeHistoryLog("u1"),
    corrections: createFakeMuscleCorrections("u1"),
  };
}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

/** Presses a button that has the focus, as a browser gives it to the one clicked. */
function press(name: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) {
  const button = scope.getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
  return button;
}

/** The app, on Profile. */
function openProfile(
  { routines, history, corrections, steps }: Omit<Stores, "corrections"> & Partial<Stores>,
  language: Language = "en",
) {
  const timer = {
    clock: { now: () => 0 },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const workouts = createFakeWorkoutLibrary("u1");
  const store = { get: () => language, set: () => undefined };
  const updater = createAppUpdater(() => undefined);
  const tree = (otherTabs: OtherTabsStatus) => (
    <I18nProvider store={store} browserLanguages={["en"]}>
      <UpdateProvider updater={updater}>
        <App
          timer={timer}
          workouts={workouts}
          history={history}
          routines={routines}
          muscleCorrections={corrections}
          weightSteps={steps}
          otherTabs={otherTabs}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>
  );
  const { rerender } = render(tree("idle"));
  press(TEXT[language].profile);
  return {
    otherTabs: (status: OtherTabsStatus) => {
      rerender(tree(status));
    },
  };
}

/** Opens My exercises, with everything the stores answer at once already read. */
async function open(given: Stores, language: Language = "en") {
  const app = openProfile(given, language);
  press(TEXT[language].title);
  await settle();
  return app;
}

const main = () => within(screen.getByRole("main"));
const rows = () =>
  main()
    .queryAllByRole("listitem")
    .map((row) => [...row.querySelectorAll("[data-part]")].map((part) => part.textContent));
const names = () => rows().map(([name]) => name);
const pencil = (name: string) => main().getByRole("button", { name: TEXT.en.edit(name) });
const filter = (language: Language = "en") =>
  main().getByRole("checkbox", { name: TEXT[language].filter });
const status = () => main().getByRole("status").textContent;
const alerts = () =>
  main()
    .queryAllByRole("alert")
    .map((alert) => alert.textContent);
const dialog = () => within(screen.getByRole("dialog"));
const mark = (muscle: string, option: string) => {
  const group = dialog().getByRole("group", { name: muscle });
  fireEvent.click(within(group).getByRole("radio", { name: option }));
};
/** Sets a muscle for an exercise from its ✎. */
const correct = (name: string, muscle: string) => {
  press(TEXT.en.edit(name));
  mark(muscle, "Primary");
  press("Save", dialog());
};
/** Has the fake store look again at how it is read: "loading", "cached", "failed" or answered. */
const correctionsRead = (how: string) => {
  localStorage.setItem(fakeCorrectionsReadKey("u1"), how);
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: fakeCorrectionsReadKey("u1") }));
  });
};

const READING =
  "Reading your routines and your whole history: some exercises may still be missing.";
const HISTORY_FAILED = "We couldn't read your whole history, so some exercises may be missing.";
const ROUTINES_FAILED = "We couldn't read all your routines, so some exercises may be missing.";

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("the list", () => {
  it("opens from Profile with every exercise of all the routines and the whole history, and goes back", async () => {
    // More than the 20 routines and the 100 sessions the other screens read.
    const given = stores({
      routines: Array.from({ length: 25 }, (_, at) => routine(`r${at}`, 100 + at, `Move ${at}`)),
      sessions: Array.from({ length: 130 }, (_, at) => session(`s${at}`, 1_000 + at, `Done ${at}`)),
    });
    await open(given);
    expect(screen.getByRole("heading", { level: 1, name: "My exercises" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    expect(names()).toHaveLength(155);
    expect(names()).toEqual(expect.arrayContaining(["Move 0", "Move 24", "Done 0", "Done 129"]));
    expect(status()).toBe("155 exercises");
    press("Back");
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toHaveFocus();
  });

  it("shows each one's muscles by role and where they come from, in alphabetical order, once for each key by its latest name", async () => {
    const given = stores({
      routines: [routine("Push", 10, "press banca", "Zumba")],
      sessions: [session("s1", 20, "Press Banca", "!!!", "Malabares")],
      corrections: [{ key: "malabares", primary: ["forearms", "biceps"], secondary: ["calves"] }],
    });
    await open(given);
    expect(rows()).toEqual([
      ["!!!", "not recognised"],
      ["Malabares", "Primary: Biceps, Forearms", "Secondary: Calves", "yours"],
      ["Press Banca", "Primary: Chest", "Secondary: Shoulders, Triceps", "automatic"],
      ["Zumba", "not recognised"],
    ]);
    // A name with no letters or digits cannot be corrected (D8).
    expect(
      main()
        .getAllByRole("button", { name: /^Edit .*muscles$/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Malabares", "Press Banca", "Zumba"].map((name) => TEXT.en.edit(name)));
  });

  it("says there are none once all was read", async () => {
    await open(stores());
    expect(status()).toBe(
      "No exercises yet. They show up here when you add them to a routine or train one.",
    );
    expect(main().queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("is not offered without a place for the corrections", () => {
    const { routines, history } = stores();
    openProfile({ routines, history });
    expect(screen.queryByRole("button", { name: "My exercises" })).not.toBeInTheDocument();
  });

  it("has its own help", async () => {
    await open(stores());
    press("Help: My exercises");
    expect(screen.getByRole("dialog", { name: "My exercises" })).toBeInTheDocument();
  });
});

describe("a list that may lack some exercises says so", () => {
  const given = () =>
    stores({ routines: [routine("Push", 1, "Remo")], sessions: [session("s1", 2, "Zumba")] });

  it("while the history is being read, showing the ones known", async () => {
    const kept = given();
    let answer: (entries: HistoryEntry[]) => void = () => undefined;
    const listAll = () =>
      new Promise<HistoryEntry[]>((resolve) => {
        answer = resolve;
      });
    await open({ ...kept, history: { ...kept.history, listAll } });
    expect(names()).toEqual(["Remo"]);
    expect(status()).toBe(READING);
    fireEvent.click(filter());
    // Remo is recognised, but others may come: it does not say that none is left.
    expect(names()).toEqual([]);
    expect(status()).toBe(READING);
    fireEvent.click(filter());
    const entries = await kept.history.listAll();
    await act(async () => {
      answer(entries);
      await Promise.resolve();
    });
    expect(names()).toEqual(["Remo", "Zumba"]);
    expect(status()).toBe("2 exercises");
  });

  it("while the routines are being read", async () => {
    const kept = given();
    let answer: () => void = () => undefined;
    const subscribe: RoutineLibrary["subscribe"] = (onData, onError, newest) => {
      // The App's own read, for a few of them, is another one.
      if (newest !== undefined) return kept.routines.subscribe(onData, onError, newest);
      answer = () => {
        kept.routines.subscribe(onData, onError);
      };
      return () => undefined;
    };
    await open({ ...kept, routines: { ...kept.routines, subscribe } });
    expect(names()).toEqual(["Zumba"]);
    expect(status()).toBe(READING);
    act(() => {
      answer();
    });
    expect(names()).toEqual(["Remo", "Zumba"]);
    expect(status()).toBe("2 exercises");
  });

  it("when the history cannot be read, as offline, with the reason, until trying again works", async () => {
    const kept = given();
    const listAll = vi
      .fn(() => kept.history.listAll())
      .mockRejectedValueOnce(Object.assign(new Error("offline"), { code: "unavailable" }));
    await open({ ...kept, history: { ...kept.history, listAll } });
    expect(names()).toEqual(["Remo"]);
    expect(alerts()).toEqual([`${HISTORY_FAILED} Can't reach the server. Try again in a while.`]);
    expect(status()).toBe("");
    fireEvent.click(filter());
    expect(status()).toBe("");
    fireEvent.click(filter());
    press("Try again");
    // The button goes with the failure: the focus stays on the screen.
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(status()).toBe(READING);
    await settle();
    expect(alerts()).toEqual([]);
    expect(names()).toEqual(["Remo", "Zumba"]);
    expect(status()).toBe("2 exercises");
    expect(listAll).toHaveBeenCalledTimes(2);
  });

  it("when the routines cannot be read, until trying again works", async () => {
    const kept = given();
    let broken = true;
    const subscribe: RoutineLibrary["subscribe"] = (onData, onError, newest) => {
      if (newest !== undefined || !broken) return kept.routines.subscribe(onData, onError, newest);
      onError(new Error("broken"));
      return () => undefined;
    };
    await open({ ...kept, routines: { ...kept.routines, subscribe } });
    expect(names()).toEqual(["Zumba"]);
    expect(alerts()).toEqual([ROUTINES_FAILED]);
    expect(status()).toBe("");
    broken = false;
    press("Try again");
    await settle();
    expect(alerts()).toEqual([]);
    expect(names()).toEqual(["Remo", "Zumba"]);
  });

  it("while the corrections are not read, telling none of them as not recognised (D12 a)", async () => {
    const kept = stores({
      routines: [routine("Push", 1, "Press banca", "Zumba")],
      corrections: [{ key: "zumba", primary: ["calves"], secondary: [] }],
    });
    localStorage.setItem(fakeCorrectionsReadKey("u1"), "loading");
    await open(kept);
    expect(status()).toBe("Reading your corrections…");
    const guessed = ["Press banca", "Primary: Chest", "Secondary: Shoulders, Triceps"];
    expect(rows()).toEqual([guessed, ["Zumba"]]);
    correctionsRead("failed");
    expect(alerts()).toEqual([
      "Your corrections could not be read, so this is only what the app detected.",
    ]);
    fireEvent.click(filter());
    expect(status()).toBe("");
    fireEvent.click(filter());
    localStorage.removeItem(fakeCorrectionsReadKey("u1"));
    press("Try again");
    await settle();
    expect(alerts()).toEqual([]);
    expect(rows()).toEqual([
      [...guessed, "automatic"],
      ["Zumba", "Primary: Calves", "yours"],
    ]);
  });

  it("reads the corrections again when it opens after a failed read (D12 b)", async () => {
    const kept = stores({ corrections: [{ key: "zumba", primary: ["calves"], secondary: [] }] });
    const subscribe = vi.spyOn(kept.corrections, "subscribe");
    localStorage.setItem(fakeCorrectionsReadKey("u1"), "failed");
    openProfile(kept);
    localStorage.removeItem(fakeCorrectionsReadKey("u1"));
    press("My exercises");
    await settle();
    expect(alerts()).toEqual([]);
    expect(subscribe).toHaveBeenCalledTimes(2);
    // And so does History, opened straight from here after another failure.
    correctionsRead("failed");
    localStorage.removeItem(fakeCorrectionsReadKey("u1"));
    press("History");
    expect(subscribe).toHaveBeenCalledTimes(3);
  });
});

describe("only the ones not recognised", () => {
  const given = () =>
    stores({
      routines: [routine("Push", 1, "Aerobox", "Malabares", "Press banca", "Remo", "Zumba")],
      corrections: [{ key: "remo", primary: ["calves"], secondary: [] }],
    });

  it("leaves those with neither a guess nor a correction, and says how many", async () => {
    await open(given());
    expect(status()).toBe("5 exercises");
    fireEvent.click(filter());
    expect(names()).toEqual(["Aerobox", "Malabares", "Zumba"]);
    expect(status()).toBe("3 exercises not recognised");
    fireEvent.click(filter());
    expect(names()).toHaveLength(5);
  });

  it("lets one just corrected go once its sheet closes, with the focus on the next one's ✎, and says it when none is left", async () => {
    await open(given());
    fireEvent.click(filter());
    correct("Malabares", "Forearms");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(names()).toEqual(["Aerobox", "Zumba"]);
    expect(status()).toBe("2 exercises not recognised");
    expect(pencil("Zumba")).toHaveFocus();
    // The last one: back to the one before it.
    correct("Zumba", "Calves");
    expect(status()).toBe("1 exercise not recognised");
    expect(pencil("Aerobox")).toHaveFocus();
    correct("Aerobox", "Calves");
    expect(names()).toEqual([]);
    expect(status()).toBe("No exercise is left unrecognised.");
    expect(filter()).toHaveFocus();
    fireEvent.click(filter());
    expect(rows()[1]).toEqual(["Malabares", "Primary: Forearms", "yours"]);
  });

  it("does the same when the store repaints only later", async () => {
    const kept = given();
    let store = () => Promise.resolve();
    const save: MuscleCorrections["save"] = (correction) => {
      store = () => kept.corrections.save(correction);
      return new Promise<void>(() => undefined);
    };
    await open({ ...kept, corrections: { ...kept.corrections, save } });
    fireEvent.click(filter());
    correct("Malabares", "Forearms");
    expect(pencil("Malabares")).toHaveFocus();
    await act(() => store());
    expect(names()).toEqual(["Aerobox", "Zumba"]);
    expect(pencil("Zumba")).toHaveFocus();
  });

  it("skips one that cannot be corrected when it gives the focus", async () => {
    await open(stores({ routines: [routine("Push", 1, "!!!", "Zumba")] }));
    fireEvent.click(filter());
    correct("Zumba", "Calves");
    expect(names()).toEqual(["!!!"]);
    expect(filter()).toHaveFocus();
  });
});

describe("✎", () => {
  it("opens the sheet with what applies now, and saving shows it in its row, with the focus back on it", async () => {
    await open(stores({ routines: [routine("Push", 1, "Press banca", "Zumba")] }));
    const opener = press(TEXT.en.edit("Press banca"));
    expect(
      screen.getByRole("dialog", { name: `Muscles of “${isolate("Press banca")}”` }),
    ).toBeInTheDocument();
    expect(
      within(dialog().getByRole("group", { name: "Chest" })).getByRole("radio", {
        name: "Primary",
      }),
    ).toBeChecked();
    mark("Chest", "No");
    press("Save", dialog());
    expect(rows()[0]).toEqual(["Press banca", "Secondary: Shoulders, Triceps", "yours"]);
    expect(opener).toHaveFocus();
    expect(status()).toBe("2 exercises");
  });

  it("changes nothing with Cancel or Escape, and gives the focus back", async () => {
    await open(stores({ routines: [routine("Push", 1, "Zumba")] }));
    fireEvent.click(filter());
    const opener = press(TEXT.en.edit("Zumba"));
    mark("Calves", "Primary");
    press("Cancel", dialog());
    expect(opener).toHaveFocus();
    press(TEXT.en.edit("Zumba"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(rows()).toEqual([["Zumba", "not recognised"]]);
  });

  it("cannot be used while another tab ends the account's session (D12 f)", async () => {
    const app = await open(stores({ routines: [routine("Push", 1, "Zumba")] }));
    press(TEXT.en.edit("Zumba"));
    app.otherTabs("signingOut");
    expect(screen.getByRole("dialog").closest("[inert]")).not.toBeNull();
    app.otherTabs("idle");
    expect(screen.getByRole("dialog").closest("[inert]")).toBeNull();
  });
});

describe("a change that was not saved (D11, D12 e)", () => {
  it("is told by name with the reason, and the ones of exercises that are not listed as one, until dismissed", async () => {
    const kept = stores({ routines: [routine("Push", 1, "Malabares", "Zumba")] });
    let refused = ["remo", "zumba"];
    let tell: (keys: string[]) => void = () => undefined;
    const dismissRefused = vi.fn((dismissed: string) => {
      refused = refused.filter((each) => each !== dismissed);
      tell(refused);
    });
    const corrections: MuscleCorrections = {
      ...kept.corrections,
      save: () => Promise.reject(Object.assign(new Error("no"), { code: "permission-denied" })),
      subscribeRefused(onRefused) {
        tell = onRefused;
        onRefused(refused);
        return () => undefined;
      },
      dismissRefused,
    };
    let answer: (entries: HistoryEntry[]) => void = () => undefined;
    const listAll = () =>
      new Promise<HistoryEntry[]>((resolve) => {
        answer = resolve;
      });
    await open({ ...kept, corrections, history: { ...kept.history, listAll } });
    const zumba = `The change to ${isolate("Zumba")}'s muscles was not saved.`;
    // Remo may still be in the history that is being read.
    expect(alerts()).toEqual([zumba]);
    await act(async () => {
      answer([]);
      await Promise.resolve();
    });
    const unlisted =
      "The change to the muscles of an exercise that is not in this list was not saved.";
    expect(alerts()).toEqual([zumba, unlisted]);

    correct("Malabares", "Forearms");
    await settle();
    const [malabares, ...others] = alerts();
    expect(malabares).toContain(
      `The change to ${isolate("Malabares")}'s muscles was not saved. The server refused the change.`,
    );
    expect(others).toEqual([zumba, unlisted]);
    press(`Dismiss the notice for ${isolate("Zumba")}`);
    expect(dismissRefused).toHaveBeenLastCalledWith("zumba");
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    press("Dismiss the notice for other exercises");
    expect(dismissRefused).toHaveBeenLastCalledWith("remo");
    expect(alerts()).toHaveLength(1);
  });
});

it("says it all in Spanish, in its alphabetical order", async () => {
  const kept = stores({
    routines: [routine("Push", 1, "Oso", "Ñandú", "Nado", "Press banca")],
    corrections: [{ key: "oso", primary: ["abs"], secondary: ["calves"] }],
  });
  const listAll = vi.fn(() => kept.history.listAll()).mockRejectedValueOnce(new Error("broken"));
  await open({ ...kept, history: { ...kept.history, listAll } }, "es");
  expect(alerts()).toEqual([
    "No pudimos leer todo tu historial, así que pueden faltar ejercicios.",
  ]);
  press("Reintentar");
  expect(status()).toBe(
    "Leyendo tus rutinas y todo tu historial: todavía pueden faltar ejercicios.",
  );
  await settle();
  expect(status()).toBe("4 ejercicios");
  expect(rows()).toEqual([
    ["Nado", "no reconocido"],
    ["Ñandú", "no reconocido"],
    ["Oso", "Principal: Abdominales", "Secundario: Gemelos", "tuyo"],
    ["Press banca", "Principal: Pecho", "Secundario: Hombros, Tríceps", "automático"],
  ]);
  fireEvent.click(filter("es"));
  expect(status()).toBe("2 ejercicios no reconocidos");
  for (const name of ["Nado", "Ñandú"]) {
    press(TEXT.es.edit(name));
    mark("Glúteos", "Principal");
    press("Guardar", dialog());
  }
  expect(status()).toBe("No queda ningún ejercicio sin reconocer.");
  press("Volver");
  expect(screen.getByRole("heading", { level: 1, name: "Perfil" })).toBeInTheDocument();
});

describe("the weight step of each exercise (next-weight T3, D11)", () => {
  const withSteps = (kept: Stores, list: WeightStep[] = []): Stores => {
    localStorage.setItem(
      "sportime.fakeWeightSteps.u1",
      JSON.stringify(list.map((step) => ({ ...step, id: step.key }))),
    );
    return { ...kept, steps: createFakeWeightSteps("u1") };
  };
  const editStep = (name: string) => `Edit ${isolate(name)}'s weight step`;
  const stepsRead = (how: string) => {
    localStorage.setItem(fakeWeightStepsReadKey("u1"), how);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: fakeWeightStepsReadKey("u1") }));
    });
  };

  it("shows the user's own only, and offers each one that can have it, apart from its muscles", async () => {
    const kept = stores({ routines: [routine("Push", 1, "!!!", "Press banca", "Zumba")] });
    await open(withSteps(kept, [{ key: "zumba", step: 1.5, unit: "lb" }]));
    expect(rows()).toEqual([
      ["!!!", "not recognised"],
      ["Press banca", "Primary: Chest", "Secondary: Shoulders, Triceps", "automatic"],
      ["Zumba", "not recognised", "Your weight step: 1.5 lb"],
    ]);
    const buttons = main()
      .getAllByRole("listitem")
      .map((row) => within(row).queryAllByRole("button"))
      .map((each) => each.map((button) => button.getAttribute("aria-label")));
    expect(buttons).toEqual([
      [],
      [TEXT.en.edit("Press banca"), editStep("Press banca")],
      [TEXT.en.edit("Zumba"), editStep("Zumba")],
    ]);
  });

  it("is not offered without a place for the steps", async () => {
    await open(stores({ routines: [routine("Push", 1, "Zumba")] }));
    expect(pencil("Zumba")).toBeInTheDocument();
    expect(main().queryByRole("button", { name: editStep("Zumba") })).not.toBeInTheDocument();
  });

  it("shows one just saved in its row, and takes it away with the default, with the focus back", async () => {
    await open(withSteps(stores({ routines: [routine("Push", 1, "Remo", "Zumba")] })));
    press(editStep("Zumba"));
    fireEvent.change(dialog().getByLabelText("Go up by"), { target: { value: "3" } });
    press("Save", dialog());
    expect(rows()[1]).toEqual(["Zumba", "not recognised", "Your weight step: 3 kg"]);
    expect(main().getByRole("button", { name: editStep("Zumba") })).toHaveFocus();
    press(editStep("Zumba"));
    press("Use the default", dialog());
    expect(rows()[1]).toEqual(["Zumba", "not recognised"]);
    expect(main().getByRole("button", { name: editStep("Zumba") })).toHaveFocus();
    // The muscles of the same row are edited apart, and give the focus to their own button.
    press(TEXT.en.edit("Zumba"));
    press("Cancel", dialog());
    expect(pencil("Zumba")).toHaveFocus();
  });

  it("says when they are being read or could not be, until trying again works", async () => {
    const kept = stores({ routines: [routine("Push", 1, "Zumba")] });
    localStorage.setItem(fakeWeightStepsReadKey("u1"), "loading");
    await open(withSteps(kept, [{ key: "zumba", step: 1, unit: "kg" }]));
    expect(status()).toBe("Reading your weight steps…");
    stepsRead("failed");
    expect(alerts()).toEqual(["Your weight steps could not be read, so they are not shown here."]);
    expect(rows()).toEqual([["Zumba", "not recognised"]]);
    localStorage.removeItem(fakeWeightStepsReadKey("u1"));
    press("Try again");
    await settle();
    expect(alerts()).toEqual([]);
    expect(status()).toBe("1 exercise");
    expect(rows()).toEqual([["Zumba", "not recognised", "Your weight step: 1 kg"]]);
  });

  it("goes on to the next row when its exercise leaves the list while the sheet is open", async () => {
    const kept = stores({ routines: [routine("Push", 1, "Remar", "Zumba")] });
    await open(withSteps(kept));
    fireEvent.click(filter());
    const [first, second] = names();
    press(editStep(first!));
    await act(() =>
      kept.corrections.save({ key: first!.toLowerCase(), primary: ["calves"], secondary: [] }),
    );
    expect(names()).toEqual([second]);
    press("Cancel", dialog());
    expect(pencil(second!)).toHaveFocus();
  });

  it("says it in Spanish", async () => {
    const kept = stores({ routines: [routine("Push", 1, "Zumba")] });
    await open(withSteps(kept, [{ key: "zumba", step: 2.5, unit: "kg" }]), "es");
    expect(rows()).toEqual([["Zumba", "no reconocido", "Tu incremento de peso: 2,5 kg"]]);
    press(`Editar el incremento de peso de ${isolate("Zumba")}`);
    expect(
      screen.getByRole("dialog", { name: `Incremento de peso de «${isolate("Zumba")}»` }),
    ).toBeInTheDocument();
  });
});
