import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OtherTabsStatus } from "../../../account/application/ports";
import { App } from "../../../app/App";
import { isolate } from "../../../i18n/messages/isolate";
import { I18nProvider } from "../../../i18n/ui/I18nProvider";
import { createFakeRoutineLibrary } from "../../../routines/infrastructure/fakeRoutineLibrary";
import { createAppUpdater } from "../../../update/application/appUpdater";
import { UpdateProvider } from "../../../update/ui/UpdateProvider";
import { createFakeWorkoutLibrary } from "../../../workouts/infrastructure/fakeWorkoutLibrary";
import { createFakeHistoryLog } from "../../infrastructure/fakeHistoryLog";
import { createFakeMuscleCorrections } from "../../infrastructure/fakeMuscleCorrections";
import { createFirestoreWeightSteps } from "../../infrastructure/firestoreWeightSteps";
import { device } from "../../infrastructure/testing/deviceFirestore";
import { createLocalStorageWeightStepOutbox } from "../../infrastructure/weightStepOutboxStores";

/**
 * The sheet to edit an exercise's weight step (next-weight T3; S3, D4, D8, D11), from training and
 * from My exercises, with the parts as they run together: the real Firestore adapter, its outbox on
 * localStorage, the hook and the whole App, over a Firestore in memory.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("../../infrastructure/testing/deviceFirestore")).firestoreModule,
);

const at = (key: string) => `users/u1/weightSteps/${key}`;
const PRESS = at("press banca");
const stored = (path: string) => {
  const data = device.stored(path);
  return data && `${data.step as number} ${data.unit as string}`;
};

const TEXT = {
  en: {
    profile: /^Profile/,
    exercises: "My exercises",
    routines: /^Routines/,
    train: `Train ${isolate("Push")}`,
    edit: /Edit .*weight step$/,
    editOf: (name: string) => new RegExp(`Edit ${isolate(name)}'s weight step$`),
    title: (name: string) => `Weight step of “${isolate(name)}”`,
    amount: "Go up by",
    unit: "Weight unit",
  },
  es: {
    profile: /^Perfil/,
    exercises: "Mis ejercicios",
    routines: /^Rutinas/,
    train: `Entrenar ${isolate("Push")}`,
    edit: /Editar el incremento de peso de .*$/,
    editOf: (name: string) => new RegExp(`Editar el incremento de peso de ${isolate(name)}$`),
    title: (name: string) => `Incremento de peso de «${isolate(name)}»`,
    amount: "Cuánto subir",
    unit: "Unidad de peso",
  },
};
type Language = keyof typeof TEXT;

/** Lets everything asked for so far happen, answers of the server included. */
const settle = () =>
  act(async () => {
    for (let round = 0; round < 8; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });
const now = async (change: () => void) => {
  act(change);
  await settle();
};

const PLACES = ["training", "My exercises"] as const;
type Place = (typeof PLACES)[number];

/** Set, the pages opened never finish reading the whole history. */
let holdHistory = false;

/**
 * Loads the app as a page of this device: a routine whose exercises, Press banca and Remo, got to
 * the top of their range last time, with 60 kg and 100 lb.
 */
function openPage(place: Place, language: Language = "en") {
  localStorage.setItem(
    "sportime.fakeRoutines.u1",
    JSON.stringify([
      {
        id: "push",
        name: "Push",
        createdAt: 1,
        stages: [
          {
            exercises: [
              { name: "Press banca", repsMin: 8 },
              { name: "Remo", repsMin: 8 },
            ],
          },
        ],
      },
    ]),
  );
  localStorage.setItem(
    "sportime.fakeHistory.u1",
    JSON.stringify([
      {
        id: "s1",
        routine: "Push",
        exercises: [
          { name: "Press banca", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] },
          { name: "Remo", sets: [{ reps: 8, weight: 100, weightUnit: "lb" }] },
        ],
        finishedAt: 1,
        activeMs: 60_000,
      },
    ]),
  );
  const outbox = createLocalStorageWeightStepOutbox("u1");
  const store = createFirestoreWeightSteps({} as never, "u1", {
    store: outbox.store,
    refused: outbox.refused,
    whenReady: device.whenStarted,
  });
  const save = vi.spyOn(store, "save");
  const remove = vi.spyOn(store, "remove");
  const languages = { get: () => language, set: () => undefined };
  const timer = {
    clock: { now: () => 0 },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const workouts = createFakeWorkoutLibrary("u1");
  const fakeHistory = createFakeHistoryLog("u1");
  const history = holdHistory
    ? { ...fakeHistory, listAll: () => new Promise<never>(() => undefined) }
    : fakeHistory;
  const routines = createFakeRoutineLibrary("u1");
  const corrections = createFakeMuscleCorrections("u1");
  const updater = createAppUpdater(() => undefined);
  const app = (otherTabs: OtherTabsStatus) => (
    <I18nProvider store={languages} browserLanguages={["en"]}>
      <UpdateProvider updater={updater}>
        <App
          timer={timer}
          workouts={workouts}
          history={history}
          routines={routines}
          muscleCorrections={corrections}
          weightSteps={store}
          otherTabs={otherTabs}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>
  );
  const { rerender } = render(app("idle"));
  const t = TEXT[language];
  const tabs = within(screen.getByRole("navigation"));
  fireEvent.click(tabs.getByRole("button", { name: t.profile }));
  if (place === "training") {
    press(t.routines);
    fireEvent.click(screen.getByText(isolate("Push")));
    press(t.train);
  } else press(t.exercises);
  return {
    save,
    remove,
    otherTabs: (status: OtherTabsStatus) => {
      rerender(app(status));
    },
  };
}
/** Closes the page and loads it again on the same device. */
const reload = (place: Place) => {
  cleanup();
  device.reload();
  return openPage(place);
};

type Scope = Pick<typeof screen, "getByRole">;
const press = (name: string | RegExp, scope: Scope = screen) => {
  fireEvent.click(scope.getByRole("button", { name }));
};
const sheet = () => within(screen.getByRole("dialog"));
const button = (name: string) => sheet().queryByRole("button", { name });
const amount = (language: Language = "en") => sheet().getByLabelText(TEXT[language].amount);
const unit = (language: Language = "en") => sheet().getByLabelText(TEXT[language].unit);
const type = (value: string, language: Language = "en") => {
  fireEvent.change(amount(language), { target: { value } });
};
const choose = (value: "kg" | "lb") => {
  fireEvent.change(unit(), { target: { value } });
};
const save = () => {
  press("Save", sheet());
};
const openSheet = async (place: Place, name = "Press banca") => {
  const page = openPage(place);
  await settle();
  press(TEXT.en.editOf(name));
  return page;
};
const alerts = () => screen.queryAllByRole("alert").map(({ textContent }) => textContent);
const onDevice = () =>
  Object.keys(localStorage).filter((name) => name.startsWith("sportime.outbox.weightSteps"));

const DEFAULT = "Use the default";
const INVALID = "Use a number above 0 and up to 100, with one decimal at most, like 2.5.";
const LOADING = "Reading your weight steps…";
const FAILED = "Your weight steps could not be read, so this one cannot be edited yet.";
const UNCHECKED =
  "Not connected to the server: if you set this exercise's step on another device, saving replaces it.";
const CHANGED = "This exercise's weight step changed while you were editing: saving replaces it.";
const REFUSED =
  "The server refused the change. Update the app; if it keeps happening, write to us.";
const unsaved = (name: string) => `The change to ${isolate(name)}'s weight step was not saved.`;

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  holdHistory = false;
  vi.restoreAllMocks();
});

