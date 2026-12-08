import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryLog } from "../application/ports";
import type { HistoryEntry } from "../domain/historyEntry";
import { weekStart } from "../domain/progress";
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

const logOf = (
  list: HistoryEntry[],
  countFinishedBetween: HistoryLog["countFinishedBetween"] = () => Promise.resolve(0),
): HistoryLog => ({
  subscribe(onData) {
    onData(list);
    return () => undefined;
  },
  add: () => Promise.resolve(),
  remove: () => Promise.resolve(),
  countFinishedBetween,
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
    // The sessions are the last list, after the personal records.
    const [routine, timer] = within(screen.getAllByRole("list").at(-1)!).getAllByRole("listitem");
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
      // Its time axis: the first and the last session's day.
      expect(within(chart()).getByText("Nov 27")).toBeInTheDocument();
      expect(within(chart()).getByText("Dec 9")).toBeInTheDocument();
      expect(screen.getByText("Last: 65 kg")).toBeInTheDocument();
    });

    it("says a single session's weight and day instead of charting a lone dot", () => {
      renderIn("en", trained);
      fireEvent.change(screen.getByRole("combobox", { name: "Exercise" }), {
        target: { value: "Sentadilla" },
      });
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      expect(
        screen.getByText("First record: 100 kg on Dec 9. Train it again to see your progress."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/^Last:/)).not.toBeInTheDocument();
    });

    it("says it in Spanish", () => {
      renderIn("es", trained);
      expect(screen.getByRole("heading", { level: 2, name: "Progreso" })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Ejercicio" })).toHaveValue("Press banca");
      expect(chart()).toHaveAccessibleName(
        "\u2068Press banca\u2069: de 50 kg a 65 kg en 4 sesiones",
      );
      expect(within(chart()).getByText("27 nov")).toBeInTheDocument();
      expect(within(chart()).getByText("9 dic")).toBeInTheDocument();
      expect(screen.getByText("Último: 65 kg")).toBeInTheDocument();
      fireEvent.change(screen.getByRole("combobox", { name: "Ejercicio" }), {
        target: { value: "Sentadilla" },
      });
      expect(
        screen.getByText(
          "Primera marca: 100 kg el 9 dic. Vuelve a entrenarlo para ver tu progreso.",
        ),
      ).toBeInTheDocument();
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
      expect(
        screen.getByText("First record: 70 kg on Dec 8. Train it again to see your progress."),
      ).toBeInTheDocument();
      expect(document.body.innerHTML).not.toMatch(/NaN|Infinity/);
    });
  });

  describe("the streak beyond the 100 loaded sessions (T13, S15, JD-A-004/JD-B-002)", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    /** A routine session a week, newest first, from the week of NOW back `weeks` weeks. */
    const weekly = (weeks: number, skip?: number): HistoryEntry[] =>
      Array.from({ length: weeks }, (_, index) => index)
        .filter((index) => index !== skip)
        .map((index) => ({
          id: `w${index}`,
          routine: "Día A",
          exercises: [{ name: "Press banca", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
          finishedAt: weekStart(NOW, -index) + 2 * 86_400_000,
          activeMs: 1_800_000,
        }));

    function renderWith(
      list: HistoryEntry[],
      count: HistoryLog["countFinishedBetween"],
      language: "en" | "es" = "en",
    ) {
      const store = { get: () => language, set: () => undefined };
      render(
        <I18nProvider store={store} browserLanguages={[language]}>
          <HistoryScreen log={logOf(list, count)} now={() => NOW} />
        </I18nProvider>,
      );
    }

    it("counts earlier weeks one by one until one has nothing, showing the loaded streak meanwhile", async () => {
      const count = vi.fn((from: number) => Promise.resolve(from >= weekStart(NOW, -102) ? 2 : 0));
      renderWith(weekly(100), count);
      expect(screen.getByText("100 weeks in a row")).toBeInTheDocument();
      expect(await screen.findByText("103 weeks in a row")).toBeInTheDocument();
      expect(count.mock.calls).toEqual([
        [weekStart(NOW, -100), weekStart(NOW, -99)],
        [weekStart(NOW, -101), weekStart(NOW, -100)],
        [weekStart(NOW, -102), weekStart(NOW, -101)],
        [weekStart(NOW, -103), weekStart(NOW, -102)],
      ]);
    });

    it("says N+ when the count fails or the device is offline, keeping what it had", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const count = vi.fn(() => Promise.reject(new Error("offline")));
      renderWith(weekly(100), count);
      expect(await screen.findByText("100+ weeks in a row")).toBeInTheDocument();
      expect(count).toHaveBeenCalledOnce();
    });

    it("does not ask while offline, where the count could only fail", async () => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      const count = vi.fn(() => Promise.resolve(1));
      renderWith(weekly(100), count);
      expect(await screen.findByText("100+ weeks in a row")).toBeInTheDocument();
      expect(count).not.toHaveBeenCalled();
    });

    it("says it in Spanish, with what was counted before failing", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const count = vi
        .fn<HistoryLog["countFinishedBetween"]>()
        .mockResolvedValueOnce(1)
        .mockRejectedValue(new Error("offline"));
      renderWith(weekly(100), count, "es");
      expect(await screen.findByText("101+ semanas seguidas")).toBeInTheDocument();
    });

    it("stops after five years of weeks, saying N+", async () => {
      const count = vi.fn(() => Promise.resolve(1));
      renderWith(weekly(100), count);
      expect(await screen.findByText("360+ weeks in a row")).toBeInTheDocument();
      expect(count).toHaveBeenCalledTimes(260);
    });

    it("counts nothing when the streak breaks inside the loaded sessions", async () => {
      const count = vi.fn(() => Promise.resolve(1));
      renderWith(weekly(101, 50), count);
      await Promise.resolve();
      expect(screen.getByText("50 weeks in a row")).toBeInTheDocument();
      expect(count).not.toHaveBeenCalled();
    });

    it("counts nothing when every session was loaded", async () => {
      const count = vi.fn(() => Promise.resolve(1));
      renderWith(weekly(99), count);
      await Promise.resolve();
      expect(screen.getByText("99 weeks in a row")).toBeInTheDocument();
      expect(count).not.toHaveBeenCalled();
    });

    it("notes that the progress comes from the last 100 sessions, only when 100 were loaded", () => {
      renderWith(weekly(100), () => new Promise(() => undefined));
      const progress = (name: string) => within(screen.getByRole("region", { name }));
      expect(progress("Progress").getByText("From your last 100 sessions")).toBeInTheDocument();
      cleanup();
      renderWith(weekly(100), () => new Promise(() => undefined), "es");
      expect(progress("Progreso").getByText("De tus últimas 100 sesiones")).toBeInTheDocument();
      cleanup();
      renderWith(weekly(99), () => new Promise(() => undefined));
      expect(screen.getByRole("heading", { name: "Progress" })).toBeInTheDocument();
      expect(screen.queryByText(/last 100 sessions/)).not.toBeInTheDocument();
    });
  });

  describe("personal records (personal records T3, S1, S4, D1-D3)", () => {
    /** Newest first: kg and lb mixed, and an exercise without weight. */
    const withRecords: HistoryEntry[] = [
      {
        id: "p2",
        routine: "Día B",
        exercises: [
          { name: "Dominadas", sets: [{ reps: 12 }, { reps: 15 }] },
          { name: "Press banca", sets: [{ reps: 5, weight: 140, weightUnit: "lb" }] },
        ],
        finishedAt: day(9),
        activeMs: 1_800_000,
      },
      {
        id: "p1",
        routine: "Día A",
        exercises: [
          { name: "press  BANCA", sets: [{ reps: 10, weight: 62.5, weightUnit: "kg" }] },
          { sets: [{ reps: 20 }] },
        ],
        finishedAt: day(8),
        activeMs: 1_800_000,
      },
    ];

    const records = (name: string) => screen.getByRole("region", { name });
    const rows = (name: string) =>
      within(within(records(name)).getByRole("list"))
        .getAllByRole("listitem")
        .map((item) => item.textContent);

    it("lists each exercise's records, newest first, in the unit of the set that holds each", () => {
      renderIn("en", withRecords);
      expect(
        screen.getByRole("heading", { level: 2, name: "Personal records" }),
      ).toBeInTheDocument();
      expect(rows("Personal records")).toEqual([
        "DominadasMost reps: 15",
        "Press bancaHeaviest: 140 lb · Estimated 1RM: 83.3 kg",
      ]);
      // The names are isolated, as user text.
      expect(within(records("Personal records")).getByText("Press banca").tagName).toBe("BDI");
      expect(within(records("Personal records")).getByText("Dominadas").tagName).toBe("BDI");
      expect(within(records("Personal records")).queryByText(/last 100/)).not.toBeInTheDocument();
    });

    it("says it in Spanish", () => {
      renderIn("es", withRecords);
      expect(
        screen.getByRole("heading", { level: 2, name: "Récords personales" }),
      ).toBeInTheDocument();
      expect(rows("Récords personales")).toEqual([
        "DominadasMás repeticiones: 15",
        "Press bancaMayor peso: 140 lb · 1RM estimado: 83,3 kg",
      ]);
    });

    it("has no records section without records", () => {
      renderIn("en", [
        timerOn(9),
        {
          id: "r",
          routine: "Día A",
          exercises: [{ sets: [{ reps: 12 }] }, { name: "Remo", sets: [{}] }],
          finishedAt: day(8),
          activeMs: 1000,
        },
      ]);
      expect(screen.getByText("2 exercises · 2 sets")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Personal records" })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Personal records" })).not.toBeInTheDocument();
    });

    it("notes the records come from the last 100 sessions, only when 100 were loaded (S1)", () => {
      const weeklyBench = (weeks: number): HistoryEntry[] =>
        Array.from({ length: weeks }, (_, index) => ({
          id: `w${index}`,
          routine: "Día A",
          exercises: [{ name: "Press banca", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
          finishedAt: weekStart(NOW, -index) + 2 * 86_400_000,
          activeMs: 1_800_000,
        }));
      const never = () => new Promise<number>(() => undefined);
      const show = (list: HistoryEntry[], language: "en" | "es") => {
        const store = { get: () => language, set: () => undefined };
        render(
          <I18nProvider store={store} browserLanguages={[language]}>
            <HistoryScreen log={logOf(list, never)} now={() => NOW} />
          </I18nProvider>,
        );
      };
      show(weeklyBench(100), "en");
      expect(
        within(records("Personal records")).getByText("From your last 100 sessions"),
      ).toBeInTheDocument();
      cleanup();
      show(weeklyBench(100), "es");
      expect(
        within(records("Récords personales")).getByText("De tus últimas 100 sesiones"),
      ).toBeInTheDocument();
      cleanup();
      show(weeklyBench(99), "en");
      expect(rows("Personal records")).toEqual([
        "Press bancaHeaviest: 60 kg · Estimated 1RM: 76 kg",
      ]);
      expect(within(records("Personal records")).queryByText(/last 100/)).not.toBeInTheDocument();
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
