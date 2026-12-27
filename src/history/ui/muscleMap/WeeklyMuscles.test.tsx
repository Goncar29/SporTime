import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { isolate } from "../../../i18n/messages/isolate";
import { I18nProvider } from "../../../i18n/ui/I18nProvider";
import { defaultConfig } from "../../../workouts/domain/workout";
import type { HistoryLog, MuscleCorrections } from "../../application/ports";
import type { HistoryEntry } from "../../domain/historyEntry";
import type { MuscleCorrection } from "../../domain/muscles/corrections";
import { HistoryScreen } from "../HistoryScreen";
import { useExerciseCorrections } from "./useExerciseCorrections";

/**
 * The muscles worked in a week, first in the Progress view of History (weekly-muscles T1), through
 * the screen, with the one subscription to the corrections the App shares.
 */

/** Thursday 2026-12-10, local time: the week of Monday 7 December. */
const NOW = new Date(2026, 11, 10, 12).getTime();
/** A local time of December 2026 (0 and below: November). */
const at = (day: number, hours = 18, minutes = 0) =>
  new Date(2026, 11, day, hours, minutes).getTime();

let next = 0;
/** A routine session with that many sets of each exercise; "" is one without a name. */
const routine = (finishedAt: number, ...done: [name: string, sets: number][]): HistoryEntry => ({
  id: `r${next++}`,
  routine: "Día A",
  exercises: done.map(([name, sets]) => ({
    ...(name !== "" && { name }),
    sets: Array.from({ length: sets }, () => ({ reps: 8 })),
  })),
  finishedAt,
  activeMs: 1_800_000,
});
const timer = (finishedAt: number): HistoryEntry => ({
  id: `t${next++}`,
  config: defaultConfig("tabata"),
  finishedAt,
  activeMs: 240_000,
  marks: 0,
});

/**
 * Press banca works the chest, and the shoulders and triceps half; Remo the upper back, and the
 * biceps, trapezius and shoulders half; Curl the biceps, and the forearms half; nobody knows
 * Malabares. The week of 30 November has only a timer.
 */
const THIS_WEEK = [
  routine(at(9), ["Press banca", 4], ["Malabares", 2]),
  routine(at(7), ["Remo", 3]),
];
const HISTORY = [...THIS_WEEK, timer(at(3)), routine(at(-4), ["Press banca", 10], ["Curl", 2])];

/** The history as it lives: `push` is a change that arrives while the screen is open. */
function liveLog(initial: HistoryEntry[]) {
  let tell: (list: HistoryEntry[]) => void = () => undefined;
  const log: HistoryLog = {
    subscribe(onData) {
      tell = onData;
      onData(initial);
      return () => undefined;
    },
    add: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    update: () => Promise.resolve(),
    countFinishedBetween: () => new Promise(() => undefined),
    listAll: () => Promise.resolve(initial),
  };
  return {
    log,
    push: (list: HistoryEntry[]) => {
      act(() => {
        tell(list);
      });
    },
  };
}

/** Corrections kept in memory, repainted at once; the test decides how a save ends. */
function memoryCorrections(answer: () => Promise<void> = () => new Promise(() => undefined)) {
  let items: MuscleCorrection[] = [];
  let tell: () => void = () => undefined;
  const change = (changed: MuscleCorrection[]) => {
    items = changed;
    tell();
    return answer();
  };
  return {
    subscribe(onData) {
      tell = () => {
        onData(items, "server");
      };
      tell();
      return () => undefined;
    },
    save: vi.fn((made: MuscleCorrection) => change([...items, made])),
    remove: () => change([]),
    subscribeRefused(onRefused) {
      onRefused([]);
      return () => undefined;
    },
    dismissRefused: () => undefined,
  } satisfies MuscleCorrections;
}

const TEXT = {
  en: { progress: "Progress", region: "Muscles by week", back: "Previous week", on: "Next week" },
  es: {
    progress: "Progreso",
    region: "Músculos por semana",
    back: "Semana anterior",
    on: "Semana siguiente",
  },
};
type Language = keyof typeof TEXT;

interface Shown {
  language?: Language;
  now?: () => number;
  store?: MuscleCorrections;
}

