import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { App } from "../../../app/App";
import { isolate } from "../../../i18n/messages/isolate";
import { I18nProvider } from "../../../i18n/ui/I18nProvider";
import { createAppUpdater } from "../../../update/application/appUpdater";
import { UpdateProvider } from "../../../update/ui/UpdateProvider";
import { createFakeWorkoutLibrary } from "../../../workouts/infrastructure/fakeWorkoutLibrary";
import type { MuscleCorrections } from "../../application/ports";
import type { MuscleCorrection } from "../../domain/muscles/corrections";
import type { HistoryEntry } from "../../domain/historyEntry";
import { createFakeHistoryLog } from "../../infrastructure/fakeHistoryLog";

/**
 * Correcting an exercise's muscles from the session detail (muscle-map T4a2; S2, S4, D9, D11),
 * through the whole App, which owns the one subscription.
 */

const NOW = new Date(2026, 11, 10, 12).getTime();
const session = (id: string, routine: string, day: number, names: string[]): HistoryEntry => ({
  id,
  routine,
  exercises: names.map((name, index) => ({
    name,
    sets: Array.from({ length: index === 0 ? 2 : 1 }, () => ({ reps: 8 })),
  })),
  finishedAt: new Date(2026, 11, day, 18).getTime(),
  activeMs: 1_800_000,
});
/** Press banca is guessed (chest; triceps and shoulders); nobody knows Malabares; "!!!" has no key. */
const PUSH = session("push", "Push", 9, ["Press banca", "Malabares", "!!!"]);
const OLD = session("old", "Old", 1, ["MALABARES", "Press Banca"]);

type Answer = () => Promise<void>;

/** Corrections kept in memory, whose answers and moment of repainting the test decides. */
function memoryCorrections(
  initial: MuscleCorrection[] = [],
  {
    answer = () => new Promise<void>(() => undefined),
    refused: initialRefused = [],
    later = false,
  }: { answer?: Answer; refused?: string[]; later?: boolean } = {},
) {
  let items = initial;
  let refused = initialRefused;
  const listeners = new Set<(items: MuscleCorrection[]) => void>();
  const failures = new Set<(error: Error) => void>();
  const refusedListeners = new Set<(keys: string[]) => void>();
  const tell = () => {
    listeners.forEach((listener) => {
      listener(items);
    });
  };
  const change = (next: MuscleCorrection[]) => {
    items = next;
    if (!later) tell();
    return answer();
  };
  const store = {
    subscribe: vi.fn((onData: (items: MuscleCorrection[]) => void, onError: (e: Error) => void) => {
      listeners.add(onData);
      failures.add(onError);
      onData(items);
      return () => {
        listeners.delete(onData);
        failures.delete(onError);
      };
    }),
    save: vi.fn((correction: MuscleCorrection) =>
      change([...items.filter(({ key }) => key !== correction.key), correction]),
    ),
    remove: vi.fn((key: string) => change(items.filter((item) => item.key !== key))),
    subscribeRefused(onRefused: (keys: string[]) => void) {
      refusedListeners.add(onRefused);
      onRefused(refused);
      return () => {
        refusedListeners.delete(onRefused);
      };
    },
    dismissRefused: vi.fn((key: string) => {
      refused = refused.filter((each) => each !== key);
      refusedListeners.forEach((listener) => {
        listener(refused);
      });
    }),
  } satisfies MuscleCorrections;
  return {
    store,
    items: () => items,
    /** Tells the listeners now, as a store that answers late does. */
    tell: () => {
      act(tell);
    },
    fail: () => {
      act(() => {
        failures.forEach((failure) => {
          failure(new Error("broken"));
        });
      });
    },
  };
}

const TEXT = {
  en: {
    history: /^History/,
    back: "Back",
    region: "Muscles worked",
    review: "Review this session's muscles",
    edit: (name: string) => `Edit ${isolate(name)}'s muscles`,
    sheet: (name: string) => `Muscles of “${isolate(name)}”`,
    save: "Save",
  },
  es: {
    history: /^Historial/,
    back: "Volver",
    region: "Músculos trabajados",
    review: "Revisar músculos de esta sesión",
    edit: (name: string) => `Editar músculos de ${isolate(name)}`,
    sheet: (name: string) => `Músculos de «${isolate(name)}»`,
    save: "Guardar",
  },
};
type Language = keyof typeof TEXT;