describe.each(PLACES)("the sheet, from %s", (place) => {
  it("names the exercise, says where it applies, and starts at the default, which cannot be gone back to", async () => {
    await openSheet(place);
    const dialog = screen.getByRole("dialog", { name: TEXT.en.title("Press banca") });
    expect(dialog).toHaveAccessibleDescription(
      "This applies to every routine with this exercise name.",
    );
    expect(amount()).toHaveValue("2.5");
    expect(amount()).toHaveFocus();
    expect(unit()).toHaveValue("kg");
    expect(sheet().getByText("With weights in kg, the default is used now: 2.5 kg.")).toBeVisible();
    expect(button(DEFAULT)).toBeNull();
    expect(alerts()).toEqual([]);
  });

  it("starts at the user's own step, and saves another one, by the exercise's key", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    await openSheet(place);
    expect(amount()).toHaveValue("1.5");
    expect(sheet().getByText("With weights in kg, yours is used now: 1.5 kg.")).toBeVisible();
    type("4");
    save();
    expect(screen.queryByRole("dialog")).toBeNull();
    await settle();
    expect(stored(PRESS)).toBe("4 kg");
    expect(alerts()).toEqual([]);
  });

  it("goes back to the default, which deletes the user's own", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    const { save: saved } = await openSheet(place);
    press(DEFAULT, sheet());
    expect(screen.queryByRole("dialog")).toBeNull();
    await settle();
    expect(device.stored(PRESS)).toBeUndefined();
    expect(saved).not.toHaveBeenCalled();
    press(TEXT.en.editOf("Press banca"));
    expect(amount()).toHaveValue("2.5");
    expect(button(DEFAULT)).toBeNull();
  });

  it.each([
    ["0,5", "0.5 kg"],
    ["0.5", "0.5 kg"],
    ["0.1", "0.1 kg"],
    [" 100 ", "100 kg"],
    ["100,0", "100 kg"],
  ])("takes “%s”", async (typed, expected) => {
    await openSheet(place);
    type(typed);
    expect(amount()).toHaveAttribute("aria-invalid", "false");
    save();
    await settle();
    expect(stored(PRESS)).toBe(expected);
  });

  it.each(["0", "0,0", "100.1", "101", "1000", "-1", "2.55", "1e1", "abc", "2 5"])(
    "refuses “%s”, says why and saves nothing",
    async (typed) => {
      const { save: saved } = await openSheet(place);
      type(typed);
      expect(amount()).toHaveAttribute("aria-invalid", "true");
      expect(amount()).toHaveAccessibleDescription(expect.stringContaining(INVALID));
      sheet().getByRole("button", { name: "Save" }).focus();
      save();
      expect(sheet().getByRole("alert")).toHaveTextContent(INVALID);
      expect(amount()).toHaveFocus();
      // Neither does Enter, which sends the form.
      fireEvent.submit(amount().closest("form")!);
      expect(saved).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      type("3");
      expect(sheet().queryByText(INVALID)).toBeNull();
      save();
      await settle();
      expect(stored(PRESS)).toBe("3 kg");
    },
  );

  it("does not scold an empty amount until it is saved", async () => {
    const { save: saved } = await openSheet(place);
    type("");
    expect(sheet().queryByText(INVALID)).toBeNull();
    save();
    expect(sheet().getByRole("alert")).toHaveTextContent(INVALID);
    expect(saved).not.toHaveBeenCalled();
  });

  it("shows what is used with weights in the unit chosen, and keeps an amount typed", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    await openSheet(place);
    choose("lb");
    expect(amount()).toHaveValue("5");
    expect(
      sheet().getByText(
        "With weights in lb, the default is used now, 5 lb: yours is 1.5 kg, and a step in another unit is not converted. Saving replaces it.",
      ),
    ).toBeVisible();
    choose("kg");
    expect(amount()).toHaveValue("1.5");
    type("10");
    choose("lb");
    expect(amount()).toHaveValue("10");
    save();
    await settle();
    expect(stored(PRESS)).toBe("10 lb");
  });

  it("changes nothing with Cancel, Escape or a tap outside", async () => {
    const { save: saved, remove } = await openSheet(place);
    const leave = [
      () => {
        press("Cancel", sheet());
      },
      () => {
        fireEvent.keyDown(amount(), { key: "Escape" });
      },
      () => {
        fireEvent.click(screen.getByRole("dialog").parentElement!);
      },
    ];
    for (const close of leave) {
      type("9");
      close();
      expect(screen.queryByRole("dialog")).toBeNull();
      const opener = screen.getByRole("button", { name: TEXT.en.editOf("Press banca") });
      expect(opener).toHaveFocus();
      fireEvent.click(opener);
      expect(amount()).toHaveValue("2.5");
    }
    expect(saved).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("gives the focus back to its button in a browser that does not focus the one clicked", async () => {
    const page = openPage(place);
    await settle();
    const edit = () => screen.getByRole("button", { name: TEXT.en.editOf("Press banca") });
    for (const closing of ["Cancel", "Save"]) {
      // As Safari does, and with something else focused, too.
      const elsewhere =
        place === "training" ? screen.getByLabelText("Weight") : screen.getByRole("checkbox");
      elsewhere.focus();
      fireEvent.click(edit());
      press(closing, sheet());
      expect(edit()).toHaveFocus();
      await settle();
      expect(edit()).toHaveFocus();
    }
    expect(page.save).toHaveBeenCalledTimes(1);
  });
});

