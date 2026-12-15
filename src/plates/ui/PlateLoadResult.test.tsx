import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { DEFAULT_BAR, STANDARD_PLATES, solvePlates } from "../domain/plates";
import { PlateLoadResult } from "./PlateLoadResult";

function renderIn(language: "en" | "es", ui: ReactNode) {
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      {ui}
    </I18nProvider>,
  );
}

const kg = (target: number, plates: readonly number[] = STANDARD_PLATES.kg) =>
  solvePlates({ target, bar: DEFAULT_BAR.kg, plates });

describe("PlateLoadResult", () => {
  it("lists the plates per side and draws the loaded bar with a text alternative", () => {
    renderIn("es", <PlateLoadResult result={kg(100)} unit="kg" />);
    expect(screen.getByText("Por lado: 25 + 15")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Barra cargada con 100 kg: 25 + 15 por lado" }),
    ).toBeInTheDocument();
  });

  it("groups 3 or more equal plates in the list and the drawing's label, and draws every plate", () => {
    renderIn("es", <PlateLoadResult result={kg(1000)} unit="kg" />);
    expect(screen.getByText("Por lado: 19 × 25 + 15")).toBeInTheDocument();
    const drawing = screen.getByRole("img", {
      name: "Barra cargada con 1000 kg: 19 × 25 + 15 por lado",
    });
    expect(drawing.querySelectorAll('rect[data-plate="25"]')).toHaveLength(2 * 19);
    expect(drawing.querySelectorAll('rect[data-plate="15"]')).toHaveLength(2);
    expect(drawing.querySelectorAll("rect[data-plate]")).toHaveLength(2 * 20);
  });

  it("groups each run of 3 or more on its own in a mixed list, still drawing every plate", () => {
    renderIn("es", <PlateLoadResult result={kg(197.5, [20, 5, 1.25])} unit="kg" />);
    expect(screen.getByText("Por lado: 4 × 20 + 5 + 3 × 1,25")).toBeInTheDocument();
    const drawing = screen.getByRole("img", {
      name: "Barra cargada con 197,5 kg: 4 × 20 + 5 + 3 × 1,25 por lado",
    });
    expect(drawing.querySelectorAll('rect[data-plate="20"]')).toHaveLength(2 * 4);
    expect(drawing.querySelectorAll('rect[data-plate="5"]')).toHaveLength(2);
    expect(drawing.querySelectorAll('rect[data-plate="1.25"]')).toHaveLength(2 * 3);
  });

  it("keeps a run of exactly 2 ungrouped and groups a run of exactly 3", () => {
    renderIn("es", <PlateLoadResult result={kg(150)} unit="kg" />);
    expect(screen.getByText("Por lado: 25 + 25 + 15")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Barra cargada con 150 kg: 25 + 25 + 15 por lado" }),
    ).toBeInTheDocument();
    cleanup();
    renderIn("es", <PlateLoadResult result={kg(27.5, [1.25])} unit="kg" />);
    expect(screen.getByText("Por lado: 3 × 1,25")).toBeInTheDocument();
    const drawing = screen.getByRole("img", {
      name: "Barra cargada con 27,5 kg: 3 × 1,25 por lado",
    });
    expect(drawing.querySelectorAll('rect[data-plate="1.25"]')).toHaveLength(2 * 3);
  });

  it("groups in English with a decimal point", () => {
    renderIn("en", <PlateLoadResult result={kg(190, [20, 5])} unit="kg" />);
    expect(screen.getByText("Per side: 4 × 20 + 5")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Bar loaded to 190 kg: 4 × 20 + 5 per side" }),
    ).toBeInTheDocument();
    cleanup();
    renderIn("en", <PlateLoadResult result={kg(27.5, [1.25])} unit="kg" />);
    expect(screen.getByText("Per side: 3 × 1.25")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Bar loaded to 27.5 kg: 3 × 1.25 per side" }),
    ).toBeInTheDocument();
  });

  it("draws the plates mirrored on both sides, taller for heavier plates", () => {
    renderIn("en", <PlateLoadResult result={kg(100)} unit="kg" />);
    const drawing = screen.getByRole("img", { name: "Bar loaded to 100 kg: 25 + 15 per side" });
    const plates = [...drawing.querySelectorAll("rect[data-plate]")];
    expect(plates.map((plate) => plate.getAttribute("data-plate"))).toEqual([
      "25",
      "15",
      "25",
      "15",
    ]);
    const height = (index: number) => Number(plates[index]?.getAttribute("height"));
    expect(height(0)).toBeGreaterThan(height(1));
    expect(height(0)).toBe(height(2));
    expect(height(1)).toBe(height(3));
  });

  it("keeps hundreds of small plates inside the drawing", () => {
    renderIn("en", <PlateLoadResult result={kg(997.5, [1.25])} unit="kg" />);
    const drawing = screen.getByRole("img", { name: /^Bar loaded to 997.5 kg: / });
    const plates = [...drawing.querySelectorAll("rect[data-plate]")];
    expect(plates).toHaveLength(2 * 391);
    for (const plate of plates) {
      const x = Number(plate.getAttribute("x"));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + Number(plate.getAttribute("width"))).toBeLessThanOrEqual(320);
    }
  });

  it("keeps the tallest plate of each unit inside the drawing's height", () => {
    for (const [unit, total] of [
      ["kg", 70],
      ["lb", 135],
    ] as const) {
      const result = solvePlates({
        target: total,
        bar: DEFAULT_BAR[unit],
        plates: STANDARD_PLATES[unit],
      });
      renderIn("en", <PlateLoadResult result={result} unit={unit} />);
      const drawing = screen.getByRole("img", {
        name: new RegExp(`^Bar loaded to ${total} ${unit}`),
      });
      const viewHeight = Number(drawing.getAttribute("viewBox")?.split(" ")[3]);
      const plates = [...drawing.querySelectorAll("rect[data-plate]")];
      expect(plates.map((plate) => plate.getAttribute("data-plate"))).toEqual(
        Array(2).fill(String(STANDARD_PLATES[unit][0])),
      );
      for (const plate of plates) {
        const y = Number(plate.getAttribute("y"));
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y + Number(plate.getAttribute("height"))).toBeLessThanOrEqual(viewHeight);
      }
      cleanup();
    }
  });

  it("says the bar goes alone when no plate is needed", () => {
    renderIn("es", <PlateLoadResult result={kg(20)} unit="kg" />);
    expect(screen.getByText("Por lado: nada, solo la barra")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Barra sola: 20 kg" })).toBeInTheDocument();
  });

  it("offers Use for every load only when asked, with its total", () => {
    const onUse = vi.fn();
    renderIn("es", <PlateLoadResult result={kg(61)} unit="kg" onUse={onUse} />);
    fireEvent.click(screen.getByRole("button", { name: "Usar 60 kg" }));
    fireEvent.click(screen.getByRole("button", { name: "Usar 62,5 kg" }));
    expect(onUse.mock.calls).toEqual([[60], [62.5]]);
  });

  it("offers Use for an exact load and for the bar alone above a light target", () => {
    const onUse = vi.fn();
    renderIn("en", <PlateLoadResult result={kg(100)} unit="kg" onUse={onUse} />);
    fireEvent.click(screen.getByRole("button", { name: "Use 100 kg" }));
    cleanup();
    renderIn("en", <PlateLoadResult result={kg(15)} unit="kg" onUse={onUse} />);
    fireEvent.click(screen.getByRole("button", { name: "Use 20 kg" }));
    expect(onUse.mock.calls).toEqual([[100], [20]]);
  });

  it("shows no Use button without onUse", () => {
    renderIn("en", <PlateLoadResult result={kg(61)} unit="kg" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows only the nearest load below when nothing fits above the maximum", () => {
    renderIn("en", <PlateLoadResult result={kg(999, [25])} unit="kg" />);
    expect(screen.getByText("Nearest below: 970 kg")).toBeInTheDocument();
    expect(screen.queryByText(/Nearest above/)).toBeNull();
  });
});
