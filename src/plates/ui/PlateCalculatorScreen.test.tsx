import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { PlateSettingsStore } from "../application/ports";
import { DEFAULT_PLATE_SETTINGS, type PlateSettings } from "../domain/plateSettings";
import { PlateCalculatorScreen } from "./PlateCalculatorScreen";

/** Keeps what was saved, like the device would, so a second visit reads it back. */
function memoryStore(initial: PlateSettings | null = null) {
  let saved = initial === null ? null : JSON.stringify(initial);
  const store = {
    get: () => saved,
    set: vi.fn((settings: PlateSettings) => {
      saved = JSON.stringify(settings);
    }),
  } satisfies PlateSettingsStore;
  return store;
}

function renderIn(
  language: "en" | "es",
  store: ReturnType<typeof memoryStore> = memoryStore(),
  onBack = vi.fn(),
) {
  const languageStore = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={languageStore} browserLanguages={[language]}>
      <PlateCalculatorScreen store={store} onBack={onBack} />
    </I18nProvider>,
  );
  return { store, onBack };
}

const typeTarget = (name: string, value: string) => {
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
};
const checkboxNames = () =>
  screen
    .getAllByRole("checkbox")
    .map((box) => box.getAttribute("aria-label") ?? box.closest("label")?.textContent);

