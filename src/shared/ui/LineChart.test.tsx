import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { HistoryEntry } from "../../history/domain/historyEntry";
import { ProgressChart } from "../../history/ui/ProgressChart";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { LineChart } from "./LineChart";

const routineOn = (day: number, weight: number): HistoryEntry => ({
  id: `r${day}`,
  routine: "Día A",
  exercises: [{ name: "Press banca", sets: [{ reps: 8, weight, weightUnit: "kg" }] }],
  finishedAt: new Date(2026, 10, day, 18).getTime(),
  activeMs: 1000,
});

/** The drawing without its CSS module class names, which depend on the stylesheet's path. */
const drawing = () => screen.getByRole("img").outerHTML.replace(/ class="[^"]*"/g, "");

describe("ProgressChart's drawing (body log T3, D5)", () => {
  afterEach(cleanup);

  it("keeps spacing sessions evenly by order, whatever the days between them", () => {
    render(
      <I18nProvider store={{ get: () => "en", set: () => undefined }} browserLanguages={["en"]}>
        <ProgressChart entries={[routineOn(20, 65), routineOn(3, 55), routineOn(1, 50)]} />
      </I18nProvider>,
    );
    expect(drawing()).toMatchInlineSnapshot(
      `"<svg role="img" aria-label="⁨Press banca⁩: from 50 kg to 65 kg in 3 sessions" viewBox="0 0 320 156"><line x1="56" y1="16" x2="56" y2="126"></line><line x1="56" y1="126" x2="308" y2="126"></line><text x="64" y="148" text-anchor="start">Nov 1</text><text x="308" y="148" text-anchor="end">Nov 20</text><text x="50" y="16" text-anchor="end" dominant-baseline="middle">65 kg</text><text x="50" y="116" text-anchor="end" dominant-baseline="middle">50 kg</text><polyline points="64,116 186,82.66666666666667 308,16"></polyline><circle cx="64" cy="116" r="5"></circle><circle cx="186" cy="82.66666666666667" r="5"></circle><circle cx="308" cy="16" r="5"></circle></svg>"`,
    );
  });
});

describe("LineChart (body log T3, S6, D5)", () => {
  afterEach(cleanup);

  const on = (day: number) => new Date(2026, 11, day).getTime();
  const points = [
    { value: 80, time: on(1) },
    { value: 79, time: on(2) },
    { value: 77.5, time: on(11) },
  ];
  const props = {
    points,
    label: "Weight: from 80 kg to 77.5 kg in 3 entries",
    format: (value: number) => `${value} kg`,
    day: (time: number) => `day ${new Date(time).getDate()}`,
  };
  const dots = () =>
    Array.from(screen.getByRole("img").querySelectorAll("circle")).map((dot) =>
      Number(dot.getAttribute("cx")),
    );

  it("spaces points by their real date when spaced by time", () => {
    render(<LineChart {...props} spacing="time" />);
    // 244 units wide from x 64: day 2 is a tenth of the way from day 1 to day 11.
    expect(dots()).toEqual([64, 88.4, 308]);
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Weight: from 80 kg to 77.5 kg in 3 entries",
    );
    expect(screen.getByText("day 1")).toBeInTheDocument();
    expect(screen.getByText("day 11")).toBeInTheDocument();
    expect(screen.getByText("80 kg")).toBeInTheDocument();
    expect(screen.getByText("77.5 kg")).toBeInTheDocument();
  });

  it("spaces points evenly when spaced by index", () => {
    render(<LineChart {...props} spacing="index" />);
    expect(dots()).toEqual([64, 186, 308]);
  });

  it("labels a flat line once, in the middle", () => {
    render(
      <LineChart
        {...props}
        points={[
          { value: 80, time: on(1) },
          { value: 80, time: on(5) },
        ]}
        spacing="time"
      />,
    );
    expect(screen.getAllByText("80 kg")).toHaveLength(1);
    const heights = Array.from(screen.getByRole("img").querySelectorAll("circle")).map((dot) =>
      dot.getAttribute("cy"),
    );
    expect(heights).toEqual(["66", "66"]);
  });

  it("gives longer values the room they need, and only those (progress-over-time D7)", () => {
    const axis = () => Number(screen.getByRole("img").querySelector("line")!.getAttribute("x1"));
    /** Where the plot starts for a chart from 900 to `top`, written with their unit. */
    const from = (top: number, unit = "kg") => {
      render(
        <LineChart
          {...props}
          points={[
            { value: 900, time: on(1) },
            { value: top, time: on(5) },
          ]}
          format={(value) => `${value} ${unit}`}
          spacing="index"
        />,
      );
      const [first, last] = dots();
      const line = axis();
      cleanup();
      return { first, last, line };
    };
    // The longest weight there was, 1000 kg shown in lb, is drawn exactly as before.
    expect(from(2204.6, "lb")).toEqual({ first: 64, last: 308, line: 56 });
    // A volume of six digits moves the plot to the right, never the last point.
    const wide = from(123456.7);
    expect(wide.first).toBeGreaterThan(64);
    expect(wide.line).toBe(wide.first! - 8);
    expect(wide.last).toBe(308);
    expect(from(12345678.9).first).toBeGreaterThan(wide.first!);
    // The lowest value may be the longer text: "99999.9 kg" is longer than "100000 kg".
    render(
      <LineChart
        {...props}
        points={[
          { value: 99999.9, time: on(1) },
          { value: 100000, time: on(5) },
        ]}
        format={(value) => `${value} kg`}
        spacing="index"
      />,
    );
    expect(dots()[0]).toBe(69);
  });
});