function renderApp(
  muscleCorrections: MuscleCorrections | undefined,
  {
    language = "en",
    sessions = [PUSH, OLD],
  }: { language?: Language; sessions?: HistoryEntry[] } = {},
) {
  localStorage.setItem("sportime.fakeHistory.u1", JSON.stringify(sessions));
  render(
    <I18nProvider store={{ get: () => language, set: () => undefined }} browserLanguages={["en"]}>
      <UpdateProvider updater={createAppUpdater(() => undefined)}>
        <App
          timer={{
            clock: { now: () => NOW },
            cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
            voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
            soundStore: { get: () => null, set: vi.fn() },
            screenAwake: { acquire: vi.fn(), release: vi.fn() },
          }}
          workouts={createFakeWorkoutLibrary("u1")}
          history={createFakeHistoryLog("u1")}
          muscleCorrections={muscleCorrections}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>,
  );
  const tabs = screen.getByRole("navigation");
  fireEvent.click(within(tabs).getByRole("button", { name: TEXT[language].history }));
}

const openSession = (routine: string, language: Language = "en") => {
  const name = language === "en" ? `Open ${isolate(routine)}` : `Abrir ${isolate(routine)}`;
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
};
const setup = (
  corrections: MuscleCorrections | undefined,
  options: { language?: Language; sessions?: HistoryEntry[] } = {},
) => {
  renderApp(corrections, options);
  openSession("Push", options.language);
};

const map = (language: Language = "en") =>
  within(screen.getByRole("region", { name: TEXT[language].region }));
const step = (name: string, language: Language = "en") =>
  map(language).getAllByRole("button", { name })[0]!.getAttribute("data-intensity");
/** Presses a button that has the focus, as a browser gives it to the one clicked. */
const press = (button: HTMLElement) => {
  button.focus();
  fireEvent.click(button);
  return button;
};
const pencil = (name: string, language: Language = "en") =>
  map(language).getByRole("button", { name: TEXT[language].edit(name) });
const reviewButton = (language: Language = "en") =>
  map(language).getByRole("button", { name: TEXT[language].review });
const sheet = (name: string, language: Language = "en") =>
  within(screen.getByRole("dialog", { name: TEXT[language].sheet(name) }));
const list = (language: Language = "en") =>
  within(screen.getByRole("dialog", { name: TEXT[language].review }));
/** The option marked for a muscle in the open sheet. */
const marked = (muscle: string) =>
  within(within(screen.getByRole("dialog")).getByRole("group", { name: muscle }))
    .getAllByRole<HTMLInputElement>("radio")
    .filter(({ checked }) => checked)
    .map((radio) => radio.parentElement!.textContent);
const mark = (muscle: string, option: string) => {
  const group = within(screen.getByRole("dialog")).getByRole("group", { name: muscle });
  fireEvent.click(within(group).getByRole("radio", { name: option }));
};
const save = (language: Language = "en") => {
  press(within(screen.getByRole("dialog")).getByRole("button", { name: TEXT[language].save }));
};
const rows = (language: Language = "en") =>
  list(language)
    .getAllByRole("listitem")
    .map((row) => [...row.querySelectorAll("[data-part]")].map((part) => part.textContent));
