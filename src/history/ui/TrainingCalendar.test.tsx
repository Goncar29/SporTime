import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { defaultConfig } from "../../workouts/domain/workout";
import type { HistoryEntry } from "../domain/historyEntry";
import { TrainingCalendar } from "./TrainingCalendar";

/** Thursday 2026-12-10, local time. */
const NOW = new Date(2026, 11, 10, 12).getTime();

/** A local time of `day` in `month` (0: January) of 2026. */
const at = (month: number, day: number, hour = 18) => new Date(2026, month, day, hour).getTime();

let next = 0;
const routine = (finishedAt: number): HistoryEntry => ({
  id: `r${next++}`,
  routine: "Día A",
  exercises: [{ name: "Press banca", sets: [{ reps: 8 }] }],
  finishedAt,
  activeMs: 1_800_000,
});
const timer = (finishedAt: number, mode: "tabata" | "emom" = "tabata"): HistoryEntry => ({
  id: `t${next++}`,
  config: defaultConfig(mode),
  finishedAt,
  activeMs: 240_000,
  marks: 0,
});

/** Newest first: a routine on 9 Dec; two of each on 7 Dec; a timer on 3 Dec; one of each on 1 Dec; a routine on 20 Nov. */
const sessions: HistoryEntry[] = [
  routine(at(11, 9)),
  routine(at(11, 7, 20)),
  timer(at(11, 7, 19), "emom"),
  routine(at(11, 7, 9)),
  timer(at(11, 7, 8)),
  timer(at(11, 3)),
  timer(at(11, 1, 23)),
  routine(at(11, 1, 0)),
  routine(at(10, 20)),
];

function renderIn(
  language: "en" | "es",
  {
    entries = sessions,
    now = NOW,
    since = null,
    onSelectDay,
  }: {
    entries?: HistoryEntry[];
    now?: number;
    since?: number | null;
    onSelectDay?: (day: string) => void;
  } = {},
) {
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      <TrainingCalendar entries={entries} now={now} since={since} onSelectDay={onSelectDay} />
    </I18nProvider>,
  );
}

const calendar = (name = "Calendar") => within(screen.getByRole("region", { name }));
const month = () => calendar().getByRole("heading", { level: 2 });
const marks = (button: HTMLElement) =>
  [...button.querySelectorAll("[data-mark]")].map((mark) => mark.getAttribute("data-mark"));

