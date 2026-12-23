import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { isolate } from "../../i18n/messages/isolate";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryLog } from "../application/ports";
import type { HistoryEntry } from "../domain/historyEntry";
import { createFakeHistoryLog } from "../infrastructure/fakeHistoryLog";
import { HistoryScreen } from "./HistoryScreen";

/** Thursday 2026-12-10, local time. */
const NOW = new Date(2026, 11, 10, 12).getTime();
const FINISHED = new Date(2026, 11, 9, 18, 30).getTime();
const KEY = "sportime.fakeHistory.u1";

const routine: HistoryEntry = {
  id: "r1",
  routine: "Día A",
  exercises: [
    { name: "Press banca", sets: [{ reps: 10, weight: 60, weightUnit: "kg" }, { reps: 8 }] },
    { name: "Remo", sets: [{ reps: 12 }] },
  ],
  finishedAt: FINISHED,
  activeMs: 1_830_000,
};

const timer: HistoryEntry = {
  id: "t1",
  config: defaultConfig("tabata"),
  finishedAt: new Date(2026, 11, 3, 18).getTime(),
  activeMs: 240_000,
  marks: 0,
};

const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "[]") as HistoryEntry[];

function renderWith(
  language: "en" | "es",
  list: HistoryEntry[] = [routine, timer],
  change: (log: HistoryLog) => HistoryLog = (log) => log,
) {
  localStorage.setItem(KEY, JSON.stringify(list));
  const log = change(createFakeHistoryLog("u1"));
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      <HistoryScreen log={log} now={() => NOW} />
    </I18nProvider>,
  );
  return log;
}

const longWhen = (language: string, at: number) =>
  new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(at);

/** The screen shown: History stays rendered, hidden, under the detail. */
const detail = () => within(screen.getByRole("main"));

const open = (name: RegExp) => {
  const button = screen.getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
  return button;
};

/** The table's rows below its header, as their cells' texts; a set per list item. */
const tableRows = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => {
          const items = cell.querySelectorAll("li");
          return items.length === 0
            ? cell.textContent
            : [...items].map((item) => item.textContent).join(" | ");
        }),
    );

beforeEach(() => {
  localStorage.clear();
});

