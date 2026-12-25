import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { App } from "../../app/App";
import type { MuscleCorrections } from "../../history/application/ports";
import type { MuscleCorrection } from "../../history/domain/muscles/corrections";
import { createFakeHistoryLog } from "../../history/infrastructure/fakeHistoryLog";
import {
  createFakeMuscleCorrections,
  fakeCorrectionsReadKey,
} from "../../history/infrastructure/fakeMuscleCorrections";
import { isolate } from "../../i18n/messages/isolate";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { createAppUpdater } from "../../update/application/appUpdater";
import { UpdateProvider } from "../../update/ui/UpdateProvider";
import { createFakeWorkoutLibrary } from "../../workouts/infrastructure/fakeWorkoutLibrary";
import type { Routine } from "../domain/routine";
import { createFakeRoutineLibrary } from "../infrastructure/fakeRoutineLibrary";

/**
 * The muscles under each exercise's name in the routine editor (muscle-map T4b; S4, D13), through
 * the whole App, which owns the one subscription to the corrections.
 */

const ROUTINES_KEY = "sportime.fakeRoutines.u1";
const CORRECTIONS_KEY = "sportime.fakeExerciseMuscles.u1";
const PUSH: Routine = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Press banca" }, { name: "Malabares", notes: "Con pelotas" }] }],
};

const storedRoutines = () => JSON.parse(localStorage.getItem(ROUTINES_KEY) ?? "[]") as Routine[];
const storedCorrections = () =>
  (JSON.parse(localStorage.getItem(CORRECTIONS_KEY) ?? "[]") as MuscleCorrection[]).map(
    ({ key, primary, secondary }) => ({ key, primary, secondary }),
  );
const keep = (corrections: MuscleCorrection[]) => {
  localStorage.setItem(
    CORRECTIONS_KEY,
    JSON.stringify(corrections.map(({ key, ...muscles }) => ({ id: key, key, ...muscles }))),
  );
};

const TEXT = {
  en: { profile: "Profile", routines: "Routines", open: /^\u2068Push\u2069 /, edit: /^Edit/ },
  es: { profile: "Perfil", routines: "Rutinas", open: /^\u2068Push\u2069 /, edit: /^Editar/ },
};
type Language = keyof typeof TEXT;

/** Presses a button that has the focus, as a browser gives it to the one clicked. */
function press(name: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) {
  const button = scope.getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
  return button;
}

/** The app, with Push open in the editor. */
function openEditor({
  corrections = createFakeMuscleCorrections("u1"),
  routine = PUSH,
  language = "en",
}: {
  corrections?: MuscleCorrections;
  routine?: Routine;
  language?: Language;
} = {}) {
  localStorage.setItem(ROUTINES_KEY, JSON.stringify([routine]));
  render(
    <I18nProvider store={{ get: () => language, set: () => undefined }} browserLanguages={["en"]}>
      <UpdateProvider updater={createAppUpdater(() => undefined)}>
        <App
          timer={{
            clock: { now: () => 0 },
            cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
            voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
            soundStore: { get: () => null, set: vi.fn() },
            screenAwake: { acquire: vi.fn(), release: vi.fn() },
          }}
          workouts={createFakeWorkoutLibrary("u1")}
          history={createFakeHistoryLog("u1")}
          routines={createFakeRoutineLibrary("u1")}
          muscleCorrections={corrections}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>,
  );
  press(TEXT[language].profile);
  press(TEXT[language].routines);
  press(TEXT[language].open);
  press(TEXT[language].edit);
}

const editor = () => within(screen.getByRole("main"));
const row = (position: number, language: Language = "en") =>
  editor().getByRole("group", {
    name: new RegExp(`^${language === "en" ? "Exercise" : "Ejercicio"} ${position}( |$)`),
  });
/** What the muscles line of an exercise says; none without one. */
const line = (position: number, language: Language = "en") =>
  [...row(position, language).querySelectorAll("[data-part]")].map((part) => part.textContent);
const nameField = (position: number, language: Language = "en") =>
  within(row(position, language)).getByLabelText(
    language === "en" ? "Exercise name" : "Nombre del ejercicio",
  );
const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
};
const pencilName = (name: string) => `Edit ${isolate(name)}'s muscles`;
const pencil = (position: number, name: string) =>
  within(row(position)).getByRole("button", { name: pencilName(name) });
