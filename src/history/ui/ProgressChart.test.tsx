import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";
import type { Language } from "../../i18n/domain/language";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { HistoryLog } from "../application/ports";
import type { HistoryEntry } from "../domain/historyEntry";
import type { LoggedSet } from "../domain/routineSession";
import { HistoryScreen } from "./HistoryScreen";

const NOW = new Date(2026, 11, 10, 12).getTime();
/** A local day of December 2026. */
const day = (date: number) => new Date(2026, 11, date, 18).getTime();

const kg = (reps: number | undefined, weight: number): LoggedSet => ({
  ...(reps === undefined ? {} : { reps }),
  weight,
  weightUnit: "kg",
});
const session = (date: number, exercises: Record<string, LoggedSet[]>): HistoryEntry => ({
  id: `r${date}`,
  routine: "Día A",
  exercises: Object.entries(exercises).map(([name, sets]) => ({ name, sets })),
  finishedAt: day(date),
  activeMs: 1_800_000,
});

/** Newest first. Squats have one session, curls no reps, and rows reps in one of two sessions. */
const HISTORY: HistoryEntry[] = [
  session(9, {
    "Press banca": [kg(10, 20), kg(10, 62.5), kg(2, 70)],
    Sentadilla: [kg(5, 100)],
    Remo: [kg(undefined, 50)],
  }),
  session(4, { "Press banca": [kg(10, 60), kg(10, 60)], Curl: [kg(undefined, 12)] }),
  session(1, { "Press banca": [kg(10, 60), kg(10, 60), kg(10, 60)], Remo: [kg(10, 45)] }),
];

/** Opens History's Progress with the given sessions, newest first. */
function openProgress(language: Language, entries: HistoryEntry[] = HISTORY) {
  const log: HistoryLog = {
    subscribe(onData) {
      onData(entries);
      return () => undefined;
    },
    add: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    update: () => Promise.resolve(),
    countFinishedBetween: () => new Promise(() => undefined),
    listAll: () => Promise.resolve(entries),
  };
  render(
    <I18nProvider
      store={{ get: () => language, set: () => undefined }}
      browserLanguages={[language]}
    >
      <HistoryScreen log={log} now={() => NOW} />
    </I18nProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: language === "en" ? "Progress" : "Progreso" }),
  );
}

const control = (name = "Chart view") => screen.getByRole("group", { name });
const show = (view: string, group?: string) =>
  fireEvent.click(within(control(group)).getByRole("button", { name: view }));
const choose = (exercise: string) =>
  fireEvent.change(screen.getByRole("combobox"), { target: { value: exercise } });
/** The views marked as pressed, which is what a screen reader is told is shown. */
const pressed = (group?: string) =>
  within(control(group))
    .getAllByRole("button", { pressed: true })
    .map((button) => button.textContent);
const progress = (name = "Progress") => within(screen.getByRole("region", { name }));
const chart = () => screen.getByRole("img");