describe("the user's own in the other unit (D4)", () => {
  it("from training starts in the unit suggested, at the default, and says why", async () => {
    device.serverSets(PRESS, { step: 10, unit: "lb" });
    await openSheet("training");
    expect(unit()).toHaveValue("kg");
    expect(amount()).toHaveValue("2.5");
    expect(
      sheet().getByText(
        "With weights in kg, the default is used now, 2.5 kg: yours is 10 lb, and a step in another unit is not converted. Saving replaces it.",
      ),
    ).toBeVisible();
    // It is still one of their own, so it can be taken away.
    expect(button(DEFAULT)).toBeInTheDocument();
  });

  it("from training starts in lb for a weight in lb", async () => {
    openPage("training");
    await settle();
    press("Next exercise");
    press(TEXT.en.editOf("Remo"));
    expect(unit()).toHaveValue("lb");
    expect(amount()).toHaveValue("5");
  });

  it("from My exercises starts at the user's own, in its unit", async () => {
    device.serverSets(PRESS, { step: 10, unit: "lb" });
    await openSheet("My exercises");
    expect(unit()).toHaveValue("lb");
    expect(amount()).toHaveValue("10");
    expect(sheet().getByText("With weights in lb, yours is used now: 10 lb.")).toBeVisible();
  });
});