const dialog = () => within(screen.getByRole("dialog"));
const mark = (muscle: string, option: string) => {
  const group = dialog().getByRole("group", { name: muscle });
  fireEvent.click(within(group).getByRole("radio", { name: option }));
};
const PRESS = ["Primary: Chest", "Secondary: Shoulders, Triceps", "automatic"];

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("the muscles line", () => {
  it("shows each exercise's muscles and where they come from, by the user's corrections too", () => {
    keep([{ key: "malabares", primary: ["forearms"], secondary: ["calves"] }]);
    openEditor();
    expect(line(1)).toEqual(PRESS);
    expect(line(2)).toEqual(["Primary: Forearms", "Secondary: Calves", "yours"]);
  });

  it("follows the name as it is typed, is absent while it is empty, and stores nothing", () => {
    openEditor();
    type(nameField(1), "Malabar");
    expect(line(1)).toEqual(["not recognised"]);
    expect(pencil(1, "Malabar")).toBeInTheDocument();
    type(nameField(1), "  Press banca ");
    expect(line(1)).toEqual(PRESS);
    expect(pencil(1, "Press banca")).toBeInTheDocument();
    for (const empty of ["", "   "]) {
      type(nameField(1), empty);
      expect(line(1)).toEqual([]);
      expect(within(row(1)).queryByRole("button", { name: /muscles$/ })).not.toBeInTheDocument();
    }
    expect(line(2)).toEqual(["not recognised"]);
    expect(storedCorrections()).toEqual([]);
    expect(storedRoutines()).toEqual([PUSH]);
  });

  it("offers no ✎ for a name with no letters or digits (D8)", () => {
    openEditor();
    type(nameField(1), "!!!");
    expect(line(1)).toEqual(["not recognised"]);
    expect(within(row(1)).queryByRole("button", { name: /muscles$/ })).not.toBeInTheDocument();
  });

  it("is under the name of an exercise of a superset, and of one just added", () => {
    openEditor({
      routine: { ...PUSH, groups: [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 90 }] },
    });
    expect(line(1)).toEqual(PRESS);
    press("Add exercise");
    expect(line(3)).toEqual([]);
    type(nameField(3), "press banca");
    expect(line(3)).toEqual(PRESS);
  });
});

