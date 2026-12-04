import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryLog } from "../application/ports";
import type { HistoryEntry } from "../domain/historyEntry";
import { HistoryScreen } from "./HistoryScreen";

const entries: HistoryEntry[] = [
  {
    id: "r1",
    routine: "Día A",
    exercises: [
      { name: "Press banca", sets: [{ reps: 10, weight: 60, weightUnit: "kg" }, { reps: 8 }] },
      { name: "Remo", sets: [{ reps: 12 }] },
    ],
    finishedAt: Date.UTC(2026, 11, 3, 18),
    activeMs: 1_830_000,
  },
  {
    id: "t1",
    config: defaultConfig("tabata"),
    finishedAt: Date.UTC(2026, 11, 2, 18),
    activeMs: 240_000,
    marks: 0,
  },
];

const logOf = (list: HistoryEntry[]): HistoryLog => ({
  subscribe(onData) {
    onData(list);
    return () => undefined;
  },
  add: () => Promise.resolve(),
  remove: () => Promise.resolve(),
});

/** Thursday 2026-12-10, local time: the week of Monday 7 December. */
const NOW = new Date(2026, 11, 10, 12).getTime();

function renderIn(language: "en" | "es", list: HistoryEntry[] = entries, now = NOW) {
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      <HistoryScreen log={logOf(list)} now={() => now} />
    </I18nProvider>,
  );
}

/** A local day of December 2026 (0 and below fall in November). */
const day = (date: number) => new Date(2026, 11, date, 18).getTime();

const timerOn = (date: number): HistoryEntry => ({
  id: `t${date}`,
  config: defaultConfig("tabata"),
  finishedAt: day(date),
  activeMs: 240_000,
  marks: 0,
});

const routineOn = (
  date: number,
  exercises: { name: string; weights: number[] }[],
): HistoryEntry => ({
  id: `r${date}`,
  routine: "Día A",
  exercises: exercises.map(({ name, weights }) => ({
    name,
    sets: weights.map((weight) => ({ reps: 8, weight, weightUnit: "kg" as const })),
  })),
  finishedAt: day(date),
  activeMs: 1_800_000,
});

/** Newest first, as the history arrives: weeks of 7 Dec, 30 Nov and 23 Nov. */
const trained: HistoryEntry[] = [
  routineOn(9, [
    { name: "Press banca", weights: [60, 65] },
    { name: "Sentadilla", weights: [100] },
  ]),
  routineOn(7, [{ name: "Press banca", weights: [60] }]),
  timerOn(3),
  routineOn(1, [{ name: "Press banca", weights: [55] }]),
  routineOn(-3, [{ name: "Press banca", weights: [50] }]),
];