/** Opens History's Progress. */
function show(
  entries: HistoryEntry[] = HISTORY,
  { language = "en", now = () => NOW, store }: Shown = {},
) {
  const { log, push } = liveLog(entries);
  function Screen() {
    const corrections = useExerciseCorrections(store, { shown: true });
    return <HistoryScreen log={log} corrections={corrections} now={now} />;
  }
  render(
    <I18nProvider store={{ get: () => language, set: () => undefined }} browserLanguages={["en"]}>
      <Screen />
    </I18nProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: TEXT[language].progress }));
  return { push };
}

const region = (language: Language = "en") =>
  screen.getByRole("region", { name: TEXT[language].region });
const inWeek = (language: Language = "en") => within(region(language));
const heading = (language: Language = "en") =>
  inWeek(language).getAllByRole("heading", { level: 3 })[0]!;
/** The dates, with plain spaces: which kind goes around the dash depends on the platform. */
const week = (language: Language = "en") => heading(language).textContent.replace(/\s/g, " ");
const back = (language: Language = "en") =>
  inWeek(language).getByRole("button", { name: TEXT[language].back });
const on = (language: Language = "en") =>
  inWeek(language).getByRole("button", { name: TEXT[language].on });
/** Presses a button that has the focus, as a browser gives it to the one clicked. */
const press = (button: HTMLElement) => {
  button.focus();
  fireEvent.click(button);
};
/** The muscles with their sets, as listed now under the body; none when there is no list. */
const listed = (language: Language = "en") =>
  inWeek(language)
    .queryAllByRole("listitem")
    .map((item) => item.textContent)
    .filter((text) => /: \S+ (sets?|series?)/.test(text));
/** The button that shows the muscles after the first ones, or hides them; null for a short list. */
const toggle = (language: Language = "en") =>
  inWeek(language).queryByRole("button", { name: /^(Show (all|fewer)|Ver (los|menos))/ });
/** Every muscle with its sets, asking for the rest where they are not shown. */
const muscles = (language: Language = "en") => {
  const button = toggle(language);
  if (button?.getAttribute("aria-expanded") === "false") fireEvent.click(button);
  return listed(language);
};
const muscle = (name: string) => inWeek().getAllByRole("button", { name })[0]!;
const step = (name: string) => muscle(name).getAttribute("data-intensity");

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the week shown (S2, S4, D1, D6)", () => {
  it("is first in Progress, above the chart, and opens on this week, named by its dates", () => {
    show([
      {
        id: "weighted",
        routine: "Día A",
        exercises: [{ name: "Remo", sets: [{ reps: 8, weight: 50, weightUnit: "kg" }] }],
        finishedAt: at(9),
        activeMs: 1,
      },
    ]);
    const chart = screen.getByRole("region", { name: "Progress" });
    expect(region().compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(week()).toBe("This week · Dec 7 – 13");
  });

  it("goes back week by week to the oldest with loaded sessions, and forward to this one", () => {
    show();
    expect(on()).toBeDisabled();
    expect(back()).toBeEnabled();
    press(back());
    expect(week()).toBe("Nov 30 – Dec 6");
    expect(on()).toBeEnabled();
    press(back());
    expect(week()).toBe("Nov 23 – 29");
    expect(back()).toBeDisabled();
    press(on());
    press(on());
    expect(week()).toBe("This week · Dec 7 – 13");
    expect(on()).toBeDisabled();
    // Opened again, it is on this week.
    press(back());
    fireEvent.click(screen.getByRole("button", { name: "Sessions" }));
    fireEvent.click(screen.getByRole("button", { name: "Progress" }));
    expect(week()).toBe("This week · Dec 7 – 13");
  });

  it("goes nowhere with sessions of this week only", () => {
    show(THIS_WEEK);
    expect(back()).toBeDisabled();
    expect(on()).toBeDisabled();
  });

  it("writes the year of a week of another year, and both of a week in two", () => {
    const now = () => new Date(2027, 0, 6, 12).getTime();
    show([routine(at(30), ["Remo", 1]), routine(at(22), ["Remo", 1])], { now });
    expect(week()).toBe("This week · Jan 4 – 10");
    press(back());
    expect(week()).toBe("Dec 28, 2026 – Jan 3, 2027");
    press(back());
    expect(week()).toBe("Dec 21 – 27, 2026");
  });

  it("keeps the focus on the arrow pressed, and gives it to the other when it can go no further", () => {
    show();
    press(back());
    expect(back()).toHaveFocus();
    press(back());
    expect(back()).toBeDisabled();
    expect(on()).toHaveFocus();
    press(on());
    expect(on()).toHaveFocus();
    press(on());
    expect(on()).toBeDisabled();
    expect(back()).toHaveFocus();
  });

  it("says the week and what it lacks aloud when it changes", () => {
    show();
    const said = heading();
    expect(said).toHaveAttribute("aria-live", "polite");
    // What changes is said by an element that was already there.
    const live = [...region().querySelectorAll('[aria-live="polite"]')];
    press(back());
    expect(heading()).toBe(said);
    const empty = inWeek().getByText("No routine sessions in this week.");
    expect(live).toContain(empty.closest('[aria-live="polite"]'));
  });

  it("without routine sessions says so and keeps the arrows, with nothing else", () => {
    show();
    press(back());
    expect(inWeek().getByText("No routine sessions in this week.")).toBeInTheDocument();
    expect(inWeek().queryByRole("figure")).not.toBeInTheDocument();
    expect(inWeek().queryByRole("listitem")).not.toBeInTheDocument();
    expect(back()).toBeEnabled();
    expect(on()).toBeEnabled();
  });

  it("says when its routine sessions have no named exercise", () => {
    show([routine(at(9), ["", 3])]);
    expect(
      inWeek().getByText("This week's routine sessions have no named exercises."),
    ).toBeInTheDocument();
    expect(inWeek().queryByRole("figure")).not.toBeInTheDocument();
  });

  it("is not there without any routine session: Progress is as before (D8)", () => {
    show([timer(at(9)), timer(at(1))]);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(
      screen.getByText("Log reps or weights in a routine to see your progress here."),
    ).toBeInTheDocument();
  });
});