describe("its ✎", () => {
  it("gets the focus back in a browser that does not focus a clicked button, as Safari (D11)", () => {
    openEditor();
    const opener = pencil(2, "Malabares");
    fireEvent.click(opener);
    press("Cancel", dialog());
    expect(opener).toHaveFocus();
  });

  it("corrects the exercise at once, apart from the routine, and loses nothing being edited", () => {
    openEditor();
    type(within(row(1)).getByLabelText("Reps"), "8 - 10");
    type(editor().getByLabelText("Routine name"), "Push day");
    press("Add exercise");
    type(nameField(3), "MALABARES");
    const opener = press(pencilName("Malabares"), within(row(2)));
    expect(
      screen.getByRole("dialog", { name: `Muscles of “${isolate("Malabares")}”` }),
    ).toBeInTheDocument();
    mark("Forearms", "Primary");
    press("Save", dialog());

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    const malabares = { key: "malabares", primary: ["forearms"], secondary: [] };
    expect(storedCorrections()).toEqual([malabares]);
    // Wherever the routine has it, however it is written.
    expect(line(2)).toEqual(["Primary: Forearms", "yours"]);
    expect(line(3)).toEqual(["Primary: Forearms", "yours"]);
    // The routine is neither saved nor left, and what was typed is still there.
    expect(storedRoutines()).toEqual([PUSH]);
    expect(within(row(1)).getByLabelText("Reps")).toHaveValue("8 - 10");
    expect(editor().getByLabelText("Routine name")).toHaveValue("Push day");

    press("Save changes");
    expect(storedRoutines()).toEqual([
      {
        id: "push",
        name: "Push day",
        createdAt: 1,
        stages: [
          {
            exercises: [
              { name: "Press banca", repsMin: 8, repsMax: 10 },
              { name: "Malabares", notes: "Con pelotas" },
              { name: "MALABARES" },
            ],
          },
        ],
      },
    ]);
  });

  it("never saves the routine by sending the sheet's own form", () => {
    openEditor();
    press(pencilName("Malabares"));
    mark("Forearms", "Primary");
    type(editor().getByLabelText("Routine name"), "Push day");
    fireEvent.submit(dialog().getByRole("button", { name: "Save" }).closest("form")!);
    expect(storedCorrections()).toHaveLength(1);
    expect(storedRoutines()).toEqual([PUSH]);
    expect(editor().getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("changes nothing with Cancel or Escape, and gives the focus back", () => {
    openEditor();
    type(editor().getByLabelText("Routine name"), "Push day");
    const opener = press(pencilName("Press banca"));
    mark("Calves", "Primary");
    press("Cancel", dialog());
    expect(opener).toHaveFocus();
    press(pencilName("Press banca"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(line(1)).toEqual(PRESS);
    expect(storedCorrections()).toEqual([]);
    expect(editor().getByLabelText("Routine name")).toHaveValue("Push day");
  });

  it("keeps the correction when the routine's changes are cancelled", () => {
    openEditor();
    type(nameField(1), "Zumba");
    press(pencilName("Zumba"));
    mark("Calves", "Primary");
    press("Save", dialog());
    press("Cancel");
    expect(storedRoutines()).toEqual([PUSH]);
    expect(storedCorrections()).toEqual([{ key: "zumba", primary: ["calves"], secondary: [] }]);
  });
});

describe("while the corrections are not read (D12)", () => {
  const readAs = (how: string) => {
    localStorage.setItem(fakeCorrectionsReadKey("u1"), how);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: fakeCorrectionsReadKey("u1") }));
    });
  };

  it("never says one is not recognised or guessed, and its sheet cannot save", () => {
    keep([{ key: "malabares", primary: ["calves"], secondary: [] }]);
    localStorage.setItem(fakeCorrectionsReadKey("u1"), "loading");
    openEditor();
    expect(line(1)).toEqual(PRESS.slice(0, 2));
    expect(line(2)).toEqual(["Reading your corrections…"]);
    readAs("failed");
    const failed = "Your corrections could not be read, so this exercise cannot be edited yet.";
    expect(line(1)).toEqual(PRESS.slice(0, 2));
    expect(line(2)).toEqual([failed]);
    press(pencilName("Malabares"));
    expect(dialog().getByRole("alert")).toHaveTextContent(failed);
    expect(dialog().queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    localStorage.removeItem(fakeCorrectionsReadKey("u1"));
    press("Try again", dialog());
    expect(line(2)).toEqual(["Primary: Calves", "yours"]);
  });

  it("reads them again when the editor opens after a failed read", () => {
    keep([{ key: "malabares", primary: ["calves"], secondary: [] }]);
    const corrections = createFakeMuscleCorrections("u1");
    const real = corrections.subscribe.bind(corrections);
    const subscribe = vi
      .spyOn(corrections, "subscribe")
      .mockImplementationOnce((_onData, onError) => {
        onError(new Error("broken"));
        return () => undefined;
      })
      .mockImplementation(real);
    openEditor({ corrections });
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(line(2)).toEqual(["Primary: Calves", "yours"]);
  });
});

it("tells a correction that was not saved under its exercise, once, until dismissed (D11, D12 e)", async () => {
  let refused = ["malabares", "remo"];
  let tell: (keys: string[]) => void = () => undefined;
  const dismissRefused = vi.fn((dismissed: string) => {
    refused = refused.filter((each) => each !== dismissed);
    tell(refused);
  });
  const corrections: MuscleCorrections = {
    ...createFakeMuscleCorrections("u1"),
    save: () => Promise.reject(Object.assign(new Error("no"), { code: "permission-denied" })),
    subscribeRefused(onRefused) {
      tell = onRefused;
      onRefused(refused);
      return () => undefined;
    },
    dismissRefused,
  };
  openEditor({ corrections });
  press("Add exercise");
  type(nameField(3), "malabares");
  const said = `The change to ${isolate("Malabares")}'s muscles was not saved.`;
  const alerts = () =>
    editor()
      .queryAllByRole("alert")
      .map((alert) => alert.textContent);
  // Remo is not in this routine: it is told in My exercises.
  expect(alerts()).toEqual([said]);
  expect(within(row(2)).getByRole("alert")).toBeInTheDocument();
  press(`Dismiss the notice for ${isolate("Malabares")}`);
  expect(dismissRefused).toHaveBeenCalledExactlyOnceWith("malabares");
  expect(alerts()).toEqual([]);
  expect(pencil(2, "Malabares")).toHaveFocus();

  press(pencilName("Press banca"));
  mark("Calves", "Primary");
  press("Save", dialog());
  await act(() => Promise.resolve());
  expect(within(row(1)).getByRole("alert")).toHaveTextContent(
    `The change to ${isolate("Press banca")}'s muscles was not saved. The server refused the change.`,
  );
});

it("says it all in Spanish", () => {
  openEditor({ language: "es" });
  expect(line(1, "es")).toEqual(["Principal: Pecho", "Secundario: Hombros, Tríceps", "automático"]);
  expect(line(2, "es")).toEqual(["no reconocido"]);
  press(`Editar músculos de ${isolate("Malabares")}`);
  mark("Antebrazos", "Principal");
  press("Guardar", dialog());
  expect(line(2, "es")).toEqual(["Principal: Antebrazos", "tuyo"]);
});