describe("HistoryScreen", () => {
  it("lists a routine session with its name, time and how many exercises and sets", () => {
    renderIn("en");
    const [routine, timer] = screen.getAllByRole("listitem");
    expect(within(routine!).getByText("Día A")).toBeInTheDocument();
    expect(within(routine!).getByText("30:30")).toBeInTheDocument();
    expect(within(routine!).getByText("2 exercises · 3 sets")).toBeInTheDocument();
    expect(within(timer!).getByText("Tabata")).toBeInTheDocument();
  });

  it("says it in Spanish too, with one of each in the singular", () => {
    entries[0] = { ...entries[0]!, exercises: [{ sets: [{ reps: 5 }] }] } as HistoryEntry;
    renderIn("es");
    expect(screen.getByText("1 ejercicio · 1 serie")).toBeInTheDocument();
  });

  describe("weekly streak (S5, S6)", () => {
    it("counts the weeks in a row with a routine or timer session", () => {
      renderIn("en", trained);
      expect(screen.getByText("3 weeks in a row")).toBeInTheDocument();
    });

    it("says one week in the singular", () => {
      renderIn("en", [timerOn(3)]);
      expect(screen.getByText("1 week in a row")).toBeInTheDocument();
    });

    it("says it in Spanish", () => {
      renderIn("es", trained);
      expect(screen.getByText("3 semanas seguidas")).toBeInTheDocument();
    });

    it("says one week in Spanish in the singular", () => {
      renderIn("es", [timerOn(9)]);
      expect(screen.getByText("1 semana seguida")).toBeInTheDocument();
    });

    it("shows nothing when the streak is broken", () => {
      renderIn("en", [timerOn(3)], new Date(2026, 11, 20, 12).getTime());
      expect(screen.getByText("Tabata")).toBeInTheDocument();
      expect(screen.queryByText(/in a row/)).not.toBeInTheDocument();
    });
  });

  describe("progress (S4, S6)", () => {
    const chart = () => screen.getByRole("img");

    it("charts the heaviest set of each session of the first exercise, oldest first", () => {
      renderIn("en", trained);
      expect(screen.getByRole("heading", { level: 2, name: "Progress" })).toBeInTheDocument();
      const select = screen.getByRole("combobox", { name: "Exercise" });
      expect(
        within(select)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Press banca", "Sentadilla"]);
      expect(select).toHaveValue("Press banca");
      expect(chart()).toHaveAccessibleName(
        "\u2068Press banca\u2069: from 50 kg to 65 kg in 4 sessions",
      );
      expect(chart().querySelectorAll("circle")).toHaveLength(4);
      expect(chart().querySelector("polyline")).not.toBeNull();
      expect(screen.getByText("Last: 65 kg")).toBeInTheDocument();
    });

    it("switches the chart to the chosen exercise, a single session without a line", () => {
      renderIn("en", trained);
      fireEvent.change(screen.getByRole("combobox", { name: "Exercise" }), {
        target: { value: "Sentadilla" },
      });
      expect(chart()).toHaveAccessibleName("\u2068Sentadilla\u2069: 100 kg in 1 session");
      expect(chart().querySelector("polyline")).toBeNull();
      expect(chart().querySelectorAll("circle")).toHaveLength(1);
      expect(screen.getByText("Last: 100 kg")).toBeInTheDocument();
    });

    it("says it in Spanish", () => {
      renderIn("es", trained);
      expect(screen.getByRole("heading", { level: 2, name: "Progreso" })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Ejercicio" })).toHaveValue("Press banca");
      expect(chart()).toHaveAccessibleName(
        "\u2068Press banca\u2069: de 50 kg a 65 kg en 4 sesiones",
      );
      expect(screen.getByText("Último: 65 kg")).toBeInTheDocument();
      fireEvent.change(screen.getByRole("combobox", { name: "Ejercicio" }), {
        target: { value: "Sentadilla" },
      });
      expect(chart()).toHaveAccessibleName("\u2068Sentadilla\u2069: 100 kg en 1 sesión");
    });

    it("has no progress section without exercises done with a weight", () => {
      renderIn("en", [
        timerOn(9),
        {
          id: "r",
          routine: "Día A",
          exercises: [{ name: "Remo", sets: [{ reps: 12 }] }],
          finishedAt: day(8),
          activeMs: 1000,
        },
      ]);
      expect(screen.getByText("1 exercise · 1 set")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Progress" })).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });

    it("charts an exercise whose weight was logged only the second time in a session (JD-A-005)", () => {
      renderIn("en", [
        {
          id: "r",
          routine: "Día A",
          exercises: [
            { name: "Press banca", sets: [{ reps: 15 }] },
            { name: "Press banca", sets: [{ reps: 8, weight: 70, weightUnit: "kg" }] },
          ],
          finishedAt: day(8),
          activeMs: 1000,
        },
      ]);
      expect(chart()).toHaveAccessibleName("\u2068Press banca\u2069: 70 kg in 1 session");
      expect(screen.getByText("Last: 70 kg")).toBeInTheDocument();
      expect(document.body.innerHTML).not.toMatch(/NaN|Infinity/);
    });
  });

  describe("a finished session that could not be saved (T10, JD-A-002)", () => {
    it("says so where the user lands", () => {
      const store = { get: () => "en", set: () => undefined };
      render(
        <I18nProvider store={store} browserLanguages={["en"]}>
          <HistoryScreen log={logOf(entries)} now={() => NOW} saveFailure="unknown" />
        </I18nProvider>,
      );
      expect(screen.getByRole("alert")).toHaveTextContent(
        "We couldn't save your last session to your account.",
      );
    });

    it("shows no alert without a failure", () => {
      renderIn("en");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