const refusal = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("which muscles the map uses (D9)", () => {
  it("lets a correction replace the guess whole, from one subscription for the whole app", () => {
    const { store } = memoryCorrections([
      { key: "press banca", primary: ["calves"], secondary: [] },
    ]);
    setup(store);
    expect(step("Calves")).toBe("4");
    expect(step("Chest")).toBe("0");
    expect(step("Triceps")).toBe("0");
    // Another session, whose name is written otherwise, uses it too.
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    openSession("Old");
    expect(step("Calves")).toBe("4");
    expect(step("Chest")).toBe("0");
    expect(store.subscribe).toHaveBeenCalledOnce();
  });

  it("uses the guesses until the corrections load, and when they cannot be read", () => {
    let answer: (items: MuscleCorrection[]) => void = () => undefined;
    const { store, fail } = memoryCorrections([
      { key: "press banca", primary: ["calves"], secondary: [] },
    ]);
    const subscribe = store.subscribe.getMockImplementation()!;
    store.subscribe.mockImplementation((onData, onError) => {
      answer = onData;
      return subscribe(() => undefined, onError);
    });
    setup(store);
    expect(step("Chest")).toBe("4");
    act(() => {
      answer([{ key: "press banca", primary: ["calves"], secondary: [] }]);
    });
    expect(step("Chest")).toBe("0");
    expect(step("Calves")).toBe("4");
    fail();
    expect(step("Chest")).toBe("4");
    expect(step("Calves")).toBe("0");
    // Opening History again reads them again, as the listener stops for good after an error.
    expect(store.subscribe).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /^Profile/ }));
    fireEvent.click(screen.getByRole("button", { name: /^History/ }));
    expect(store.subscribe).toHaveBeenCalledTimes(2);
  });
});