describe("PlateCalculatorScreen", () => {
  it("starts in kg with the 20 kg bar and every standard plate marked", () => {
    renderIn("es");
    expect(screen.getByRole("heading", { name: "Calculadora de discos" })).toBeInTheDocument();
    const units = screen.getByRole("group", { name: "Unidad de peso" });
    expect(within(units).getByRole("button", { name: "kg" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(units).getByRole("button", { name: "lb" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const bars = screen.getByRole("group", { name: "Barra" });
    expect(
      within(bars)
        .getAllByRole("radio")
        .map((radio) => radio.closest("label")?.textContent),
    ).toEqual(["20 kg", "15 kg", "10 kg"]);
    expect(within(bars).getByRole("radio", { name: "20 kg" })).toBeChecked();
    const plates = screen.getByRole("group", { name: "Discos que tienes" });
    const boxes = within(plates).getAllByRole("checkbox");
    expect(checkboxNames()).toEqual([
      "25 kg",
      "20 kg",
      "15 kg",
      "10 kg",
      "5 kg",
      "2,5 kg",
      "1,25 kg",
    ]);
    boxes.forEach((box) => {
      expect(box).toBeChecked();
      expect(box).toBeEnabled();
    });
    const target = screen.getByRole("textbox", { name: "Peso total" });
    expect(target).toHaveValue("");
    // An empty field is not an error: no message and not marked invalid before typing.
    expect(screen.queryByText("Escribe un número como 62,5.")).toBeNull();
    expect(target).not.toHaveAttribute("aria-invalid", "true");
    expect(target).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText(/Por lado/)).toBeNull();
  });

  it("loads 100 kg as 25 + 15 per side, with the drawing", () => {
    renderIn("es");
    typeTarget("Peso total", "100");
    expect(screen.getByText("Por lado: 25 + 15")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Barra cargada con 100 kg: 25 + 15 por lado" }),
    ).toBeInTheDocument();
  });

  it("offers the nearest loads below and above 61 kg", () => {
    renderIn("es");
    typeTarget("Peso total", "61");
    expect(
      screen.getByText("Ese peso no se puede cargar exacto con tus discos."),
    ).toBeInTheDocument();
    expect(screen.getByText("Más cerca por debajo: 60 kg")).toBeInTheDocument();
    expect(screen.getByText("Por lado: 20")).toBeInTheDocument();
    expect(screen.getByText("Más cerca por arriba: 62,5 kg")).toBeInTheDocument();
    expect(screen.getByText("Por lado: 20 + 1,25")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Barra cargada con 60 kg: 20 por lado" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Barra cargada con 62,5 kg: 20 + 1,25 por lado" }),
    ).toBeInTheDocument();
  });

  it("says a target lighter than the bar is below it", () => {
    renderIn("es");
    typeTarget("Peso total", "15");
    expect(screen.getByText("Ese peso es menor que la barra sola (20 kg).")).toBeInTheDocument();
  });

  it("accepts a decimal comma and explains a weight it cannot read", () => {
    renderIn("es");
    typeTarget("Peso total", "62,5");
    expect(screen.getByText("Por lado: 20 + 1,25")).toBeInTheDocument();
    typeTarget("Peso total", "abc");
    expect(screen.getByText("Escribe un número como 62,5.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Peso total" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.queryByText(/Por lado/)).toBeNull();
    typeTarget("Peso total", "1000,5");
    expect(screen.getByText("Escribe un número como 62,5.")).toBeInTheDocument();
  });

  it("uses only the marked plates, and keeps the choice on the device", () => {
    const { store } = renderIn("es");
    for (const plate of ["25 kg", "20 kg", "5 kg", "2,5 kg", "1,25 kg"]) {
      fireEvent.click(screen.getByRole("checkbox", { name: plate }));
    }
    typeTarget("Peso total", "60");
    expect(screen.getByText("Por lado: 10 + 10")).toBeInTheDocument();
    expect(store.set).toHaveBeenLastCalledWith({
      ...DEFAULT_PLATE_SETTINGS,
      kg: { bar: 20, plates: [15, 10] },
    });

    cleanup();
    renderIn("es", store);
    expect(screen.getByRole("checkbox", { name: "25 kg" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "15 kg" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "10 kg" })).toBeChecked();
  });

  it("uses the chosen bar, and keeps it on the device", () => {
    const { store } = renderIn("en");
    fireEvent.click(screen.getByRole("radio", { name: "15 kg" }));
    typeTarget("Total weight", "55");
    expect(screen.getByText("Per side: 20")).toBeInTheDocument();
    expect(store.set).toHaveBeenLastCalledWith({
      ...DEFAULT_PLATE_SETTINGS,
      kg: { ...DEFAULT_PLATE_SETTINGS.kg, bar: 15 },
    });
    cleanup();
    renderIn("en", store);
    expect(screen.getByRole("radio", { name: "15 kg" })).toBeChecked();
  });

  it("never lets the last marked plate be unmarked, and says why", () => {
    const store = memoryStore({ ...DEFAULT_PLATE_SETTINGS, kg: { bar: 20, plates: [10] } });
    renderIn("es", store);
    const last = screen.getByRole("checkbox", { name: "10 kg" });
    expect(last).toBeChecked();
    expect(last).toBeDisabled();
    expect(screen.getByText("Deja al menos un disco marcado.")).toBeInTheDocument();
    fireEvent.click(last);
    expect(last).toBeChecked();
    expect(store.set).not.toHaveBeenCalled();
    // Marking another one frees it again.
    fireEvent.click(screen.getByRole("checkbox", { name: "5 kg" }));
    expect(screen.getByRole("checkbox", { name: "10 kg" })).toBeEnabled();
    expect(screen.queryByText("Deja al menos un disco marcado.")).toBeNull();
  });

  it("switches to lb: the 45 lb bar and the lb plates", () => {
    renderIn("en");
    fireEvent.click(screen.getByRole("button", { name: "lb" }));
    expect(screen.getByRole("button", { name: "lb" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("radio", { name: "45 lb" })).toBeChecked();
    expect(
      within(screen.getByRole("group", { name: "Bar" }))
        .getAllByRole("radio")
        .map((radio) => radio.closest("label")?.textContent),
    ).toEqual(["45 lb", "35 lb", "25 lb"]);
    expect(checkboxNames()).toEqual(["45 lb", "35 lb", "25 lb", "10 lb", "5 lb", "2.5 lb"]);
    typeTarget("Total weight", "135");
    expect(screen.getByText("Per side: 45")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Bar loaded to 135 lb: 45 per side" }),
    ).toBeInTheDocument();
  });

  it("speaks English", () => {
    renderIn("en");
    expect(screen.getByRole("heading", { name: "Plate calculator" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Plates you have" })).toBeInTheDocument();
    typeTarget("Total weight", "61");
    expect(
      screen.getByText("That weight can't be loaded exactly with your plates."),
    ).toBeInTheDocument();
    expect(screen.getByText("Nearest below: 60 kg")).toBeInTheDocument();
    expect(screen.getByText("Nearest above: 62.5 kg")).toBeInTheDocument();
    expect(screen.getByText("Per side: 20 + 1.25")).toBeInTheDocument();
    typeTarget("Total weight", "15");
    expect(screen.getByText("That weight is less than the bar alone (20 kg).")).toBeInTheDocument();
    typeTarget("Total weight", "x");
    expect(screen.getByText("Use a number like 62.5.")).toBeInTheDocument();
  });

  it("offers no Use button and goes back", () => {
    const { onBack } = renderIn("en");
    typeTarget("Total weight", "61");
    expect(screen.queryByRole("button", { name: /^Use / })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