describe("the sets of each muscle (S1, S3, D2-D4)", () => {
  it("colors the body against the most worked muscle of the week, with the session's legend", () => {
    show();
    // Chest 4, shoulders 3.5, upper back 3, triceps 2, biceps and trapezius 1.5.
    expect(step("Chest")).toBe("4");
    expect(step("Shoulders")).toBe("4");
    expect(step("Upper back")).toBe("3");
    expect(step("Triceps")).toBe("2");
    expect(step("Biceps")).toBe("2");
    expect(step("Calves")).toBe("0");
    expect(inWeek().getByText("Fewer sets")).toBeInTheDocument();
    expect(inWeek().getByText("More sets")).toBeInTheDocument();
    expect(inWeek().getByText("Secondary muscles count half a set.")).toBeInTheDocument();
    press(back());
    press(back());
    // Chest 10, shoulders and triceps 5, biceps 2, forearms 1.
    expect(step("Chest")).toBe("4");
    expect(step("Upper back")).toBe("0");
    expect(step("Biceps")).toBe("1");
  });

  it("lists them most first beside those of the week before, and names the ones without any", () => {
    show([...THIS_WEEK, routine(at(1), ["Press banca", 10], ["Curl", 2])]);
    expect(muscles()).toEqual([
      "Chest: 4 sets week before: 10",
      "Shoulders: 3.5 sets week before: 5",
      "Upper back: 3 sets week before: 0",
      "Triceps: 2 sets week before: 5",
      "Biceps: 1.5 sets week before: 2",
      "Trapezius: 1.5 sets week before: 0",
      "Forearms: 0 sets week before: 1",
    ]);
    expect(
      inWeek().getByText(
        "Not worked in either week: Abs, Obliques, Lower back, Glutes, Quadriceps, Hamstrings, Adductors, Calves, Tibialis.",
      ),
    ).toBeInTheDocument();
  });

  it("says it all in Spanish", () => {
    show([...THIS_WEEK, routine(at(1), ["Press banca", 1]), routine(at(-10), ["Remo", 1])], {
      language: "es",
    });
    expect(week("es")).toBe("Esta semana · 7–13 dic");
    expect(muscles("es")).toEqual([
      "Pecho: 4 series semana anterior: 1",
      "Hombros: 3,5 series semana anterior: 0,5",
      "Espalda alta: 3 series semana anterior: 0",
      "Tríceps: 2 series semana anterior: 0,5",
      "Bíceps: 1,5 series semana anterior: 0",
      "Trapecios: 1,5 series semana anterior: 0",
    ]);
    expect(
      inWeek("es").getByText(
        /^Sin trabajar en ninguna de las dos semanas: Antebrazos, Abdominales, .+, Tibial anterior\.$/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(inWeek("es").getAllByRole("button", { name: "Glúteos" })[0]!);
    expect(
      inWeek("es").getByText("Ningún ejercicio de esta semana lo trabajó."),
    ).toBeInTheDocument();
    press(back("es"));
    expect(week("es")).toBe("30 nov – 6 dic");
    press(back("es"));
    expect(inWeek("es").getByText("Sin sesiones de rutina en esta semana.")).toBeInTheDocument();
    press(on("es"));
    expect(week("es")).toBe("30 nov – 6 dic");
  });
});

describe("a long list of muscles (S6, D10)", () => {
  it("shows the 5 most worked and a button for the rest, which stays open in other weeks", () => {
    show([...THIS_WEEK, routine(at(1), ["Press banca", 10], ["Curl", 2])]);
    const first = [
      "Chest: 4 sets week before: 10",
      "Shoulders: 3.5 sets week before: 5",
      "Upper back: 3 sets week before: 0",
      "Triceps: 2 sets week before: 5",
      "Biceps: 1.5 sets week before: 2",
    ];
    expect(listed()).toEqual(first);
    expect(toggle()).toHaveTextContent(/^Show all 7 muscles$/);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    // What is missing is always said.
    expect(inWeek().getByText(/^Not worked in either week: Abs/)).toBeInTheDocument();
    press(toggle()!);
    expect(listed()).toHaveLength(7);
    expect(listed().slice(0, 5)).toEqual(first);
    expect(toggle()).toHaveTextContent(/^Show fewer$/);
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(toggle()).toHaveFocus();
    press(back());
    press(on());
    expect(listed()).toHaveLength(7);
    press(toggle()!);
    expect(listed()).toEqual(first);
  });

  it("shows 6 as they are, with no button for a single one more", () => {
    show(THIS_WEEK);
    expect(listed()).toHaveLength(6);
    expect(toggle()).toBeNull();
  });

  it("says it in Spanish", () => {
    show([...THIS_WEEK, routine(at(1), ["Curl", 2])], { language: "es" });
    expect(toggle("es")).toHaveTextContent(/^Ver los 7 músculos$/);
    press(toggle("es")!);
    expect(toggle("es")).toHaveTextContent(/^Ver menos$/);
  });
});

describe("a muscle chosen (D5)", () => {
  const panel = (name: string) =>
    within(screen.getByRole("region", { name }))
      .queryAllByRole("listitem")
      .map((item) => item.textContent);

  it("shows its exercises and sets of the whole week, and stays while the week changes", () => {
    show([
      THIS_WEEK[0]!,
      routine(at(8), ["PRESS BANCA", 1]),
      THIS_WEEK[1]!,
      routine(at(-4), ["Curl", 2]),
    ]);
    fireEvent.click(muscle("Shoulders"));
    expect(panel("Shoulders")).toEqual([
      "Press banca — 5 sets · Secondary",
      "Remo — 3 sets · Secondary",
    ]);
    fireEvent.click(muscle("Biceps"));
    expect(panel("Biceps")).toEqual(["Remo — 3 sets · Secondary"]);
    // Through a week without sessions, to one that worked it otherwise.
    press(back());
    expect(screen.queryByRole("region", { name: "Biceps" })).not.toBeInTheDocument();
    press(back());
    expect(panel("Biceps")).toEqual(["Curl — 2 sets · Primary"]);
    expect(muscle("Biceps")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(muscle("Chest"));
    expect(inWeek().getByText("No exercise of this week worked it.")).toBeInTheDocument();
  });

  it("lists the unrecognised exercises with their ✎, and all of them to be reviewed", () => {
    show(HISTORY, { store: memoryCorrections() });
    const unassigned = inWeek().getByRole("list", { name: "No muscles assigned:" });
    expect(unassigned).toHaveTextContent("Malabares");
    expect(
      within(unassigned).getByRole("button", { name: `Edit ${isolate("Malabares")}'s muscles` }),
    ).toBeInTheDocument();
    press(inWeek().getByRole("button", { name: "Review this week's muscles" }));
    const dialog = within(screen.getByRole("dialog", { name: "Review this week's muscles" }));
    expect(dialog.getAllByRole("listitem")).toHaveLength(3);
    press(dialog.getByRole("button", { name: "Close" }));
    expect(inWeek().getByRole("button", { name: "Review this week's muscles" })).toHaveFocus();
  });
});

describe("a correction made here (S3, D2)", () => {
  const correct = () => {
    press(inWeek().getByRole("button", { name: `Edit ${isolate("Malabares")}'s muscles` }));
    const dialog = within(screen.getByRole("dialog"));
    const forearms = within(dialog.getByRole("group", { name: "Forearms" }));
    fireEvent.click(forearms.getByRole("radio", { name: "Primary" }));
    press(dialog.getByRole("button", { name: "Save" }));
  };

  it("changes the body and the list at once, the week before too", () => {
    const store = memoryCorrections();
    show([...THIS_WEEK, routine(at(1), ["malabares", 7])], { store });
    expect(step("Forearms")).toBe("0");
    correct();
    // The server never answers here.
    expect(store.save).toHaveBeenCalledExactlyOnceWith({
      key: "malabares",
      primary: ["forearms"],
      secondary: [],
    });
    expect(step("Forearms")).toBe("2");
    expect(muscles()).toContain("Forearms: 2 sets week before: 7");
    expect(inWeek().queryByText("No muscles assigned:")).not.toBeInTheDocument();
    // Its ✎ went with it: the focus goes to what stays.
    expect(inWeek().getByRole("button", { name: "Review this week's muscles" })).toHaveFocus();
  });

  it("is told here when the server refuses it, also from a week that does not have it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let refuse: (error: Error) => void = () => undefined;
    const store = memoryCorrections(
      () =>
        new Promise((_resolve, reject) => {
          refuse = reject;
        }),
    );
    show(HISTORY, { store });
    correct();
    expect(inWeek().queryByRole("alert")).not.toBeInTheDocument();
    await act(async () => {
      refuse(Object.assign(new Error("no"), { code: "permission-denied" }));
      await Promise.resolve();
    });
    expect(inWeek().getByRole("alert")).toHaveTextContent(
      `The change to ${isolate("Malabares")}'s muscles was not saved. The server refused the change.`,
    );
    // A week without sessions still tells it, and dismissing it there does not lose the focus.
    press(back());
    expect(inWeek().getByRole("alert")).toHaveTextContent(
      "The change to the muscles of an exercise that is not in this week was not saved.",
    );
    press(inWeek().getByRole("button", { name: "Dismiss the notice for other exercises" }));
    expect(inWeek().queryByRole("alert")).not.toBeInTheDocument();
    expect(heading()).toHaveFocus();
  });
});

describe("while the screen is open", () => {
  it("follows the history as it changes, on the week shown while it can be reached", () => {
    const { push } = show();
    push([routine(at(10, 11), ["Press banca", 6]), ...HISTORY]);
    expect(muscles()[0]).toBe("Chest: 10 sets week before: 0");
    press(back());
    press(back());
    push([routine(at(10, 11), ["Remo", 6]), ...HISTORY]);
    expect(week()).toBe("Nov 23 – 29");
    expect(on()).toHaveFocus();
    // The oldest session is deleted, then the timer too.
    push(HISTORY.slice(0, 3));
    expect(week()).toBe("Nov 30 – Dec 6");
    expect(back()).toBeDisabled();
    push(THIS_WEEK);
    expect(week()).toBe("This week · Dec 7 – 13");
    // Neither arrow can take the focus now.
    expect(heading()).toHaveFocus();
  });

  it("gives the focus to the week when what had it goes with the body", () => {
    const { push } = show();
    muscle("Chest").focus();
    push(HISTORY.slice(2));
    expect(inWeek().getByText("No routine sessions in this week.")).toBeInTheDocument();
    expect(heading()).toHaveFocus();
  });

  it("moves on to the new week at midnight on Sunday, and stays on one gone back to", () => {
    vi.useFakeTimers({ now: at(13, 23, 59) });
    show(HISTORY, { now: () => Date.now() });
    act(() => {
      vi.advanceTimersByTime(59_999);
    });
    expect(week()).toBe("This week · Dec 7 – 13");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(week()).toBe("This week · Dec 14 – 20");
    expect(inWeek().getByText("No routine sessions in this week.")).toBeInTheDocument();
    press(back());
    expect(muscles()[0]).toBe("Chest: 4 sets week before: 0");
    act(() => {
      vi.advanceTimersByTime(7 * 86_400_000);
    });
    expect(week()).toBe("Dec 7 – 13");
    press(on());
    press(on());
    expect(week()).toBe("This week · Dec 21 – 27");
  });

  it("moves on at midnight after going back and forward to this week, too", () => {
    vi.useFakeTimers({ now: at(13, 23, 59) });
    show(HISTORY, { now: () => Date.now() });
    press(back());
    press(on());
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(week()).toBe("This week · Dec 14 – 20");
  });

  it("leaves a dialog open at midnight as it was, with the focus in it and its exercises", () => {
    vi.useFakeTimers({ now: at(13, 23, 59) });
    show(HISTORY, { now: () => Date.now(), store: memoryCorrections() });
    press(inWeek().getByRole("button", { name: "Review this week's muscles" }));
    const dialog = screen.getByRole("dialog");
    const exercises = within(dialog).getAllByRole("listitem").length;
    const focused = document.activeElement;
    expect(dialog).toContainElement(focused as HTMLElement);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(week()).toBe("This week · Dec 14 – 20");
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(exercises);
    expect(focused).toHaveFocus();
    // Its button went with the week: the focus goes to the week when it closes.
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(heading()).toHaveFocus();
  });

  it("looks at the time again when the app is shown, as a device asleep fires no timers", () => {
    let time = at(13, 23);
    show(HISTORY, { now: () => time });
    time = at(14, 8);
    fireEvent(document, new Event("visibilitychange"));
    expect(week()).toBe("This week · Dec 14 – 20");
  });
});

describe("with more than 100 sessions (D7)", () => {
  /** Newest first: all this week but one the week before and the oldest, two weeks before. */
  const loaded = (total = 100) => [
    ...Array.from({ length: total - 2 }, (_, index) =>
      routine(at(9) - index * 60_000, ["Press banca", 1]),
    ),
    routine(at(2), ["Remo", 5]),
    routine(at(-4), ["Remo", 2]),
  ];
  const PARTIAL = "This week may be incomplete: only your last 100 sessions are counted.";
  const NOT_COMPARED = "Not compared: the week before may be incomplete.";

  it("compares whole weeks only, and says which one may lack sessions", () => {
    show(loaded());
    expect(muscles()[0]).toBe("Chest: 98 sets week before: 0");
    expect(inWeek().queryByText(PARTIAL)).not.toBeInTheDocument();
    expect(inWeek().queryByText(NOT_COMPARED)).not.toBeInTheDocument();
    press(back());
    expect(muscles()[0]).toBe("Upper back: 5 sets");
    expect(inWeek().getByText(NOT_COMPARED)).toBeInTheDocument();
    expect(inWeek().getByText(/^Not worked: Chest, /)).toBeInTheDocument();
    expect(inWeek().queryByText(PARTIAL)).not.toBeInTheDocument();
    press(back());
    expect(muscles()[0]).toBe("Upper back: 2 sets");
    expect(inWeek().getByText(PARTIAL)).toBeInTheDocument();
    expect(inWeek().queryByText(NOT_COMPARED)).not.toBeInTheDocument();
    expect(back()).toBeDisabled();
  });

  it("says nothing of it when every session is loaded", () => {
    show(loaded(99));
    press(back());
    press(back());
    expect(muscles()[0]).toBe("Upper back: 2 sets week before: 0");
    expect(inWeek().queryByText(PARTIAL)).not.toBeInTheDocument();
  });

  it("says it in Spanish", () => {
    show(loaded(), { language: "es" });
    press(back("es"));
    expect(
      inWeek("es").getByText("Sin comparar: la semana anterior puede estar incompleta."),
    ).toBeInTheDocument();
    expect(inWeek("es").getByText(/^Sin trabajar: Pecho, /)).toBeInTheDocument();
    press(back("es"));
    expect(
      inWeek("es").getByText(
        "Esta semana puede estar incompleta: solo cuentan tus últimas 100 sesiones.",
      ),
    ).toBeInTheDocument();
  });
});