describe.each(PLACES)("while the steps are not read (muscle-map D12 a), from %s", (place) => {
  it("waits while they load, says so, and starts once they arrive", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    device.reload({ stalled: true });
    await openSheet(place);
    expect(sheet().getByRole("status")).toHaveTextContent(LOADING);
    expect(sheet().queryByRole("textbox")).toBeNull();
    expect(button("Save")).toBeNull();
    expect(button(DEFAULT)).toBeNull();
    expect(button("Cancel")).toHaveFocus();
    await now(() => {
      device.start();
    });
    expect(amount()).toHaveValue("1.5");
    expect(amount()).toHaveFocus();
  });

  it("says they could not be read, and reads them again when asked", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    await openSheet(place);
    type("3");
    await now(() => {
      device.failReads();
    });
    expect(sheet().getByRole("alert")).toHaveTextContent(FAILED);
    expect(sheet().queryByRole("textbox")).toBeNull();
    expect(button("Save")).toBeNull();
    expect(button("Try again")).toHaveFocus();
    press("Try again", sheet());
    expect(sheet().getByRole("status")).toHaveTextContent(LOADING);
    await settle();
    // What was typed before the failure is still there.
    expect(amount()).toHaveValue("3");
    expect(button(DEFAULT)).toBeInTheDocument();
  });

  it("warns, known only from this device, that saving replaces one made elsewhere", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    device.goOffline();
    await openSheet(place);
    expect(sheet().getByText(UNCHECKED)).toBeVisible();
    expect(sheet().getByRole("button", { name: "Save" })).toHaveAccessibleDescription(UNCHECKED);
    expect(amount()).toHaveValue("2.5");
    await now(() => {
      device.goOnline();
    });
    expect(sheet().queryByText(UNCHECKED)).toBeNull();
    expect(amount()).toHaveValue("1.5");
  });

  it("offline, edits one this device knows without a warning, and sends it later", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    openPage(place);
    await settle();
    await now(() => {
      device.goOffline();
    });
    press(TEXT.en.editOf("Press banca"));
    expect(sheet().queryByText(UNCHECKED)).toBeNull();
    type("4");
    save();
    await settle();
    expect(stored(PRESS)).toBe("1.5 kg");
    await now(() => {
      device.goOnline();
    });
    expect(stored(PRESS)).toBe("4 kg");
  });

  it("follows another device's change until something is touched, and then says saving replaces it", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    await openSheet(place);
    await now(() => {
      device.serverSets(PRESS, { step: 2, unit: "kg" });
    });
    expect(amount()).toHaveValue("2");
    expect(sheet().queryByText(CHANGED)).toBeNull();
    type("3");
    expect(sheet().queryByText(CHANGED)).toBeNull();
    await now(() => {
      device.serverSets(PRESS, { step: 6, unit: "kg" });
    });
    expect(amount()).toHaveValue("3");
    expect(sheet().getByRole("alert")).toHaveTextContent(CHANGED);
    expect(sheet().getByText("With weights in kg, yours is used now: 6 kg.")).toBeVisible();
    save();
    await settle();
    expect(stored(PRESS)).toBe("3 kg");
  });

  it("keeps an amount typed in the unit it was typed in when another device's is in the other", async () => {
    await openSheet(place);
    type("3");
    await now(() => {
      device.serverSets(PRESS, { step: 10, unit: "lb" });
    });
    expect(amount()).toHaveValue("3");
    expect(unit()).toHaveValue("kg");
    expect(sheet().getByRole("alert")).toHaveTextContent(CHANGED);
    save();
    await settle();
    expect(stored(PRESS)).toBe("3 kg");
  });
});