describe("✎ on an exercise with no muscles assigned (S2)", () => {
  it("opens its sheet, and saving repaints the map at once, here and in past sessions", () => {
    const { store } = memoryCorrections();
    setup(store);
    press(pencil("Malabares"));
    expect(sheet("Malabares").getAllByRole("group")).toHaveLength(16);
    expect(
      sheet("Malabares").getByText(
        "This applies to every session with this exercise name, past and future.",
      ),
    ).toBeInTheDocument();
    // Nothing applies yet: every muscle starts at No.
    expect(
      sheet("Malabares")
        .getAllByRole<HTMLInputElement>("radio", { name: "No" })
        .every(({ checked }) => checked),
    ).toBe(true);
    mark("Forearms", "Primary");
    mark("Calves", "Secondary");
    save();
    // The server never answers here, and the map does not wait for it.
    expect(store.save).toHaveBeenCalledExactlyOnceWith({
      key: "malabares",
      primary: ["forearms"],
      secondary: ["calves"],
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(step("Forearms")).toBe("2");
    expect(step("Calves")).toBe("1");
    expect(map().queryByText("Malabares")).not.toBeInTheDocument();
    // Its ✎ went with it: the focus goes to what stays.
    expect(reviewButton()).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    openSession("Old");
    // Two sets of MALABARES there, the most of that session.
    expect(step("Forearms")).toBe("4");
  });

  it("keeps the focus on what stays when the ✎ goes only once the store repaints later", () => {
    const corrections = memoryCorrections([], { later: true });
    setup(corrections.store);
    const opener = press(pencil("Malabares"));
    mark("Forearms", "Primary");
    save();
    expect(opener).toHaveFocus();
    corrections.tell();
    expect(opener).not.toBeInTheDocument();
    expect(reviewButton()).toHaveFocus();
  });

  it("closes to its ✎ with Cancel or Escape, storing nothing", () => {
    const { store } = memoryCorrections();
    setup(store);
    const opener = press(pencil("Malabares"));
    mark("Forearms", "Primary");
    press(sheet("Malabares").getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    press(opener);
    // What was marked and cancelled is gone.
    expect(marked("Forearms")).toEqual(["No"]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(store.save).not.toHaveBeenCalled();
  });
});

describe("✎ on an exercise of a muscle's panel (S2, D5)", () => {
  const panel = (muscle: string) => within(screen.getByRole("region", { name: muscle }));

  it("opens its sheet with what applies now marked, and gives the focus back to the ✎", () => {
    const { store } = memoryCorrections();
    setup(store);
    fireEvent.click(map().getByRole("button", { name: "Chest" }));
    const opener = press(panel("Chest").getByRole("button", { name: TEXT.en.edit("Press banca") }));
    expect(marked("Chest")).toEqual(["Primary"]);
    expect(marked("Triceps")).toEqual(["Secondary"]);
    expect(marked("Shoulders")).toEqual(["Secondary"]);
    expect(marked("Calves")).toEqual(["No"]);
    // The focus starts at the first muscle's choice.
    expect(document.activeElement).toBe(
      within(sheet("Press banca").getByRole("group", { name: "Chest" })).getByRole("radio", {
        name: "Primary",
      }),
    );
    mark("Chest", "Secondary");
    mark("Triceps", "Primary");
    save();
    expect(store.save).toHaveBeenCalledExactlyOnceWith({
      key: "press banca",
      primary: ["triceps"],
      secondary: ["chest", "deltoids"],
    });
    expect(panel("Chest").getByRole("listitem")).toHaveTextContent(
      "Press banca — 2 sets · Secondary",
    );
    expect(opener).toHaveFocus();
  });

  it("moves the focus to what stays once the exercise leaves that muscle", () => {
    const { store } = memoryCorrections();
    setup(store);
    fireEvent.click(map().getByRole("button", { name: "Chest" }));
    press(panel("Chest").getByRole("button", { name: TEXT.en.edit("Press banca") }));
    mark("Chest", "No");
    save();
    expect(panel("Chest").getByText("No exercise of this session worked it.")).toBeInTheDocument();
    expect(reviewButton()).toHaveFocus();
  });
});

describe("reviewing the session's muscles (S4)", () => {
  it("lists every exercise with its muscles and where they come from", () => {
    const { store } = memoryCorrections([
      { key: "malabares", primary: ["forearms", "biceps"], secondary: ["calves"] },
    ]);
    setup(store, {
      sessions: [session("push", "Push", 9, ["Press banca", "Malabares", "Zumba", "!!!"])],
    });
    press(reviewButton());
    expect(rows()).toEqual([
      ["Press banca", "Primary: Chest", "Secondary: Shoulders, Triceps", "automatic"],
      ["Malabares", "Primary: Biceps, Forearms", "Secondary: Calves", "yours"],
      ["Zumba", "not recognised"],
      ["!!!", "not recognised"],
    ]);
    expect(list().queryByRole("button", { name: TEXT.en.edit("!!!") })).not.toBeInTheDocument();
    press(list().getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(reviewButton()).toHaveFocus();
  });

  it("returns to the list after saving or Back, with the focus on that row's ✎", () => {
    const { store } = memoryCorrections();
    setup(store);
    press(reviewButton());
    press(list().getByRole("button", { name: TEXT.en.edit("Malabares") }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    mark("Forearms", "Primary");
    save();
    expect(rows()[1]).toEqual(["Malabares", "Primary: Forearms", "yours"]);
    expect(list().getByRole("button", { name: TEXT.en.edit("Malabares") })).toHaveFocus();

    press(list().getByRole("button", { name: TEXT.en.edit("Press banca") }));
    expect(sheet("Press banca").queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    press(sheet("Press banca").getByRole("button", { name: "Back" }));
    expect(list().getByRole("button", { name: TEXT.en.edit("Press banca") })).toHaveFocus();
    expect(store.save).toHaveBeenCalledOnce();
    press(list().getByRole("button", { name: "Close" }));
    expect(reviewButton()).toHaveFocus();
  });

  it("goes back one level with each Escape: the sheet, then the list", () => {
    setup(memoryCorrections().store);
    press(reviewButton());
    press(list().getByRole("button", { name: TEXT.en.edit("Malabares") }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(list().getByRole("button", { name: TEXT.en.edit("Malabares") })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(reviewButton()).toHaveFocus();
  });
});

describe("the sheet", () => {
  it("refuses to save with nothing marked, says why and stores nothing (D8)", () => {
    const { store } = memoryCorrections();
    setup(store);
    fireEvent.click(map().getByRole("button", { name: "Chest" }));
    press(pencil("Press banca"));
    for (const muscle of ["Chest", "Triceps", "Shoulders"]) mark(muscle, "No");
    save();
    expect(sheet("Press banca").getByRole("alert")).toHaveTextContent(
      "Mark at least one muscle as Primary or Secondary.",
    );
    expect(store.save).not.toHaveBeenCalled();
    expect(step("Chest")).toBe("4");
    // Marking one takes the message away, and it can be saved.
    mark("Chest", "Secondary");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    save();
    expect(store.save).toHaveBeenCalledOnce();
  });

  it("offers the app's guess back only over a correction, removing it and any refusal kept of it", () => {
    const { store } = memoryCorrections([
      { key: "press banca", primary: ["calves"], secondary: [] },
    ]);
    setup(store);
    const useDetected = { name: "Use what the app detected" };
    press(pencil("Malabares"));
    expect(sheet("Malabares").queryByRole("button", useDetected)).not.toBeInTheDocument();
    press(sheet("Malabares").getByRole("button", { name: "Cancel" }));

    press(reviewButton());
    press(list().getByRole("button", { name: TEXT.en.edit("Press banca") }));
    expect(marked("Calves")).toEqual(["Primary"]);
    expect(marked("Chest")).toEqual(["No"]);
    press(sheet("Press banca").getByRole("button", useDetected));
    expect(store.remove).toHaveBeenCalledExactlyOnceWith("press banca");
    expect(store.dismissRefused).toHaveBeenCalledExactlyOnceWith("press banca");
    expect(store.save).not.toHaveBeenCalled();
    expect(rows()[0]).toEqual([
      "Press banca",
      "Primary: Chest",
      "Secondary: Shoulders, Triceps",
      "automatic",
    ]);
    expect(list().getByRole("button", { name: TEXT.en.edit("Press banca") })).toHaveFocus();
    expect(step("Chest")).toBe("4");
    expect(step("Calves")).toBe("0");
  });
});

describe("a change the server refuses (D11)", () => {
  const MESSAGE = `The change to ${isolate("Malabares")}'s muscles was not saved.`;
  const dismiss = `Dismiss the notice for ${isolate("Malabares")}`;
  const correct = (muscle: string) => {
    press(reviewButton());
    press(list().getByRole("button", { name: TEXT.en.edit("Malabares") }));
    mark(muscle, "Primary");
    save();
    press(list().getByRole("button", { name: "Close" }));
  };

  it("says so with the reason, never speaking of a workout, until dismissed", async () => {
    const answers: ((error: Error) => void)[] = [];
    const { store } = memoryCorrections([], {
      answer: () =>
        new Promise((_resolve, reject) => {
          answers.push(reject);
        }),
    });
    setup(store);
    correct("Forearms");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await act(async () => {
      answers[0]!(refusal("permission-denied"));
      await Promise.resolve();
    });
    expect(map().getByRole("alert")).toHaveTextContent(`${MESSAGE} The server refused the change.`);
    press(map().getByRole("button", { name: dismiss }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(reviewButton()).toHaveFocus();

    correct("Biceps");
    await act(async () => {
      answers[1]!(refusal("not-found"));
      await Promise.resolve();
    });
    expect(map().getByRole("alert").textContent).toBe(MESSAGE);
    // Changed again, the notice of the older change goes.
    correct("Abs");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says only the latest change's refusal, even one that arrives after leaving the session", async () => {
    const answers: ((error: Error) => void)[] = [];
    const { store } = memoryCorrections([], {
      answer: () =>
        new Promise((_resolve, reject) => {
          answers.push(reject);
        }),
    });
    setup(store);
    correct("Forearms");
    correct("Biceps");
    await act(async () => {
      answers[0]!(refusal("unavailable"));
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await act(async () => {
      answers[1]!(new Error("no code"));
      await Promise.resolve();
    });
    openSession("Push");
    expect(map().getByRole("alert").textContent).toBe(MESSAGE);
  });

  it("also says a refused return to the app's guess", async () => {
    const { store } = memoryCorrections(
      [{ key: "malabares", primary: ["calves"], secondary: [] }],
      { answer: () => Promise.reject(new Error("no code")) },
    );
    setup(store);
    press(reviewButton());
    press(list().getByRole("button", { name: TEXT.en.edit("Malabares") }));
    await act(async () => {
      press(sheet("Malabares").getByRole("button", { name: "Use what the app detected" }));
      await Promise.resolve();
    });
    press(list().getByRole("button", { name: "Close" }));
    expect(map().getByRole("alert").textContent).toBe(MESSAGE);
  });

  it("tells the ones refused on an earlier visit, naming those of this session", () => {
    const { store } = memoryCorrections([], { refused: ["curl", "malabares", "remo"] });
    setup(store);
    expect(
      map()
        .getAllByRole("alert")
        .map((alert) => alert.textContent),
    ).toEqual([
      MESSAGE,
      "The changes to the muscles of 2 exercises that are not in this session were not saved.",
    ]);
    press(map().getByRole("button", { name: dismiss }));
    expect(store.dismissRefused).toHaveBeenLastCalledWith("malabares");
    expect(map().getAllByRole("alert")).toHaveLength(1);
    press(map().getByRole("button", { name: "Dismiss the notice for other exercises" }));
    expect(store.dismissRefused.mock.calls).toEqual([["malabares"], ["curl"], ["remo"]]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("where nothing can be corrected", () => {
  it("offers no ✎ and no review without a corrections store, and lists the unassigned as text", () => {
    setup(undefined);
    fireEvent.click(map().getByRole("button", { name: "Chest" }));
    expect(screen.queryByRole("button", { name: /^Edit .*muscles$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: TEXT.en.review })).not.toBeInTheDocument();
    expect(map().getByText(/^No muscles assigned:/).textContent).toBe(
      "No muscles assigned: Malabares, !!!",
    );
  });

  it("offers no ✎ for a name with no letters or digits, though it is still listed", () => {
    setup(memoryCorrections().store);
    expect(map().getByText("!!!")).toBeInTheDocument();
    expect(
      map()
        .getAllByRole("button", { name: /^Edit .*muscles$/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([TEXT.en.edit("Malabares")]);
  });
});

it("says it all in Spanish", () => {
  const { store } = memoryCorrections(
    [{ key: "press banca", primary: ["calves"], secondary: ["abs"] }],
    { refused: ["malabares", "remo"] },
  );
  setup(store, { language: "es" });
  expect(
    map("es")
      .getAllByRole("alert")
      .map((alert) => alert.textContent),
  ).toEqual([
    `El cambio en los músculos de ${isolate("Malabares")} no se guardó.`,
    "El cambio en los músculos de un ejercicio que no está en esta sesión no se guardó.",
  ]);
  expect(
    map("es").getByRole("button", { name: `Cerrar el aviso de ${isolate("Malabares")}` }),
  ).toBeInTheDocument();
  expect(
    map("es").getByRole("button", { name: "Cerrar el aviso de otros ejercicios" }),
  ).toBeInTheDocument();

  press(reviewButton("es"));
  expect(rows("es")).toEqual([
    ["Press banca", "Principal: Gemelos", "Secundario: Abdominales", "tuyo"],
    ["Malabares", "no reconocido"],
    ["!!!", "no reconocido"],
  ]);
  press(list("es").getByRole("button", { name: TEXT.es.edit("Press banca") }));
  const open = sheet("Press banca", "es");
  expect(
    open.getByText(
      "Se aplica a todas las sesiones con este nombre de ejercicio, pasadas y futuras.",
    ),
  ).toBeInTheDocument();
  expect(open.getByRole("button", { name: "Volver" })).toBeInTheDocument();
  mark("Gemelos", "No");
  mark("Abdominales", "No");
  save("es");
  expect(open.getByRole("alert")).toHaveTextContent(
    "Marca al menos un músculo como Principal o Secundario.",
  );
  press(open.getByRole("button", { name: "Usar lo detectado por la app" }));
  expect(rows("es")[0]).toEqual([
    "Press banca",
    "Principal: Pecho",
    "Secundario: Hombros, Tríceps",
    "automático",
  ]);
  press(list("es").getByRole("button", { name: "Cerrar" }));
  press(pencil("Malabares", "es"));
  expect(sheet("Malabares", "es").getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
});
