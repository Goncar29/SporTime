import { render, screen, within } from "@testing-library/react";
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

const log: HistoryLog = {
  subscribe(onData) {
    onData(entries);
    return () => undefined;
  },
  add: () => Promise.resolve(),
  remove: () => Promise.resolve(),
};

function renderIn(language: "en" | "es") {
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      <HistoryScreen log={log} />
    </I18nProvider>,
  );
}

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
});