describe("Session detail (history-session-edit T3, S4, S5, S7, D1)", () => {
  it("opens a routine session from Sessions with its table, one row per exercise, and goes back", () => {
    renderWith("en");
    const opener = open(/^Open .*Día A/);
    expect(screen.getByRole("heading", { level: 1, name: "Día A" })).toHaveFocus();
    expect(screen.queryByRole("heading", { level: 1, name: "History" })).not.toBeInTheDocument();
    expect(detail().getByText(longWhen("en", FINISHED))).toBeInTheDocument();
    expect(detail().getByText("30:30")).toBeInTheDocument();
    expect(screen.queryByText("Edited")).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("table"))
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Exercise", "Reps", "Weight"]);
    expect(tableRows()).toEqual([
      ["Press banca", "10 | 8", "60 kg | —"],
      ["Remo", "12", "—"],
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sessions" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /^Open .*Día A/ })).toBe(opener);
    expect(opener).toHaveFocus();
  });

  it("shows a timer session's settings read-only, without editing (D1, S2)", () => {
    renderWith("en");
    open(/^Open Tabata/);
    expect(screen.getByRole("heading", { level: 1, name: "Tabata" })).toBeInTheDocument();
    expect(detail().getByText("04:00")).toBeInTheDocument();
    const settings = within(screen.getByRole("region", { name: "Timer settings" }));
    const pairs = settings
      .getAllByRole("term")
      .map((term) => `${term.textContent}: ${term.nextElementSibling?.textContent}`);
    expect(pairs).toEqual([
      "Get ready: 00:10",
      "Work: 00:20",
      "Rest: 00:10",
      "Rounds: 8",
      "Sets: 1",
      "Rest between sets: 01:00",
    ]);
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("marks an edited session (S7)", () => {
    renderWith("es", [{ ...routine, editedAt: NOW - 1000 }]);
    open(/^Abrir .*Día A/);
    expect(screen.getByText("Editada")).toBeInTheDocument();
  });

  it("opens from the calendar's day and goes back to the same day (S4)", () => {
    renderWith("en");
    fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
    fireEvent.click(screen.getByRole("button", { name: "December 9: 1 routine" }));
    const day = within(screen.getByRole("region", { name: "Sessions on December 9" }));
    const opener = day.getByRole("button", { name: /^Open .*Día A/ });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole("heading", { level: 1, name: "Día A" })).toBeInTheDocument();
    expect(tableRows()).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Calendar" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "December 9: 1 routine" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("region", { name: "Sessions on December 9" })).toBeInTheDocument();
    expect(opener).toHaveFocus();
    // Still only listed there: no deleting from the calendar.
    expect(screen.queryByRole("button", { name: /^Delete session/ })).not.toBeInTheDocument();
  });

  it("keeps a row's delete button deleting, without opening the session", () => {
    renderWith("en");
    fireEvent.click(
      screen.getByRole("button", { name: `Delete session of ${longWhen("en", FINISHED)}` }),
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    expect(stored().map(({ id }) => id)).toEqual(["t1"]);
    expect(screen.queryByRole("button", { name: /^Open .*Día A/ })).not.toBeInTheDocument();
  });

  it("says it in Spanish", () => {
    renderWith("es");
    open(/^Abrir .*Día A/);
    expect(detail().getByText(longWhen("es", FINISHED))).toBeInTheDocument();
    // By accessible name: the short label beside the full one is hidden from it.
    const headers = within(screen.getByRole("table"));
    expect(headers.getAllByRole("columnheader")).toEqual(
      ["Ejercicio", "Repeticiones", "Peso"].map((name) =>
        headers.getByRole("columnheader", { name }),
      ),
    );
    expect(screen.getByRole("button", { name: "Volver" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    open(/^Abrir Tabata/);
    expect(screen.getByRole("region", { name: "Configuración del timer" })).toBeInTheDocument();
  });

  it("says when the session opened is no longer in the history", () => {
    const log = renderWith("en");
    open(/^Open .*Día A/);
    act(() => {
      void log.remove("r1");
    });
    expect(screen.getByText("This session is no longer in your history.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
  });
});

describe("Muscles worked (muscle-map T3; S2, S3, D3-D5)", () => {
  /** Press banca (2 sets): chest primary, triceps and shoulders secondary; Remo (1 set): upper
   * back primary, biceps, trapezius and shoulders secondary. */
  const muscles = (language: "en" | "es" = "en") =>
    within(
      screen.getByRole("region", {
        name: language === "en" ? "Muscles worked" : "Músculos trabajados",
      }),
    );
  const openRoutine = (language: "en" | "es" = "en", list?: HistoryEntry[]) => {
    renderWith(language, list);
    open(language === "en" ? /^Open .*Día A/ : /^Abrir .*Día A/);
  };
  /** Each drawing of a group's button (front and back), as its intensity step. */
  const steps = (name: string) =>
    muscles()
      .getAllByRole("button", { name })
      .map((button) => button.getAttribute("data-intensity"));

  it("shows the front and back below the exercises, each muscle colored by its sets (S3, D3)", () => {
    openRoutine();
    const region = screen.getByRole("region", { name: "Muscles worked" });
    // Below the exercises table.
    expect(
      screen.getByRole("table").compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(muscles().getByRole("figure", { name: "Front" })).toBeInTheDocument();
    expect(muscles().getByRole("figure", { name: "Back" })).toBeInTheDocument();
    // Chest 2 (the most), shoulders 1.5, triceps 1, upper back 1, biceps 0.5, trapezius 0.5.
    expect(steps("Chest")).toEqual(["4"]);
    expect(steps("Shoulders")).toEqual(["3", "3"]);
    expect(steps("Triceps")).toEqual(["2", "2"]);
    expect(steps("Upper back")).toEqual(["2"]);
    expect(steps("Biceps")).toEqual(["1"]);
    expect(steps("Trapezius")).toEqual(["1", "1"]);
    expect(steps("Quadriceps")).toEqual(["0"]);
    expect(steps("Glutes")).toEqual(["0"]);
  });

  it("explains the scale with a legend (D3)", () => {
    openRoutine();
    expect(muscles().getByText("Fewer sets")).toBeInTheDocument();
    expect(muscles().getByText("More sets")).toBeInTheDocument();
    expect(muscles().getByText("Secondary muscles count half a set.")).toBeInTheDocument();
  });

  it("lists the muscles worked with their sets, as text, most worked first (D3)", () => {
    openRoutine();
    const summary = muscles().getByText("List of muscles worked");
    expect(summary.tagName).toBe("SUMMARY");
    const list = within(summary.parentElement!).getByRole("list");
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Chest: 2 sets",
      "Shoulders: 1.5 sets",
      "Triceps: 1 set",
      "Upper back: 1 set",
      "Biceps: 0.5 sets",
      "Trapezius: 0.5 sets",
    ]);
  });

  it("shows a muscle's exercises, sets and role when it is selected, until selected again or closed (D5)", () => {
    openRoutine();
    const shoulders = muscles().getAllByRole("button", { name: "Shoulders" })[0]!;
    expect(screen.queryByRole("region", { name: "Shoulders" })).not.toBeInTheDocument();
    fireEvent.click(shoulders);
    expect(shoulders).toHaveAttribute("aria-pressed", "true");
    const panel = within(screen.getByRole("region", { name: "Shoulders" }));
    expect(panel.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Press banca — 2 sets · Secondary",
      "Remo — 1 set · Secondary",
    ]);
    fireEvent.click(shoulders);
    expect(screen.queryByRole("region", { name: "Shoulders" })).not.toBeInTheDocument();
    expect(shoulders).toHaveAttribute("aria-pressed", "false");

    const chest = muscles().getByRole("button", { name: "Chest" });
    fireEvent.keyDown(chest, { key: "Enter" });
    const chestPanel = within(screen.getByRole("region", { name: "Chest" }));
    expect(chestPanel.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Press banca — 2 sets · Primary",
    ]);
    fireEvent.click(chestPanel.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Chest" })).not.toBeInTheDocument();
    expect(chest).toHaveFocus();

    // Another session's muscle, not worked in this one.
    fireEvent.click(muscles().getByRole("button", { name: "Quadriceps" }));
    const quadriceps = within(screen.getByRole("region", { name: "Quadriceps" }));
    expect(quadriceps.getByText("No exercise of this session worked it.")).toBeInTheDocument();
    expect(quadriceps.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("lists the exercises with no muscles assigned, which color nothing (D4)", () => {
    openRoutine("en", [
      {
        ...routine,
        exercises: [
          { name: "Malabares", sets: [{ reps: 3 }] },
          { name: "Remo", sets: [{ reps: 12 }] },
          { name: "Zumba", sets: [{ reps: 1 }, { reps: 1 }] },
        ],
      },
    ]);
    expect(muscles().getByText(/^No muscles assigned:/).textContent).toBe(
      "No muscles assigned: Malabares, Zumba",
    );
    expect(steps("Upper back")).toEqual(["4"]);
  });

  it("shows a neutral body and the unassigned exercises when none is known", () => {
    openRoutine("en", [{ ...routine, exercises: [{ name: "Malabares", sets: [{ reps: 3 }] }] }]);
    for (const button of muscles().getAllByRole("button", { pressed: false })) {
      expect(button).toHaveAttribute("data-intensity", "0");
    }
    expect(muscles().getByText(/^No muscles assigned:/)).toHaveTextContent(
      "No muscles assigned: Malabares",
    );
    expect(muscles().queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows nothing when no exercise has a name to tell its muscles, nor for a timer", () => {
    openRoutine("en", [{ ...routine, exercises: [{ sets: [{ reps: 5 }] }] }, timer]);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Muscles worked" })).not.toBeInTheDocument();
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    open(/^Open Tabata/);
    expect(screen.queryByRole("region", { name: "Muscles worked" })).not.toBeInTheDocument();
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
  });

  it("says it in Spanish", () => {
    openRoutine("es", [
      { ...routine, exercises: [...routine.exercises, { name: "Malabares", sets: [{}] }] },
    ]);
    expect(muscles("es").getByRole("figure", { name: "Frente" })).toBeInTheDocument();
    expect(muscles("es").getByRole("figure", { name: "Espalda" })).toBeInTheDocument();
    expect(muscles("es").getByText("Menos series")).toBeInTheDocument();
    expect(muscles("es").getByText("Más series")).toBeInTheDocument();
    expect(
      muscles("es").getByText("Los músculos secundarios cuentan media serie."),
    ).toBeInTheDocument();
    const summary = muscles("es").getByText("Lista de músculos trabajados");
    expect(
      within(summary.parentElement!)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Pecho: 2 series",
      "Hombros: 1,5 series",
      "Tríceps: 1 serie",
      "Espalda alta: 1 serie",
      "Bíceps: 0,5 series",
      "Trapecios: 0,5 series",
    ]);
    expect(muscles("es").getByText(/^Sin músculos asignados:/)).toHaveTextContent(
      "Sin músculos asignados: Malabares",
    );
    fireEvent.click(muscles("es").getAllByRole("button", { name: "Hombros" })[0]!);
    const panel = within(screen.getByRole("region", { name: "Hombros" }));
    expect(panel.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Press banca — 2 series · Secundario",
      "Remo — 1 serie · Secundario",
    ]);
    fireEvent.click(panel.getByRole("button", { name: "Cerrar" }));
    fireEvent.click(muscles("es").getByRole("button", { name: "Cuádriceps" }));
    expect(
      within(screen.getByRole("region", { name: "Cuádriceps" })).getByText(
        "Ningún ejercicio de esta sesión lo trabajó.",
      ),
    ).toBeInTheDocument();
    for (const name of ["Pecho", "Hombros", "Bíceps", "Tríceps", "Antebrazos", "Abdominales"]) {
      expect(muscles("es").getAllByRole("button", { name }).length, name).toBeGreaterThan(0);
    }
    for (const name of ["Oblicuos", "Trapecios", "Espalda alta", "Espalda baja", "Glúteos"]) {
      expect(muscles("es").getAllByRole("button", { name }).length, name).toBeGreaterThan(0);
    }
    for (const name of ["Isquiotibiales", "Aductores", "Gemelos", "Tibial anterior"]) {
      expect(muscles("es").getAllByRole("button", { name }).length, name).toBeGreaterThan(0);
    }
  });

  it("offers a ? by its heading that opens the muscle map help (feature-help T2, D2)", () => {
    openRoutine();
    const heading = muscles().getByRole("heading", { level: 2, name: "Muscles worked" });
    const help = muscles().getByRole("button", { name: "Help: Muscle map" });
    expect(help).toHaveTextContent("?");
    expect(help.parentElement).toBe(heading.parentElement);
    fireEvent.click(help);
    const dialog = screen.getByRole("dialog", { name: "Muscle map" });
    expect(dialog).toHaveAccessibleDescription(
      "Shows the muscles this session worked: the more sets, the stronger the red.",
    );
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(help).toHaveFocus();
  });

  it("shows a tip by the map until its × is pressed, then never again (feature-help T2, D3)", () => {
    openRoutine();
    const tip = muscles().getByRole("note");
    expect(tip).toHaveTextContent("Tap a muscle to see which exercises worked it.");
    // Between the heading and the map.
    expect(
      tip.compareDocumentPosition(muscles().getByRole("figure", { name: "Front" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole("note")).toHaveLength(1);
    fireEvent.click(within(tip).getByRole("button", { name: "Dismiss tip" }));
    expect(muscles().queryByRole("note")).not.toBeInTheDocument();
    expect(muscles().getByRole("button", { name: "Help: Muscle map" })).toHaveFocus();
    expect(JSON.parse(localStorage.getItem("sportime.help") ?? "null")).toEqual({
      tips: ["muscle-map-tap"],
      news: [],
    });
    // Another visit to the session, or to another one, shows no tip.
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    open(/^Open .*Día A/);
    expect(muscles().getByRole("figure", { name: "Front" })).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("says the tip and the ? in Spanish", () => {
    openRoutine("es");
    expect(muscles("es").getByRole("button", { name: "Ayuda: Mapa muscular" })).toBeInTheDocument();
    expect(muscles("es").getByRole("note")).toHaveTextContent(
      "Toca un músculo para ver qué ejercicios lo trabajaron.",
    );
    expect(
      within(muscles("es").getByRole("note")).getByRole("button", { name: "Cerrar sugerencia" }),
    ).toBeInTheDocument();
  });
});

describe("Editing a routine session (history-session-edit T4, S2, S3, S6, S7)", () => {
  const form = () => within(screen.getByRole("form", { name: "Edit session" }));
  const exercise = (position: number) =>
    within(form().getByRole("group", { name: `Exercise ${position}` }));
  const set = (exercisePosition: number, position: number) =>
    within(exercise(exercisePosition).getByRole("group", { name: `Set ${position}` }));
  const type = (element: HTMLElement, value: string) => {
    fireEvent.change(element, { target: { value } });
  };
  const startEditing = (language: "en" | "es" = "en", list?: HistoryEntry[]) => {
    const log = renderWith(language, list);
    open(language === "en" ? /^Open .*Día A/ : /^Abrir .*Día A/);
    fireEvent.click(screen.getByRole("button", { name: language === "en" ? "Edit" : "Editar" }));
    return log;
  };
  const save = () => {
    fireEvent.click(form().getByRole("button", { name: "Save changes" }));
  };
  const dialog = () => within(screen.getByRole("alertdialog"));

  it("fills the form from the session", () => {
    startEditing();
    expect(form().getByLabelText("Date")).toHaveValue("2026-12-09");
    expect(form().getByLabelText("Time")).toHaveValue("18:30");
    expect(form().getByLabelText("Minutes")).toHaveValue("30");
    expect(form().getByLabelText("Seconds")).toHaveValue("30");
    expect(exercise(1).getByLabelText("Exercise name")).toHaveValue("Press banca");
    expect(set(1, 1).getByLabelText("Reps")).toHaveValue("10");
    expect(set(1, 1).getByLabelText("Weight")).toHaveValue("60");
    expect(set(1, 1).getByLabelText("Weight unit")).toHaveValue("kg");
    expect(set(1, 2).getByLabelText("Reps")).toHaveValue("8");
    expect(set(1, 2).getByLabelText("Weight")).toHaveValue("");
    expect(exercise(2).getByLabelText("Exercise name")).toHaveValue("Remo");
    expect(form().queryByRole("group", { name: "Exercise 3" })).not.toBeInTheDocument();
    expect(form().getByLabelText("Date")).toHaveFocus();
  });

  it("saves the edited values after confirming, marks the session edited and shows them (S3, S6, S7)", () => {
    startEditing();
    type(exercise(1).getByLabelText("Exercise name"), "Press inclinado");
    type(set(1, 2).getByLabelText("Reps"), "9");
    type(set(1, 2).getByLabelText("Weight"), "62.5");
    type(set(1, 2).getByLabelText("Weight unit"), "lb");
    type(form().getByLabelText("Date"), "2026-12-08");
    type(form().getByLabelText("Time"), "07:15");
    type(form().getByLabelText("Minutes"), "45");
    type(form().getByLabelText("Seconds"), "0");
    save();

    expect(
      dialog().getByRole("heading", { name: "Save the changes to this session?" }),
    ).toBeInTheDocument();
    const confirm = dialog().getByRole("button", { name: "Save changes" });
    expect(confirm.className).not.toMatch(/danger/);
    expect(stored()[0]).toEqual(routine);
    fireEvent.click(confirm);

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Día A" })).toHaveFocus();
    expect(screen.getByText("Edited")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Changes saved.");
    expect(detail().getByText("45:00")).toBeInTheDocument();
    const when = new Date(2026, 11, 8, 7, 15).getTime();
    expect(detail().getByText(longWhen("en", when))).toBeInTheDocument();
    expect(tableRows()).toEqual([
      ["Press inclinado", "10 | 9", "60 kg | 62.5 lb"],
      ["Remo", "12", "—"],
    ]);
    expect(stored().find(({ id }) => id === "r1")).toEqual({
      id: "r1",
      routine: "Día A",
      exercises: [
        {
          name: "Press inclinado",
          sets: [
            { reps: 10, weight: 60, weightUnit: "kg" },
            { reps: 9, weight: 62.5, weightUnit: "lb" },
          ],
        },
        { name: "Remo", sets: [{ reps: 12 }] },
      ],
      finishedAt: when,
      activeMs: 2_700_000,
      editedAt: NOW,
    });
  });

  it("recomputes the derived views from the edited session (S8)", () => {
    startEditing();
    type(set(1, 1).getByLabelText("Weight"), "80");
    save();
    fireEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Progress" }));
    const records = within(screen.getByRole("region", { name: "Personal records" }));
    expect(records.getByText(/Heaviest: 80 kg/)).toBeInTheDocument();
  });

  it("keeps the typed values when the confirmation is cancelled, and Cancel discards them", () => {
    startEditing();
    type(set(1, 1).getByLabelText("Reps"), "11");
    save();
    fireEvent.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(set(1, 1).getByLabelText("Reps")).toHaveValue("11");
    expect(stored()[0]).toEqual(routine);

    fireEvent.click(form().getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Día A" })).toHaveFocus();
    expect(tableRows()[0]).toEqual(["Press banca", "10 | 8", "60 kg | —"]);
    expect(screen.queryByText("Edited")).not.toBeInTheDocument();
    expect(stored()[0]).toEqual(routine);
  });

  it("shows each field's error and saves nothing (D2)", () => {
    const update = vi.fn(() => Promise.resolve());
    renderWith("en", [routine, timer], (log) => ({ ...log, update }));
    open(/^Open .*Día A/);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    type(set(1, 1).getByLabelText("Reps"), "abc");
    type(set(1, 2).getByLabelText("Weight"), "1,2,3");
    type(form().getByLabelText("Date"), "2026-12-11");
    type(form().getByLabelText("Seconds"), "75");
    save();

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(set(1, 1).getByLabelText("Reps")).toHaveAttribute("aria-invalid", "true");
    expect(set(1, 1).getByLabelText("Reps")).toHaveAccessibleDescription(
      "Use a whole number from 1 to 999.",
    );
    expect(set(1, 2).getByLabelText("Weight")).toHaveAccessibleDescription(
      "Use a number like 62.5.",
    );
    expect(form().getByLabelText("Date")).toHaveAccessibleDescription(
      "The session cannot finish in the future.",
    );
    expect(form().getByLabelText("Seconds")).toHaveAccessibleDescription(
      "Use whole minutes and 0 to 59 seconds.",
    );
    expect(set(2, 1).getByLabelText("Reps")).toHaveAttribute("aria-invalid", "false");
    expect(update).not.toHaveBeenCalled();
    expect(stored()[0]).toEqual(routine);
  });

  it("adds and removes sets and exercises, within the limits (S3, D2)", () => {
    startEditing("en", [
      {
        ...routine,
        exercises: [
          {
            name: "Press banca",
            sets: Array.from({ length: 19 }, () => ({ reps: 5 })),
          },
        ],
      },
    ]);
    // A single exercise cannot be removed.
    expect(exercise(1).getByRole("button", { name: "Remove exercise 1" })).toBeDisabled();
    fireEvent.click(exercise(1).getByRole("button", { name: "Add set" }));
    expect(set(1, 20).getByLabelText("Reps")).toHaveValue("");
    expect(set(1, 20).getByLabelText("Weight unit")).toHaveValue("kg");
    expect(exercise(1).getByRole("button", { name: "Add set" })).toBeDisabled();
    expect(exercise(1).getByText("20 sets is the most per exercise.")).toBeInTheDocument();
    fireEvent.click(exercise(1).getByRole("button", { name: "Remove set 1 of exercise 1" }));
    expect(exercise(1).queryByRole("group", { name: "Set 20" })).not.toBeInTheDocument();
    expect(exercise(1).getByRole("button", { name: "Add set" })).toBeEnabled();

    fireEvent.click(form().getByRole("button", { name: "Add exercise" }));
    expect(exercise(2).getByLabelText("Exercise name")).toHaveValue("");
    expect(exercise(2).getAllByRole("group", { name: /^Set / })).toHaveLength(1);
    // A single set cannot be removed either.
    expect(exercise(2).getByRole("button", { name: "Remove set 1 of exercise 2" })).toBeDisabled();
    type(exercise(2).getByLabelText("Exercise name"), "Remo");
    type(set(2, 1).getByLabelText("Reps"), "12");
    expect(exercise(1).getByRole("button", { name: "Remove exercise 1" })).toBeEnabled();
    fireEvent.click(exercise(1).getByRole("button", { name: "Remove exercise 1" }));
    expect(exercise(1).getByLabelText("Exercise name")).toHaveValue("Remo");
    expect(form().queryByRole("group", { name: "Exercise 2" })).not.toBeInTheDocument();

    save();
    fireEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    expect(tableRows()).toEqual([["Remo", "12"]]);
  });

  it("limits each field to the length its domain limit needs", () => {
    startEditing();
    // Minutes up to a week (10080), seconds up to 59, reps one digit past 999 and a weight
    // like 1000.0, so a value just over a limit is said to be wrong rather than cut off.
    expect(form().getByLabelText("Minutes")).toHaveAttribute("maxlength", "5");
    expect(form().getByLabelText("Seconds")).toHaveAttribute("maxlength", "2");
    expect(set(1, 1).getByLabelText("Reps")).toHaveAttribute("maxlength", "4");
    expect(set(1, 1).getByLabelText("Weight")).toHaveAttribute("maxlength", "6");
    expect(exercise(1).getByLabelText("Exercise name")).toHaveAttribute("maxlength", "40");
  });

  // Finding buttons by role among 150 exercises takes jsdom about 6 s on a slow machine.
  it("stops adding exercises at 150", () => {
    startEditing("en", [
      {
        ...routine,
        exercises: Array.from({ length: 149 }, () => ({ sets: [{ reps: 5 }] })),
      },
    ]);
    fireEvent.click(form().getByRole("button", { name: "Add exercise" }));
    expect(form().getByRole("button", { name: "Add exercise" })).toBeDisabled();
    expect(form().getByText("150 exercises is the most per session.")).toBeInTheDocument();
  }, 30_000);

  it("shows why a save failed, such as the session deleted elsewhere, and keeps the typed values", async () => {
    const refusal = Object.assign(new Error("gone"), { code: "not-found" });
    let reject: (error: unknown) => void = () => undefined;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderWith("en", [routine, timer], (log) => ({
      ...log,
      update: () =>
        new Promise<void>((_, rejectUpdate) => {
          reject = rejectUpdate;
        }),
    }));
    open(/^Open .*Día A/);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    type(set(1, 1).getByLabelText("Reps"), "11");
    save();
    fireEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await act(async () => {
      reject(refusal);
      await Promise.resolve();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "That workout no longer exists: it was deleted on another device.",
    );
    expect(set(1, 1).getByLabelText("Reps")).toHaveValue("11");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("says a refusal without a known reason with its own message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderWith("en", [routine, timer], (log) => ({
      ...log,
      update: () => Promise.reject(new Error("boom")),
    }));
    open(/^Open .*Día A/);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    save();
    await act(async () => {
      fireEvent.click(dialog().getByRole("button", { name: "Save changes" }));
      await Promise.resolve();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("The changes could not be saved.");
    expect(form().getByLabelText("Minutes")).toHaveValue("30");
    vi.restoreAllMocks();
  });

  it("says it in Spanish", () => {
    startEditing("es");
    const formEs = within(screen.getByRole("form", { name: "Editar sesión" }));
    expect(formEs.getByLabelText("Fecha")).toBeInTheDocument();
    expect(formEs.getByLabelText("Hora")).toBeInTheDocument();
    expect(formEs.getByLabelText("Minutos")).toBeInTheDocument();
    expect(formEs.getByLabelText("Segundos")).toBeInTheDocument();
    const first = within(formEs.getByRole("group", { name: "Ejercicio 1" }));
    expect(first.getByLabelText("Nombre del ejercicio")).toHaveValue("Press banca");
    expect(first.getByRole("button", { name: "Agregar serie" })).toBeInTheDocument();
    expect(
      first.getByRole("button", { name: "Quitar la serie 2 del ejercicio 1" }),
    ).toBeInTheDocument();
    const firstSet = within(first.getByRole("group", { name: "Serie 1" }));
    expect(firstSet.getByLabelText("Reps")).toHaveValue("10");
    expect(firstSet.getByLabelText("Peso")).toHaveValue("60");
    expect(firstSet.getByLabelText("Unidad de peso")).toHaveValue("kg");
    fireEvent.change(formEs.getByLabelText("Fecha"), { target: { value: "2026-12-31" } });
    fireEvent.click(formEs.getByRole("button", { name: "Guardar cambios" }));
    expect(formEs.getByLabelText("Fecha")).toHaveAccessibleDescription(
      "La sesión no puede terminar en el futuro.",
    );
    fireEvent.change(formEs.getByLabelText("Fecha"), { target: { value: "2026-12-09" } });
    fireEvent.click(formEs.getByRole("button", { name: "Guardar cambios" }));
    const confirm = within(screen.getByRole("alertdialog"));
    expect(
      confirm.getByRole("heading", { name: "¿Guardar los cambios de esta sesión?" }),
    ).toBeInTheDocument();
    fireEvent.click(confirm.getByRole("button", { name: "Guardar cambios" }));
    expect(screen.getByText("Editada")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cambios guardados.");
  });
});

describe("A save's failure that arrives later (history-session-edit T6, S6, S9)", () => {
  /** Saves that settle only when the test says, in the order they were made. */
  const heldUpdates = () => {
    const held: { resolve: () => void; reject: (error: unknown) => void }[] = [];
    const update = () =>
      new Promise<void>((resolve, reject) => {
        held.push({ resolve, reject });
      });
    return { held, update };
  };
  const refusal = (code: string) => Object.assign(new Error(code), { code });
  const editAndSave = (reps: string, language: "en" | "es" = "en") => {
    const en = language === "en";
    fireEvent.click(screen.getByRole("button", { name: en ? "Edit" : "Editar" }));
    const form = within(screen.getByRole("form", { name: en ? "Edit session" : "Editar sesión" }));
    const first = within(form.getByRole("group", { name: en ? "Exercise 1" : "Ejercicio 1" }));
    fireEvent.change(
      within(first.getByRole("group", { name: en ? "Set 1" : "Serie 1" })).getByLabelText("Reps"),
      {
        target: { value: reps },
      },
    );
    fireEvent.click(form.getByRole("button", { name: en ? "Save changes" : "Guardar cambios" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: en ? "Save changes" : "Guardar cambios",
      }),
    );
  };
  const settle = async (step: () => void) => {
    await act(async () => {
      step();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    return () => {
      vi.restoreAllMocks();
    };
  });

  it.each([
    ["not-found", " That workout no longer exists: it was deleted on another device."],
    [
      "permission-denied",
      " The server refused the change. Update the app; if it keeps happening, write to us.",
    ],
    ["internal", ""],
  ])(
    "reports a %s refusal in History, naming the session, once Back was pressed",
    async (code, reason) => {
      const { held, update } = heldUpdates();
      renderWith("en", [routine, timer], (log) => ({ ...log, update }));
      open(/^Open .*Día A/);
      editAndSave("11");
      expect(screen.getByRole("status")).toHaveTextContent("Changes saved.");
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      await settle(() => {
        held[0]?.reject(refusal(code));
      });
      expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
      expect(screen.getByRole("alert").textContent).toBe(
        `The changes to ${isolate("Día A")} of ${longWhen("en", FINISHED)} could not be saved.${reason}`,
      );
      expect(stored()[0]).toEqual(routine);
    },
  );

  it("says it in Spanish", async () => {
    const { held, update } = heldUpdates();
    renderWith("es", [routine, timer], (log) => ({ ...log, update }));
    open(/^Abrir .*Día A/);
    editAndSave("11", "es");
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    await settle(() => {
      held[0]?.reject(refusal("not-found"));
    });
    expect(screen.getByRole("alert").textContent).toBe(
      `No se pudieron guardar los cambios de ${isolate("Día A")} del ${longWhen("es", FINISHED)}. Ese entrenamiento ya no existe: se borró en otro dispositivo.`,
    );
  });

  it("withdraws the report once the session is saved again", async () => {
    const { held, update } = heldUpdates();
    renderWith("en", [routine, timer], (log) => ({ ...log, update }));
    open(/^Open .*Día A/);
    editAndSave("11");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await settle(() => {
      held[0]?.reject(refusal("internal"));
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();

    open(/^Open .*Día A/);
    editAndSave("12");
    await settle(() => {
      held[1]?.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows no failure for a save superseded by a newer one, on the detail", async () => {
    const { held, update } = heldUpdates();
    renderWith("en", [routine, timer], (log) => ({ ...log, update }));
    open(/^Open .*Día A/);
    editAndSave("11");
    editAndSave("12");
    await settle(() => {
      held[1]?.resolve();
      held[0]?.reject(refusal("not-found"));
    });
    expect(held).toHaveLength(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Changes saved.");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows no failure for a superseded save that fails after Back", async () => {
    const { held, update } = heldUpdates();
    renderWith("en", [routine, timer], (log) => ({ ...log, update }));
    open(/^Open .*Día A/);
    editAndSave("11");
    editAndSave("12");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await settle(() => {
      held[1]?.resolve();
      held[0]?.reject(refusal("not-found"));
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
