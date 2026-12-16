import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MESSAGES } from "../../i18n/messages";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { BodyLog, BodyUnitsStore } from "../application/ports";
import type { BodyEntry } from "../domain/bodyEntry";
import { createFakeBodyLog } from "../infrastructure/fakeBodyLog";
import { BodyScreen } from "./BodyScreen";

/** Tuesday 15 December 2026, noon, local time. */
const NOW = new Date(2026, 11, 15, 12).getTime();

const stored = (): BodyEntry[] =>
  (
    JSON.parse(localStorage.getItem("sportime.fakeBody.test") ?? "[]") as (BodyEntry & {
      id?: string;
    })[]
  ).map(({ id: _id, ...entry }) => entry);

function seed(entries: BodyEntry[]) {
  localStorage.setItem(
    "sportime.fakeBody.test",
    JSON.stringify(entries.map((entry, index) => ({ ...entry, id: `e${index}` }))),
  );
}

interface Options {
  log?: BodyLog;
  units?: string | null;
}

function renderIn(
  language: "en" | "es",
  { log = createFakeBodyLog("test"), units = null }: Options = {},
) {
  const unitsStore = {
    get: vi.fn<BodyUnitsStore["get"]>(() => units),
    set: vi.fn<BodyUnitsStore["set"]>(),
  };
  const onBack = vi.fn();
  render(
    <I18nProvider
      store={{ get: () => language, set: () => undefined }}
      browserLanguages={[language]}
    >
      <BodyScreen log={log} unitsStore={unitsStore} now={() => NOW} onBack={onBack} />
    </I18nProvider>,
  );
  return { unitsStore, onBack, log };
}

const field = (name: string) => screen.getByRole("textbox", { name });
const type = (name: string, value: string) => {
  fireEvent.change(field(name), { target: { value } });
};
const date = () => screen.getByLabelText<HTMLInputElement>(/^(Date|Fecha)$/);
const click = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const entries = () =>
  within(screen.getByRole("list", { name: /^(Entries|Registros)$/ }))
    .getAllByRole("listitem")
    // The day and its values, before the Edit and Delete buttons.
    .map((item) => item.firstElementChild?.textContent);
/** A refusal as Firestore reports it, with its code. */
const refusal = (code: string) => Object.assign(new Error(`Firestore refused: ${code}`), { code });

/** A log whose refused days (T5c) the test decides, telling the page as the real one does. */
function refusingLog(initial: string[]) {
  let current = initial;
  const listeners = new Set<(dates: string[]) => void>();
  const tell = (dates: string[]) => {
    current = dates;
    listeners.forEach((listener) => {
      listener(current);
    });
  };
  const dismissRefused = vi.fn((date: string) => {
    tell(current.filter((day) => day !== date));
  });
  const log: BodyLog = {
    ...createFakeBodyLog("test"),
    subscribeRefused(listener) {
      listeners.add(listener);
      listener(current);
      return () => {
        listeners.delete(listener);
      };
    },
    dismissRefused,
  };
  return { log, tell, dismissRefused, listeners };
}