describe("TrainingCalendar (calendar T2, S1, S2, D1-D3, D5)", () => {
  it("opens on the month of now, named in each language", () => {
    renderIn("en");
    expect(month()).toHaveTextContent("December 2026");
    expect(calendar().getByRole("table")).toBeInTheDocument();
  });

  it("names the month in Spanish", () => {
    renderIn("es");
    expect(
      calendar("Calendario").getByRole("heading", { level: 2, name: "diciembre de 2026" }),
    ).toBeInTheDocument();
  });

  it("starts the weeks on Monday (D1)", () => {
    renderIn("en");
    expect(
      calendar()
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["M", "T", "W", "T", "F", "S", "S"]);
    // December 2026 starts on a Tuesday: one blank before day 1.
    const firstWeek = calendar().getAllByRole("row")[1]!;
    expect(
      within(firstWeek)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["", "1", "2", "3", "4", "5", "6"]);
  });

  it("starts the weeks on Monday in Spanish too", () => {
    renderIn("es");
    expect(
      calendar("Calendario")
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["L", "M", "X", "J", "V", "S", "D"]);
  });

  it("makes each trained day a button that says how many routines and timers (S2, D3)", () => {
    renderIn("en");
    const buttons = calendar()
      .getAllByRole("button")
      .filter((button) => !/month/.test(button.getAttribute("aria-label") ?? ""));
    expect(
      buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual([
      "December 1: 1 routine, 1 timer",
      "December 3: 1 timer",
      "December 7: 2 routines, 2 timers",
      "December 9: 1 routine",
    ]);
    for (const name of [
      "December 1: 1 routine, 1 timer",
      "December 3: 1 timer",
      "December 7: 2 routines, 2 timers",
      "December 9: 1 routine",
    ]) {
      expect(calendar().getByRole("button", { name })).toBeInTheDocument();
    }
    // Days without sessions are only text.
    expect(calendar().queryByRole("button", { name: /^December 2:/ })).not.toBeInTheDocument();
    expect(calendar().getByText("2").closest("button")).toBeNull();
  });

  it("says the trained days in Spanish", () => {
    renderIn("es");
    const days = calendar("Calendario");
    expect(days.getByRole("button", { name: "1 de diciembre: 1 rutina, 1 timer" })).toBeVisible();
    expect(days.getByRole("button", { name: "3 de diciembre: 1 timer" })).toBeVisible();
    expect(days.getByRole("button", { name: "7 de diciembre: 2 rutinas, 2 timers" })).toBeVisible();
    expect(days.getByRole("button", { name: "9 de diciembre: 1 rutina" })).toBeVisible();
  });

  it("marks routines and timers apart, both on a day with both (S2)", () => {
    renderIn("en");
    expect(marks(calendar().getByRole("button", { name: /^December 9:/ }))).toEqual(["routine"]);
    expect(marks(calendar().getByRole("button", { name: /^December 3:/ }))).toEqual(["timer"]);
    expect(marks(calendar().getByRole("button", { name: /^December 1:/ }))).toEqual([
      "routine",
      "timer",
    ]);
    expect(marks(calendar().getByRole("button", { name: /^December 7:/ }))).toEqual([
      "routine",
      "timer",
    ]);
    // The marks are drawn only: the button's name says it (not color alone).
    for (const mark of screen.getByRole("region").querySelectorAll("[data-mark]")) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("marks today, trained or not (D3)", () => {
    renderIn("en");
    const today = screen.getByRole("region").querySelectorAll('[aria-current="date"]');
    expect(today).toHaveLength(1);
    expect(today[0]).toHaveTextContent(/^10$/);
    expect(today[0]!.closest("button")).toBeNull();
  });

  it("marks today when it is a trained day", () => {
    renderIn("en", { now: at(11, 9, 21) });
    expect(calendar().getByRole("button", { name: "December 9: 1 routine" })).toHaveAttribute(
      "aria-current",
      "date",
    );
  });

  it("moves back a month and forward again, never past the current one (D2)", () => {
    renderIn("en");
    const previous = calendar().getByRole("button", { name: "Previous month" });
    const following = calendar().getByRole("button", { name: "Next month" });
    expect(following).toBeDisabled();
    fireEvent.click(previous);
    expect(month()).toHaveTextContent("November 2026");
    expect(calendar().getByRole("button", { name: "November 20: 1 routine" })).toBeVisible();
    expect(calendar().queryByRole("button", { name: /^December/ })).not.toBeInTheDocument();
    // Today is not in November.
    expect(screen.getByRole("region").querySelector('[aria-current="date"]')).toBeNull();
    expect(following).toBeEnabled();
    fireEvent.click(following);
    expect(month()).toHaveTextContent("December 2026");
    expect(following).toBeDisabled();
  });

  it("goes back from January to December of the year before", () => {
    renderIn("en", { now: new Date(2027, 0, 15, 12).getTime() });
    expect(month()).toHaveTextContent("January 2027");
    fireEvent.click(calendar().getByRole("button", { name: "Previous month" }));
    expect(month()).toHaveTextContent("December 2026");
  });

  it("names the month buttons in Spanish", () => {
    renderIn("es");
    expect(calendar("Calendario").getByRole("button", { name: "Mes anterior" })).toBeEnabled();
    expect(calendar("Calendario").getByRole("button", { name: "Mes siguiente" })).toBeDisabled();
  });

  it("notes the last 100 sessions only on a month that reaches before them (D5)", () => {
    renderIn("en", { since: at(11, 3, 0) });
    expect(calendar().getByText("From your last 100 sessions")).toBeInTheDocument();
  });

  it("has no note on a month after the oldest loaded day (D5)", () => {
    renderIn("en", { since: at(10, 20, 0) });
    expect(screen.queryByText(/last 100 sessions/)).not.toBeInTheDocument();
    fireEvent.click(calendar().getByRole("button", { name: "Previous month" }));
    expect(calendar().getByText("From your last 100 sessions")).toBeInTheDocument();
  });

  it("notes the month whose 1st is the oldest loaded day, which may be cut (R3-001)", () => {
    renderIn("en", { since: at(11, 1, 0) });
    expect(calendar().getByText("From your last 100 sessions")).toBeInTheDocument();
  });

  it("has no note when every session was loaded", () => {
    renderIn("en");
    fireEvent.click(calendar().getByRole("button", { name: "Previous month" }));
    expect(screen.queryByText(/last 100 sessions/)).not.toBeInTheDocument();
  });

  it("says the note in Spanish", () => {
    renderIn("es", { since: at(11, 3, 0) });
    expect(calendar("Calendario").getByText("De tus últimas 100 sesiones")).toBeInTheDocument();
  });

  it("tells which day was chosen, for its sessions (seam for T3)", () => {
    const onSelectDay = vi.fn();
    renderIn("en", { onSelectDay });
    fireEvent.click(calendar().getByRole("button", { name: /^December 7:/ }));
    expect(onSelectDay).toHaveBeenCalledWith("2026-12-07");
  });
});

describe("TrainingCalendar: the chosen day's sessions (calendar T3, S3)", () => {
  const time = (language: string, when: number) =>
    new Intl.DateTimeFormat(language, { timeStyle: "short" }).format(when);
  const day = (name: RegExp | string) => calendar().getByRole("button", { name });
  const dayList = (name: string) => screen.queryByRole("region", { name });
  const rows = (name: string) => within(dayList(name)!).getAllByRole("listitem");

  it("lists the day's sessions under the calendar, newest first, with name or mode, time and duration", () => {
    renderIn("en");
    expect(dayList("Sessions on December 7")).not.toBeInTheDocument();
    fireEvent.click(day(/^December 7:/));
    expect(day(/^December 7:/)).toHaveAttribute("aria-pressed", "true");
    expect(day(/^December 9:/)).toHaveAttribute("aria-pressed", "false");
    const items = rows("Sessions on December 7");
    expect(items).toHaveLength(4);
    const expected = [
      ["Día A", 20, "30:00"],
      ["EMOM", 19, "04:00"],
      ["Día A", 9, "30:00"],
      ["Tabata", 8, "04:00"],
    ] as const;
    expected.forEach(([name, hour, duration], index) => {
      const item = within(items[index]!);
      expect(item.getByText(name)).toBeInTheDocument();
      expect(item.getByText(time("en", at(11, 7, hour)))).toBeInTheDocument();
      expect(item.getByText(duration)).toBeInTheDocument();
    });
    // The routine's name is the user's text, isolated.
    expect(within(items[0]!).getByText("Día A").tagName).toBe("BDI");
    expect(within(items[0]!).getByText("1 exercise · 1 set")).toBeInTheDocument();
    // Listed only, not deleted from here: the calendar has no delete buttons.
    expect(
      within(dayList("Sessions on December 7")!).queryByRole("button"),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete session/ })).not.toBeInTheDocument();
  });

  it("deselects the day on a second tap and moves to another day on its tap", () => {
    renderIn("en");
    fireEvent.click(day(/^December 7:/));
    fireEvent.click(day(/^December 7:/));
    expect(day(/^December 7:/)).toHaveAttribute("aria-pressed", "false");
    expect(dayList("Sessions on December 7")).not.toBeInTheDocument();
    fireEvent.click(day(/^December 7:/));
    fireEvent.click(day(/^December 3:/));
    expect(day(/^December 7:/)).toHaveAttribute("aria-pressed", "false");
    expect(day(/^December 3:/)).toHaveAttribute("aria-pressed", "true");
    expect(dayList("Sessions on December 7")).not.toBeInTheDocument();
    expect(rows("Sessions on December 3")).toHaveLength(1);
    expect(within(rows("Sessions on December 3")[0]!).getByText("Tabata")).toBeInTheDocument();
  });

  it("clears the chosen day when the month changes", () => {
    renderIn("en");
    fireEvent.click(day(/^December 7:/));
    fireEvent.click(calendar().getByRole("button", { name: "Previous month" }));
    expect(dayList("Sessions on December 7")).not.toBeInTheDocument();
    expect(day("November 20: 1 routine")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(calendar().getByRole("button", { name: "Next month" }));
    expect(day(/^December 7:/)).toHaveAttribute("aria-pressed", "false");
    expect(dayList("Sessions on December 7")).not.toBeInTheDocument();
  });

  it("says it in Spanish", () => {
    renderIn("es");
    fireEvent.click(
      calendar("Calendario").getByRole("button", { name: "1 de diciembre: 1 rutina, 1 timer" }),
    );
    const items = rows("Sesiones del 1 de diciembre");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText("Tabata")).toBeInTheDocument();
    expect(within(items[0]!).getByText(time("es", at(11, 1, 23)))).toBeInTheDocument();
    expect(within(items[1]!).getByText("Día A")).toBeInTheDocument();
    expect(within(items[1]!).getByText(time("es", at(11, 1, 0)))).toBeInTheDocument();
    expect(within(items[1]!).getByText("1 ejercicio · 1 serie")).toBeInTheDocument();
  });
});