describe.each(PLACES)("a change that was refused (D8), from %s", (place) => {
  it("is told by name with the reason, again after a reload, until dismissed", async () => {
    device.refuse(() => true);
    await openSheet(place);
    type("3");
    save();
    await settle();
    expect(alerts()).toEqual([`${unsaved("Press banca")} ${REFUSED}`]);
    reload(place);
    await settle();
    expect(alerts()).toEqual([unsaved("Press banca")]);
    press(`Dismiss the notice about ${isolate("Press banca")}'s weight step`);
    expect(alerts()).toEqual([]);
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { level: place === "training" ? 2 : 1 }),
    );
    reload(place);
    await settle();
    expect(alerts()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("is told when it was going back to the default, whose step is the user's again", async () => {
    device.serverSets(PRESS, { step: 1.5, unit: "kg" });
    openPage(place);
    await settle();
    device.refuse(() => true);
    press(TEXT.en.editOf("Press banca"));
    press(DEFAULT, sheet());
    await settle();
    expect(alerts()).toEqual([`${unsaved("Press banca")} ${REFUSED}`]);
    expect(screen.getByText("Your weight step: 1.5 kg")).toBeInTheDocument();
  });
});

it("tells in training the ones of its other exercises, and in My exercises the ones of none listed", async () => {
  localStorage.setItem(
    "sportime.outbox.weightSteps.u1.refused",
    JSON.stringify(["curl", "dominadas", "remo"]),
  );
  openPage("training");
  await settle();
  expect(alerts()).toEqual([unsaved("Remo")]);
  cleanup();
  openPage("My exercises");
  await settle();
  expect(alerts()).toEqual([
    unsaved("Remo"),
    "The changes to the weight steps of 2 exercises that are not in this list were not saved.",
  ]);
  press("Dismiss the notice about other exercises' weight steps");
  expect(alerts()).toEqual([unsaved("Remo")]);
});

describe.each(PLACES)("while the account's session ends in another tab, from %s", (place) => {
  it.each(["signingOut", "deletingAccount"] as const)(
    "cannot be used (%s), and is as it was if it does not end",
    async (status) => {
      const { otherTabs, save: saved, remove } = await openSheet(place);
      type("7");
      const dialog = screen.getByRole("dialog");
      expect(dialog.closest("[inert]")).toBeNull();
      otherTabs(status);
      expect(dialog.closest("[inert]")).not.toBeNull();
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(dialog).toBeInTheDocument();
      // What a browser does to the focus inside an inert part.
      (document.activeElement as HTMLElement | null)?.blur();
      otherTabs("idle");
      expect(dialog.closest("[inert]")).toBeNull();
      expect(amount()).toHaveValue("7");
      expect(amount()).toHaveFocus();
      expect(saved).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    },
  );
});

it("tells of a refusal of none listed only once everything is read (muscle-map D13)", async () => {
  localStorage.setItem("sportime.outbox.weightSteps.u1.refused", JSON.stringify(["curl", "remo"]));
  holdHistory = true;
  openPage("My exercises");
  await settle();
  expect(alerts()).toEqual([unsaved("Remo")]);
});

it("says it all in Spanish, with a decimal comma", async () => {
  device.serverSets(PRESS, { step: 1.5, unit: "lb" });
  openPage("training", "es");
  await settle();
  press(TEXT.es.editOf("Press banca"));
  const dialog = screen.getByRole("dialog", { name: TEXT.es.title("Press banca") });
  expect(dialog).toHaveAccessibleDescription(
    "Se aplica a todas las rutinas con este nombre de ejercicio.",
  );
  expect(amount("es")).toHaveValue("2,5");
  expect(
    sheet().getByText(
      "Con pesos en kg ahora se usa el predeterminado, 2,5 kg: el tuyo es 1,5 lb, y un incremento en otra unidad no se convierte. Al guardar, lo reemplazas.",
    ),
  ).toBeVisible();
  type("0", "es");
  press("Guardar", sheet());
  expect(sheet().getByRole("alert")).toHaveTextContent(
    "Usa un número mayor que 0 y hasta 100, con un decimal como máximo, como 2,5.",
  );
  await now(() => {
    device.serverSets(PRESS, { step: 3, unit: "kg" });
  });
  expect(sheet().getByText("Con pesos en kg ahora se usa el tuyo: 3 kg.")).toBeVisible();
  expect(
    sheet().getByText(
      "El incremento de peso de este ejercicio cambió mientras editabas: al guardar, lo reemplazas.",
    ),
  ).toBeVisible();
  device.refuse(() => true);
  press("Usar el predeterminado", sheet());
  await settle();
  expect(alerts()[0]).toContain(
    `El cambio en el incremento de peso de ${isolate("Press banca")} no se guardó.`,
  );
  press(`Cerrar el aviso del incremento de peso de ${isolate("Press banca")}`);
  await now(() => {
    device.failReads();
  });
  press(TEXT.es.editOf("Press banca"));
  expect(sheet().getByRole("alert")).toHaveTextContent(
    "No se pudieron leer tus incrementos de peso, así que aún no puedes editar este.",
  );
});