describe("the views of the Progress chart (progress-over-time S2, D1, D5-D7)", () => {
  it("opens on the weight, as it always was, with the other two beside it (D1)", () => {
    openProgress("en");
    expect(
      within(control())
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Weight", "Estimated 1RM", "Volume"]);
    expect(pressed()).toEqual(["Weight"]);
    expect(chart()).toHaveAccessibleName(
      "\u2068Press banca\u2069: from 60 kg to 70 kg in 3 sessions",
    );
    expect(screen.getByText("Last: 70 kg")).toBeInTheDocument();
  });

  it("is told apart by name from the control of History's own views (D6)", () => {
    openProgress("en");
    expect(screen.getAllByRole("group").map((group) => group.getAttribute("aria-label"))).toEqual([
      "History view",
      "Chart view",
    ]);
    show("Volume");
    expect(
      within(screen.getByRole("group", { name: "History view" })).getByRole("button", {
        name: "Progress",
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("charts the estimated 1RM, topped by the record shown below it (D2)", () => {
    openProgress("en");
    show("Estimated 1RM");
    expect(pressed()).toEqual(["Estimated 1RM"]);
    // The best set is not the heaviest: 62.5 kg × 10, not 70 kg × 2.
    expect(chart()).toHaveAccessibleName(
      "\u2068Press banca\u2069, estimated 1RM: from 80 kg to 83.3 kg in 3 sessions",
    );
    expect(chart().querySelectorAll("circle")).toHaveLength(3);
    expect(within(chart()).getByText("Dec 1")).toBeInTheDocument();
    expect(within(chart()).getByText("Dec 9")).toBeInTheDocument();
    expect(within(chart()).getByText("83.3 kg")).toBeInTheDocument();
    expect(screen.getByText("Last: 83.3 kg")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Personal records" })).getByText(
        "Heaviest: 70 kg · Estimated 1RM: 83.3 kg",
      ),
    ).toBeInTheDocument();
  });

  it("charts the volume, warm-ups included, without thousands separators (D3, D7)", () => {
    openProgress("en");
    show("Volume");
    expect(pressed()).toEqual(["Volume"]);
    expect(chart()).toHaveAccessibleName(
      "\u2068Press banca\u2069, volume: from 1800 kg to 965 kg in 3 sessions",
    );
    expect(within(chart()).getByText("1800 kg")).toBeInTheDocument();
    expect(within(chart()).getByText("965 kg")).toBeInTheDocument();
    expect(screen.getByText("Last: 965 kg")).toBeInTheDocument();
    show("Weight");
    expect(screen.getByText("Last: 70 kg")).toBeInTheDocument();
  });

  it("keeps the view while the exercise changes, and the exercises while the view does (D5, D6)", () => {
    openProgress("en");
    const options = () => screen.getAllByRole("option").map((option) => option.textContent);
    const listed = options();
    expect(listed).toEqual(["Press banca", "Sentadilla", "Remo", "Curl"]);
    show("Volume");
    choose("Sentadilla");
    expect(pressed()).toEqual(["Volume"]);
    expect(options()).toEqual(listed);
    choose("Press banca");
    expect(pressed()).toEqual(["Volume"]);
    expect(screen.getByText("Last: 965 kg")).toBeInTheDocument();
    show("Estimated 1RM");
    expect(screen.getByRole("combobox")).toHaveValue("Press banca");
    expect(options()).toEqual(listed);
  });

  it("does not store the view: Progress opened again starts on the weight (D6)", () => {
    openProgress("en");
    show("Volume");
    const historyView = within(screen.getByRole("group", { name: "History view" }));
    fireEvent.click(historyView.getByRole("button", { name: "Sessions" }));
    fireEvent.click(historyView.getByRole("button", { name: "Progress" }));
    expect(pressed()).toEqual(["Weight"]);
  });

  it("says a single point instead of charting it, also when the weight has more (D5)", () => {
    openProgress("en");
    choose("Sentadilla");
    show("Estimated 1RM");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      progress().getByText(
        "Estimated 1RM: 116.7 kg on Dec 9. Train it again to see your progress.",
      ),
    ).toBeInTheDocument();
    show("Volume");
    expect(
      progress().getByText("Volume: 500 kg on Dec 9. Train it again to see your progress."),
    ).toBeInTheDocument();
    show("Weight");
    expect(
      progress().getByText("First record: 100 kg on Dec 9. Train it again to see your progress."),
    ).toBeInTheDocument();

    choose("Remo");
    expect(chart()).toHaveAccessibleName("\u2068Remo\u2069: from 45 kg to 50 kg in 2 sessions");
    show("Volume");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      progress().getByText("Volume: 450 kg on Dec 1. Train it again to see your progress."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Last:/)).not.toBeInTheDocument();
  });

  it("says why there is nothing to show, and never a broken chart (D5)", () => {
    openProgress("en");
    choose("Curl");
    show("Estimated 1RM");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      progress().getByText("No estimated 1RM yet: it needs a set with reps and a weight above 0."),
    ).toBeInTheDocument();
    show("Volume");
    expect(
      progress().getByText("No volume yet: it needs a set with both reps and weight."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Last:/)).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it("says it comes from the last 100 sessions in every view, chart or not (D7)", () => {
    const loaded = Array.from({ length: 100 }, (_, index): HistoryEntry => ({
      ...session(9, {
        "Press banca": [kg(10, 60)],
        ...(index === 0 ? { Curl: [kg(undefined, 12)] } : {}),
      }),
      id: `s${index}`,
      finishedAt: day(9) - index * 60_000,
    }));
    openProgress("en", loaded);
    for (const exercise of ["Press banca", "Curl"]) {
      choose(exercise);
      for (const view of ["Weight", "Estimated 1RM", "Volume"]) {
        show(view);
        expect(progress().getByText("From your last 100 sessions")).toBeInTheDocument();
      }
    }
  });

  it("does not say so when every session was loaded", () => {
    openProgress("en");
    for (const view of ["Weight", "Estimated 1RM", "Volume"]) {
      show(view);
      expect(screen.queryByText(/From your last/)).not.toBeInTheDocument();
    }
  });

  it("is used with the keyboard, keeping the focus on the view chosen", async () => {
    const user = userEvent.setup();
    openProgress("en");
    screen.getByRole("combobox").focus();
    await user.tab();
    expect(within(control()).getByRole("button", { name: "Weight" })).toHaveFocus();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(within(control()).getByRole("button", { name: "Estimated 1RM" })).toHaveFocus();
    expect(pressed()).toEqual(["Estimated 1RM"]);
    await user.tab();
    await user.keyboard(" ");
    expect(within(control()).getByRole("button", { name: "Volume" })).toHaveFocus();
    expect(pressed()).toEqual(["Volume"]);
    await user.tab({ shift: true });
    expect(within(control()).getByRole("button", { name: "Estimated 1RM" })).toHaveFocus();
    expect(pressed()).toEqual(["Volume"]);
  });

  it("says it in Spanish", () => {
    const group = "Vista del gráfico";
    openProgress("es");
    expect(
      within(control(group))
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Peso", "1RM estimado", "Volumen"]);
    expect(pressed(group)).toEqual(["Peso"]);
    show("1RM estimado", group);
    expect(chart()).toHaveAccessibleName(
      "\u2068Press banca\u2069, 1RM estimado: de 80 kg a 83,3 kg en 3 sesiones",
    );
    expect(screen.getByText("Último: 83,3 kg")).toBeInTheDocument();
    show("Volumen", group);
    expect(chart()).toHaveAccessibleName(
      "\u2068Press banca\u2069, volumen: de 1800 kg a 965 kg en 3 sesiones",
    );
    expect(screen.getByText("Último: 965 kg")).toBeInTheDocument();

    choose("Sentadilla");
    expect(
      progress("Progreso").getByText(
        "Volumen: 500 kg el 9 dic. Vuelve a entrenarlo para ver tu progreso.",
      ),
    ).toBeInTheDocument();
    show("1RM estimado", group);
    expect(
      progress("Progreso").getByText(
        "1RM estimado: 116,7 kg el 9 dic. Vuelve a entrenarlo para ver tu progreso.",
      ),
    ).toBeInTheDocument();

    choose("Curl");
    expect(
      progress("Progreso").getByText(
        "Todavía no hay 1RM estimado: necesita una serie con repeticiones y un peso mayor que 0.",
      ),
    ).toBeInTheDocument();
    show("Volumen", group);
    expect(
      progress("Progreso").getByText(
        "Todavía no hay volumen: necesita una serie con repeticiones y peso.",
      ),
    ).toBeInTheDocument();
  });
});

describe("the history changes while a view is shown (progress-over-time D5, D6)", () => {
  it("charts the new session, and keeps the view when the exercise shown is gone", () => {
    let tell: (entries: HistoryEntry[]) => void = () => undefined;
    const log: HistoryLog = {
      subscribe(onData) {
        tell = onData;
        onData(HISTORY);
        return () => undefined;
      },
      add: () => Promise.resolve(),
      remove: () => Promise.resolve(),
      update: () => Promise.resolve(),
      countFinishedBetween: () => new Promise(() => undefined),
      listAll: () => Promise.resolve(HISTORY),
    };
    render(
      <I18nProvider store={{ get: () => "en", set: () => undefined }} browserLanguages={["en"]}>
        <HistoryScreen log={log} now={() => NOW} />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Progress" }));
    const exercise = screen.getByLabelText("Exercise");
    const volume = screen.getByRole("button", { name: "Volume" });
    fireEvent.click(volume);
    volume.focus();
    expect(screen.getByRole("img")).toHaveAccessibleName(/from 1800 kg to 965 kg/);

    act(() => {
      tell([session(10, { "Press banca": [kg(5, 80)] }), ...HISTORY]);
    });
    expect(screen.getByRole("img")).toHaveAccessibleName(/from 1800 kg to 400 kg/);
    expect(volume).toHaveFocus();

    fireEvent.change(exercise, { target: { value: "Sentadilla" } });
    act(() => {
      tell(HISTORY.slice(1));
    });
    expect(exercise).toHaveValue("Press banca");
    expect(screen.getByRole("button", { name: "Volume" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("img")).toHaveAccessibleName(/from 1800 kg to 1200 kg/);
  });
});