describe("BodyScreen (body log T3)", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("titles the page, goes back, and starts empty with today's date and the six measures (S1, S4, S5, D6)", () => {
    const { onBack } = renderIn("en");
    expect(screen.getByRole("heading", { level: 1, name: "My body" })).toBeInTheDocument();
    expect(
      screen.getByText("No entries yet. Log your weight or measurements to see how they change."),
    ).toBeInTheDocument();
    expect(date()).toHaveAttribute("type", "date");
    expect(date()).toHaveValue("2026-12-15");
    expect(date()).toHaveAttribute("max", "2026-12-15");
    for (const name of [
      "Weight (kg)",
      "Waist (cm)",
      "Chest (cm)",
      "Hips (cm)",
      "Arm (cm)",
      "Thigh (cm)",
    ]) {
      expect(field(name)).toHaveValue("");
    }
    click("Back");
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("says it in Spanish", () => {
    renderIn("es");
    expect(screen.getByRole("heading", { level: 1, name: "Mi cuerpo" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Todavía no hay registros. Anota tu peso o tus medidas para ver su evolución.",
      ),
    ).toBeInTheDocument();
    for (const name of [
      "Peso (kg)",
      "Cintura (cm)",
      "Pecho (cm)",
      "Cadera (cm)",
      "Brazo (cm)",
      "Muslo (cm)",
    ]) {
      expect(field(name)).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Volver" })).toBeInTheDocument();
  });

  describe("saving (S3, S4, D1, D2)", () => {
    it("saves today's values with a decimal comma, says so and lists them (S1)", () => {
      renderIn("es");
      type("Peso (kg)", "80,5");
      type("Cintura (cm)", "85");
      click("Guardar");
      expect(stored()).toEqual([{ date: "2026-12-15", weightG: 80_500, waistMm: 850 }]);
      expect(screen.getByRole("status")).toHaveTextContent(
        "Se guardó el registro del 15 dic 2026.",
      );
      expect(entries()).toEqual(["15 dic 2026Peso 80,5 kg · Cintura 85 cm"]);
      // Ready for the next one.
      expect(field("Peso (kg)")).toHaveValue("");
      expect(date()).toHaveValue("2026-12-15");
    });

    it("saves a past day picked in the date field", () => {
      renderIn("en");
      fireEvent.change(date(), { target: { value: "2026-11-30" } });
      type("Weight (kg)", "79.9");
      click("Save");
      expect(stored()).toEqual([{ date: "2026-11-30", weightG: 79_900 }]);
      expect(screen.getByRole("status")).toHaveTextContent("Saved the entry for Nov 30, 2026.");
    });

    it("replaces the day's entry and says it did (S3)", () => {
      seed([{ date: "2026-12-15", weightG: 81_000, chestMm: 1_000 }]);
      renderIn("en");
      type("Weight (kg)", "80");
      click("Save");
      expect(stored()).toEqual([{ date: "2026-12-15", weightG: 80_000 }]);
      expect(screen.getByRole("status")).toHaveTextContent("Replaced the entry for Dec 15, 2026.");
      expect(entries()).toEqual(["Dec 15, 2026Weight 80 kg"]);
    });

    it("says it is saved even offline, where the save never settles (S8)", () => {
      const save = vi.fn(() => new Promise<void>(() => undefined));
      renderIn("en", { log: { ...createFakeBodyLog("test"), save } });
      type("Weight (kg)", "80");
      click("Save");
      expect(save).toHaveBeenCalledExactlyOnceWith({ date: "2026-12-15", weightG: 80_000 });
      expect(screen.getByRole("status")).toHaveTextContent("Saved the entry for Dec 15, 2026.");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("validation (S4, D1)", () => {
    const renderSpy = (language: "en" | "es" = "en", units: string | null = null) => {
      const log = createFakeBodyLog("test");
      const save = vi.spyOn(log, "save");
      renderIn(language, { log, units });
      return save;
    };
    const errorOf = (name: string) => {
      const input = field(name);
      expect(input).toHaveAttribute("aria-invalid", "true");
      return document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent;
    };

    it("explains each wrong field and saves nothing", () => {
      const save = renderSpy();
      type("Weight (kg)", "abc");
      type("Waist (cm)", "9,9");
      type("Chest (cm)", "300.1");
      type("Hips (cm)", "90");
      click("Save");
      expect(errorOf("Weight (kg)")).toBe("Enter a number with up to one decimal, like 80.5.");
      expect(errorOf("Waist (cm)")).toBe("Enter a value from 10 cm to 300 cm.");
      expect(errorOf("Chest (cm)")).toBe("Enter a value from 10 cm to 300 cm.");
      expect(field("Hips (cm)")).not.toHaveAttribute("aria-invalid", "true");
      expect(save).not.toHaveBeenCalled();
      expect(stored()).toEqual([]);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("gives the weight's range and the Spanish texts", () => {
      const save = renderSpy("es");
      type("Peso (kg)", "19,9");
      type("Brazo (cm)", "1,25");
      click("Guardar");
      expect(errorOf("Peso (kg)")).toBe("Escribe un valor entre 20 kg y 400 kg.");
      expect(errorOf("Brazo (cm)")).toBe("Escribe un número con hasta un decimal, como 80,5.");
      expect(save).not.toHaveBeenCalled();
    });

    it("gives the ranges in pounds and inches that are accepted", () => {
      const save = renderSpy("en", "imperial");
      type("Weight (lb)", "44");
      type("Thigh (in)", "3.9");
      click("Save");
      expect(errorOf("Weight (lb)")).toBe("Enter a value from 44.1 lb to 881.8 lb.");
      expect(errorOf("Thigh (in)")).toBe("Enter a value from 4 in to 118.1 in.");
      expect(save).not.toHaveBeenCalled();
    });

    it("refuses a future day", () => {
      const save = renderSpy();
      fireEvent.change(date(), { target: { value: "2026-12-16" } });
      type("Weight (kg)", "80");
      click("Save");
      expect(date()).toHaveAttribute("aria-invalid", "true");
      expect(
        document.getElementById(date().getAttribute("aria-describedby") ?? ""),
      ).toHaveTextContent("Choose today or an earlier date.");
      expect(save).not.toHaveBeenCalled();
    });

    it("refuses a missing day", () => {
      const save = renderSpy("es");
      fireEvent.change(date(), { target: { value: "" } });
      type("Peso (kg)", "80");
      click("Guardar");
      expect(
        document.getElementById(date().getAttribute("aria-describedby") ?? ""),
      ).toHaveTextContent("Elige una fecha válida.");
      expect(save).not.toHaveBeenCalled();
    });

    it("asks for at least one value", () => {
      const save = renderSpy();
      click("Save");
      expect(screen.getByText("Enter at least one value.")).toBeInTheDocument();
      expect(save).not.toHaveBeenCalled();
      type("Weight (kg)", "80");
      click("Save");
      expect(screen.queryByText("Enter at least one value.")).not.toBeInTheDocument();
      expect(save).toHaveBeenCalledTimes(1);
    });

    it("says it in Spanish when nothing was written", () => {
      renderSpy("es");
      click("Guardar");
      expect(screen.getByText("Escribe al menos un valor.")).toBeInTheDocument();
    });
  });

  describe("units (S2, D3)", () => {
    it("switches to lb/in, keeps the choice, and shows and reads values in them", () => {
      seed([{ date: "2026-12-10", weightG: 80_000, waistMm: 850 }]);
      const { unitsStore } = renderIn("en");
      expect(screen.getByRole("button", { name: "kg/cm" })).toHaveAttribute("aria-pressed", "true");
      click("lb/in");
      expect(unitsStore.set).toHaveBeenCalledExactlyOnceWith("imperial");
      expect(screen.getByRole("button", { name: "lb/in" })).toHaveAttribute("aria-pressed", "true");
      expect(entries()).toEqual(["Dec 10, 2026Weight 176.4 lb · Waist 33.5 in"]);
      type("Weight (lb)", "177.4");
      click("Save");
      expect(stored()).toContainEqual({ date: "2026-12-15", weightG: 80_467 });
    });

    it("starts with the kept choice", () => {
      renderIn("es", { units: "imperial" });
      expect(screen.getByRole("button", { name: "lb/in" })).toHaveAttribute("aria-pressed", "true");
      expect(field("Peso (lb)")).toBeInTheDocument();
      expect(field("Cintura (in)")).toBeInTheDocument();
    });

    it("converts what is written when switching, without rounding twice", () => {
      renderIn("en");
      type("Weight (kg)", "80.5");
      click("lb/in");
      expect(field("Weight (lb)")).toHaveValue("177.5");
      click("kg/cm");
      expect(field("Weight (kg)")).toHaveValue("80.5");
      click("Save");
      expect(stored()).toEqual([{ date: "2026-12-15", weightG: 80_500 }]);
    });
  });

  describe("editing (S7, D6)", () => {
    it("loads the day into the form and keeps the stored value of a field left as it was (L4)", () => {
      seed([{ date: "2026-12-10", weightG: 80_000, waistMm: 100 }]);
      renderIn("es", { units: "imperial" });
      click("Editar el registro del 10 dic 2026");
      expect(date()).toHaveValue("2026-12-10");
      expect(field("Cintura (in)")).toHaveValue("3,9");
      expect(field("Peso (lb)")).toHaveValue("176,4");
      expect(screen.getByText("Editando el registro del 10 dic 2026")).toBeInTheDocument();
      type("Peso (lb)", "170");
      click("Guardar");
      // 3,9 in alone would be 99 mm, under the 10 cm minimum: the 100 mm stored stay.
      expect(stored()).toEqual([{ date: "2026-12-10", weightG: 77_111, waistMm: 100 }]);
      expect(screen.getByRole("status")).toHaveTextContent(
        "Se reemplazó el registro del 10 dic 2026.",
      );
      expect(screen.queryByText("Editando el registro del 10 dic 2026")).not.toBeInTheDocument();
    });

    it("reads a field the user changed, even to what it showed before another change", () => {
      seed([{ date: "2026-12-10", waistMm: 100 }]);
      renderIn("en", { units: "imperial" });
      click("Edit the entry for Dec 10, 2026");
      type("Waist (in)", "4");
      click("Save");
      expect(stored()).toEqual([{ date: "2026-12-10", waistMm: 102 }]);
    });

    it("empties a field the user cleared", () => {
      seed([{ date: "2026-12-10", weightG: 80_000, waistMm: 850 }]);
      renderIn("en");
      click("Edit the entry for Dec 10, 2026");
      type("Waist (cm)", "");
      click("Save");
      expect(stored()).toEqual([{ date: "2026-12-10", weightG: 80_000 }]);
    });
  });

  describe("deleting (S7, D6)", () => {
    it("asks first, naming the day, and deletes only when confirmed", () => {
      seed([
        { date: "2026-12-10", weightG: 80_000 },
        { date: "2026-12-12", weightG: 79_000 },
      ]);
      renderIn("en");
      click("Delete the entry for Dec 10, 2026");
      const dialog = screen.getByRole("alertdialog", {
        name: "Delete the entry for Dec 10, 2026?",
      });
      expect(dialog).toHaveTextContent("This cannot be undone.");
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(stored()).toHaveLength(2);
      click("Delete the entry for Dec 10, 2026");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }),
      );
      expect(stored()).toEqual([{ date: "2026-12-12", weightG: 79_000 }]);
      expect(entries()).toEqual(["Dec 12, 2026Weight 79 kg"]);
    });

    it("says it in Spanish", () => {
      seed([{ date: "2026-12-10", weightG: 80_000 }]);
      renderIn("es");
      click("Eliminar el registro del 10 dic 2026");
      expect(
        screen.getByRole("alertdialog", { name: "¿Eliminar el registro del 10 dic 2026?" }),
      ).toHaveTextContent("No se puede deshacer.");
    });
  });

  it("lists entries newest first with only the values they have, in the chosen units (D6)", () => {
    seed([
      { date: "2026-12-10", weightG: 80_000, waistMm: 850 },
      { date: "2026-12-14", chestMm: 1_005, armMm: 350, thighMm: 600, hipsMm: 1_000 },
      { date: "2025-01-02", weightG: 90_250 },
    ]);
    renderIn("es");
    expect(entries()).toEqual([
      "14 dic 2026Pecho 100,5 cm · Cadera 100 cm · Brazo 35 cm · Muslo 60 cm",
      "10 dic 2026Peso 80 kg · Cintura 85 cm",
      "2 ene 2025Peso 90,3 kg",
    ]);
  });

  describe("chart (S6, D5)", () => {
    const chart = () => screen.getByRole("img");

    it("charts the measure chosen among those with data, over the range chosen", () => {
      seed([
        { date: "2026-10-01", weightG: 82_000, waistMm: 860 },
        { date: "2026-12-10", weightG: 80_000 },
        { date: "2026-12-14", weightG: 78_500 },
      ]);
      renderIn("en");
      expect(screen.getByRole("heading", { level: 2, name: "Over time" })).toBeInTheDocument();
      const select = screen.getByRole("combobox", { name: "Measure" });
      expect(
        within(select)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Weight", "Waist"]);
      expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
      expect(chart()).toHaveAccessibleName("Weight: from 82 kg to 78.5 kg in 3 entries");
      expect(within(chart()).getByText("Oct 1")).toBeInTheDocument();
      expect(within(chart()).getByText("Dec 14")).toBeInTheDocument();
      click("30 d");
      expect(screen.getByRole("button", { name: "30 d" })).toHaveAttribute("aria-pressed", "true");
      expect(chart()).toHaveAccessibleName("Weight: from 80 kg to 78.5 kg in 2 entries");
      fireEvent.change(select, { target: { value: "waist" } });
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      expect(screen.getByText("No entries of this measure in this period.")).toBeInTheDocument();
      click("90 d");
      expect(
        screen.getByText("Only one entry: 86 cm on Oct 1. Log another to see how it changes."),
      ).toBeInTheDocument();
    });

    it("says it in Spanish, in the chosen units", () => {
      seed([
        { date: "2026-12-10", weightG: 80_000 },
        { date: "2026-12-14", weightG: 78_500 },
        { date: "2026-12-12", waistMm: 850 },
      ]);
      renderIn("es", { units: "imperial" });
      expect(screen.getByRole("heading", { level: 2, name: "Evolución" })).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Periodo" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Todo" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("combobox", { name: "Medida" })).toHaveValue("weight");
      expect(chart()).toHaveAccessibleName("Peso: de 176,4 lb a 173,1 lb en 2 registros");
      expect(screen.getByText("Último: 173,1 lb")).toBeInTheDocument();
      fireEvent.change(screen.getByRole("combobox", { name: "Medida" }), {
        target: { value: "waist" },
      });
      expect(
        screen.getByText("Un solo registro: 33,5 in el 12 dic. Anota otro para ver su evolución."),
      ).toBeInTheDocument();
    });

    // T4b, R2-lastWeight-reused-for-lengths: the chart's last value has its own message.
    it("says the last value of a length with the body chart's own message", () => {
      seed([
        { date: "2026-12-10", waistMm: 860 },
        { date: "2026-12-14", waistMm: 850 },
      ]);
      renderIn("en");
      expect(MESSAGES.en.bodyChartLast("85 cm")).toBe("Last: 85 cm");
      expect(MESSAGES.es.bodyChartLast("85 cm")).toBe("Último: 85 cm");
      expect(screen.getByText(MESSAGES.en.bodyChartLast("85 cm"))).toBeInTheDocument();
      // History's own message is left as it was.
      expect(MESSAGES.en.lastWeight("65 kg")).toBe("Last: 65 kg");
    });

    it("offers no chart without entries", () => {
      renderIn("en");
      expect(screen.queryByRole("combobox", { name: "Measure" })).not.toBeInTheDocument();
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });
  });

  describe("failures", () => {
    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it("says why a save failed", async () => {
      const log = createFakeBodyLog("test");
      renderIn("en", { log: { ...log, save: () => Promise.reject(refusal("permission-denied")) } });
      type("Weight (kg)", "80");
      click("Save");
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "The server refused the change. Update the app; if it keeps happening, write to us.",
      );
    });

    // T4b, R3-save-status-after-failure.
    it("withdraws the saved status and gives back the typed values when the save fails", async () => {
      const log = createFakeBodyLog("test");
      let refuse: (error: unknown) => void = () => undefined;
      const save = vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            refuse = reject;
          }),
      );
      renderIn("es", { log: { ...log, save } });
      fireEvent.change(date(), { target: { value: "2026-12-01" } });
      type("Peso (kg)", "80,5");
      type("Cintura (cm)", "85");
      click("Guardar");
      expect(save).toHaveBeenCalledExactlyOnceWith({
        date: "2026-12-01",
        weightG: 80_500,
        waistMm: 850,
      });
      // Saved on this device, so it says so while the server has not answered (S8).
      expect(screen.getByRole("status")).toHaveTextContent("Se guardó el registro del 1 dic 2026.");
      expect(field("Peso (kg)")).toHaveValue("");

      await act(async () => {
        refuse(refusal("permission-denied"));
        await Promise.resolve();
      });
      expect(screen.getByRole("alert")).toHaveTextContent(
        "El servidor rechazó el cambio. Actualiza la app; si sigue pasando, escríbenos.",
      );
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.queryByText(/Se guardó/)).not.toBeInTheDocument();
      expect(date()).toHaveValue("2026-12-01");
      expect(field("Peso (kg)")).toHaveValue("80,5");
      expect(field("Cintura (cm)")).toHaveValue("85");
    });

    it("keeps what was typed after the save when an earlier save fails", async () => {
      const log = createFakeBodyLog("test");
      let refuse: (error: unknown) => void = () => undefined;
      const save = vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            refuse = reject;
          }),
      );
      renderIn("en", { log: { ...log, save } });
      type("Weight (kg)", "80");
      click("Save");
      type("Waist (cm)", "90");
      await act(async () => {
        refuse(new Error("boom"));
        await Promise.resolve();
      });
      expect(screen.getByRole("alert")).toHaveTextContent("We couldn't save the entry.");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(field("Weight (kg)")).toHaveValue("");
      expect(field("Waist (cm)")).toHaveValue("90");
    });

    it("keeps the saved status and the reset form once the save succeeds", async () => {
      seed([{ date: "2026-12-15", weightG: 81_000 }]);
      const log = createFakeBodyLog("test");
      const save = vi.spyOn(log, "save");
      renderIn("en", { log });
      type("Weight (kg)", "80");
      click("Save");
      await act(async () => {
        await save.mock.results[0]?.value;
      });
      expect(screen.getByRole("status")).toHaveTextContent("Replaced the entry for Dec 15, 2026.");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(field("Weight (kg)")).toHaveValue("");
      expect(stored()).toEqual([{ date: "2026-12-15", weightG: 80_000 }]);
    });

    it("says a delete failed", async () => {
      seed([{ date: "2026-12-10", weightG: 80_000 }]);
      const log = createFakeBodyLog("test");
      renderIn("es", { log: { ...log, remove: () => Promise.reject(new Error("boom")) } });
      click("Eliminar el registro del 10 dic 2026");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Eliminar" }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "No pudimos eliminar el registro.",
      );
    });

    // T5c (L17, R3-002, R4-earlier-load-refusal-dropped-silently).
    it("names a day held from an earlier visit that the server refused, until dismissed", () => {
      const { log, tell, dismissRefused, listeners } = refusingLog([]);
      renderIn("es", { log });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      act(() => {
        tell(["2026-12-09"]);
      });
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No pudimos guardar el registro del 9 dic 2026; vuelve a cargarlo.",
      );
      click("Cerrar el aviso del 9 dic 2026");
      expect(dismissRefused).toHaveBeenCalledExactlyOnceWith("2026-12-09");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      cleanup();
      expect(listeners.size).toBe(0);
    });

    it("clears the notice of a refused day once that day is saved again, keeping the others", () => {
      const { log, dismissRefused } = refusingLog(["2026-12-10", "2026-12-09"]);
      renderIn("en", { log });
      expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
        expect.stringContaining("We couldn't save the entry for Dec 10, 2026; enter it again."),
        expect.stringContaining("We couldn't save the entry for Dec 9, 2026; enter it again."),
      ]);
      fireEvent.change(date(), { target: { value: "2026-12-09" } });
      type("Weight (kg)", "80");
      click("Save");
      expect(dismissRefused).toHaveBeenCalledExactlyOnceWith("2026-12-09");
      expect(screen.getByRole("alert")).toHaveTextContent(
        "We couldn't save the entry for Dec 10, 2026; enter it again.",
      );
      expect(
        screen.getByRole("button", { name: "Dismiss the notice for Dec 10, 2026" }),
      ).toBeVisible();
      expect(stored()).toEqual([{ date: "2026-12-09", weightG: 80_000 }]);
    });

    // T5d (L19, R3-001): the failed save is told by its own alert; the day's notice, dismissed
    // when it was saved again, does not come back, so the failure is not said twice.
    it("gives back the typed values and date when saving a refused day again fails, without its notice", async () => {
      const { log, dismissRefused } = refusingLog(["2026-12-10", "2026-12-09"]);
      let refuse: (error: unknown) => void = () => undefined;
      const save = vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            refuse = reject;
          }),
      );
      renderIn("es", { log: { ...log, save } });
      fireEvent.change(date(), { target: { value: "2026-12-09" } });
      type("Peso (kg)", "80,5");
      type("Cintura (cm)", "85");
      click("Guardar");
      expect(save).toHaveBeenCalledExactlyOnceWith({
        date: "2026-12-09",
        weightG: 80_500,
        waistMm: 850,
      });
      expect(dismissRefused).toHaveBeenCalledExactlyOnceWith("2026-12-09");

      await act(async () => {
        refuse(new Error("boom"));
        await Promise.resolve();
      });
      expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
        expect.stringContaining(
          "No pudimos guardar el registro del 10 dic 2026; vuelve a cargarlo.",
        ),
        "No pudimos guardar el registro.",
      ]);
      expect(
        screen.queryByText(/registro del 9 dic 2026; vuelve a cargarlo/),
      ).not.toBeInTheDocument();
      expect(dismissRefused).toHaveBeenCalledOnce();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(date()).toHaveValue("2026-12-09");
      expect(field("Peso (kg)")).toHaveValue("80,5");
      expect(field("Cintura (cm)")).toHaveValue("85");
    });

    it("says the entries could not be loaded", () => {
      const log = createFakeBodyLog("test");
      renderIn("en", {
        log: {
          ...log,
          subscribe: (_onData, onError) => {
            onError(refusal("unavailable"));
            return () => undefined;
          },
        },
      });
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Can't reach the server. Try again in a while.",
      );
    });
  });
});
