import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { HistoryEntry } from "../../history/domain/historyEntry";
import type { LoggedSet } from "../../history/domain/routineSession";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { PlateSettingsStore } from "../../plates/application/ports";
import type { Routine } from "../../routines/domain/routine";
import type { SubscribeToList } from "../../shared/application/liveList";
import {
  createTimerController,
  type TimerController,
} from "../../timer/application/timerController";
import { DEFAULT_SOUND_SETTINGS } from "../../timer/domain/soundSettings";
import { restTimeline, startTraining } from "../domain/training";
import { TrainingScreen } from "./TrainingScreen";

const routine: Routine = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Bench press", repsMin: 8, restSeconds: 30 }] }],
};

interface SetupOptions {
  /** The routine trained; the bench press one by default. */
  trained?: Routine;
  /** The history already kept, newest first. */
  entries?: HistoryEntry[];
  /** The browser's languages; English by default. */
  languages?: string[];
  /** The history never arrives, as while it is still loading. */
  loading?: boolean;
  /** Who the history is read from instead of `entries`, for a test that answers it itself. */
  history?: SubscribeToList<HistoryEntry>;
  /** Where the bar and plates are kept; without it there is no plate calculator. */
  plateStore?: PlateSettingsStore;
}

/** A training whose rests run on a clock the test moves. */
function setup({
  trained = routine,
  entries = [],
  languages = ["en-US"],
  loading = false,
  history = (onData) => {
    if (!loading) onData(entries);
    return () => undefined;
  },
  plateStore,
}: SetupOptions = {}) {
  let now = 0;
  let rest: TimerController | null = null;
  /** The seconds of every rest started, in order. */
  const rests: number[] = [];
  const startRest = (seconds: number) => {
    rests.push(seconds);
    rest = createTimerController({
      timeline: restTimeline(seconds),
      clock: { now: () => now },
      cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
      voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
      sound: DEFAULT_SOUND_SETTINGS,
      screenAwake: { acquire: vi.fn(), release: vi.fn() },
      ending: "restOver",
    });
    rest.start();
    return rest;
  };
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={languages}>
      <TrainingScreen
        training={startTraining(trained, 0)}
        now={() => now}
        history={history}
        startRest={startRest}
        onFinish={vi.fn()}
        onExit={vi.fn()}
        plateStore={plateStore}
      />
    </I18nProvider>,
  );
  return {
    rests,
    /** Runs the clock past the end of the rest. */
    runRestToEnd: () => {
      act(() => {
        now += 31_000;
        rest?.tick();
      });
    },
  };
}

afterEach(cleanup);

it("moves the focus to the exercise when a rest ends by itself and its focus went with it (T9 B4)", () => {
  const { runRestToEnd } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Set done" }));
  const skip = screen.getByRole("button", { name: "Skip rest" });
  skip.focus();

  runRestToEnd();

  expect(screen.queryByRole("button", { name: "Skip rest" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 2, name: "Bench press" })).toHaveFocus();
  expect(document.body).not.toHaveFocus();
});

it("leaves the focus where it is when a rest ends and it is still on something shown", () => {
  const { runRestToEnd } = setup();
  const setDone = screen.getByRole("button", { name: "Set done" });
  setDone.focus();
  fireEvent.click(setDone);

  runRestToEnd();

  expect(screen.queryByRole("button", { name: "Skip rest" })).not.toBeInTheDocument();
  expect(setDone).toHaveFocus();
});

it("does not take the focus later when a rest ended with the focus kept", () => {
  const { runRestToEnd } = setup();
  const setDone = screen.getByRole("button", { name: "Set done" });
  setDone.focus();
  fireEvent.click(setDone);
  runRestToEnd();
  (document.activeElement as HTMLElement).blur();

  fireEvent.change(screen.getByLabelText("Reps"), { target: { value: "9" } });

  expect(screen.getByRole("heading", { level: 2, name: "Bench press" })).not.toHaveFocus();
});

it("moves the focus to the exercise when Skip rest takes itself away", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Set done" }));
  const skip = screen.getByRole("button", { name: "Skip rest" });
  skip.focus();
  fireEvent.click(skip);

  expect(screen.queryByRole("button", { name: "Skip rest" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 2, name: "Bench press" })).toHaveFocus();
});

it("keeps the focus on Set done when a new set starts a new rest during one", () => {
  setup();
  const setDone = screen.getByRole("button", { name: "Set done" });
  setDone.focus();
  fireEvent.click(setDone);
  fireEvent.click(setDone);

  expect(screen.getByRole("button", { name: "Skip rest" })).toBeInTheDocument();
  expect(setDone).toHaveFocus();
});

it("leaves the focus where it is when Skip rest is pressed without having it", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Set done" }));
  const reps = screen.getByLabelText("Reps");
  reps.focus();
  fireEvent.click(screen.getByRole("button", { name: "Skip rest" }));
  expect(reps).toHaveFocus();
});

it("keeps the focus in the finish dialog when a rest ends by itself under it", () => {
  const { runRestToEnd } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Set done" }));
  fireEvent.click(screen.getByRole("button", { name: "Finish" }));
  const cancel = screen.getByRole("button", { name: "Cancel" });
  expect(cancel).toHaveFocus();
  runRestToEnd();
  expect(cancel).toHaveFocus();
  expect(screen.getByRole("heading", { level: 2, name: "Bench press" })).not.toHaveFocus();
});

/** A session kept in the history with the given exercises. */
it("still reads the reps of a set as before: 1 to 999, or empty (history-session-edit T1)", () => {
  setup();
  const reps = screen.getByLabelText("Reps");
  const setDone = () => screen.getByRole("button", { name: "Set done" });
  for (const value of ["0", "1000", "8-10", "1.5"]) {
    fireEvent.change(reps, { target: { value } });
    expect(setDone()).toBeDisabled();
  }
  for (const value of ["1", " 999 ", ""]) {
    fireEvent.change(reps, { target: { value } });
    expect(setDone()).toBeEnabled();
  }
});

function session(exercises: { name?: string; sets: LoggedSet[] }[]): HistoryEntry {
  return { id: "s1", routine: "Push", exercises, finishedAt: 1, activeMs: 60_000 };
}

/** Bench press done before: heaviest 65 kg, best estimated 1RM 76 kg (60 kg × 8). */
const benchHistory = [
  session([
    {
      name: "Bench press",
      sets: [
        { reps: 8, weight: 60, weightUnit: "kg" },
        { reps: 5, weight: 65, weightUnit: "kg" },
      ],
    },
  ]),
];

/** Pull-ups done before, without weight: 15 reps at most. */
const pullUpHistory = [session([{ name: "Pull-ups", sets: [{ reps: 12 }, { reps: 15 }] }])];

const pullUps: Routine = {
  id: "pull",
  name: "Pull",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Pull-ups", restSeconds: 30 }, { name: "Row" }] }],
};

/** Logs a set with the given reps and weight, or no weight when it is left out. */
function doSet(reps: string, weight = "") {
  fireEvent.change(screen.getByLabelText(/^(Reps|Repeticiones)$/), { target: { value: reps } });
  fireEvent.change(screen.getByLabelText(/^(Weight|Peso)$/), { target: { value: weight } });
  fireEvent.click(screen.getByRole("button", { name: /^(Set done|Serie hecha)$/ }));
}

/** The celebration of a new record, if shown. */
function celebration() {
  return screen.queryByText(/^(New record!|¡Récord nuevo!)/);
}

describe("the record to beat (S3)", () => {
  it("shows the heaviest weight and best estimated 1RM from the history", () => {
    setup({ entries: benchHistory });
    expect(screen.getByText("Record: 65 kg · est. 1RM 76 kg")).toBeInTheDocument();
  });

  it("says it in Spanish too", () => {
    setup({ entries: benchHistory, languages: ["es-AR"] });
    expect(screen.getByText("Récord: 65 kg · 1RM est. 76 kg")).toBeInTheDocument();
  });

  it("shows the most reps of an exercise without weight", () => {
    setup({ trained: pullUps, entries: pullUpHistory });
    expect(screen.getByText("Record: 15 reps")).toBeInTheDocument();
  });

  it("shows nothing when the exercise has no records", () => {
    setup();
    expect(screen.queryByText(/^Record:/)).not.toBeInTheDocument();
  });

  it("shows nothing for an unnamed exercise", () => {
    setup({
      trained: { ...routine, stages: [{ exercises: [{ repsMin: 8 }] }] },
      entries: [session([{ sets: [{ reps: 10, weight: 50, weightUnit: "kg" }] }])],
    });
    expect(screen.queryByText(/^Record:/)).not.toBeInTheDocument();
  });

  it("counts the sets already done in this training on the same exercise (D1)", () => {
    setup({
      trained: {
        ...routine,
        stages: [{ exercises: [{ name: "Bench press" }, { name: "  bench   PRESS " }] }],
      },
      entries: benchHistory,
    });
    doSet("3", "70");
    fireEvent.click(screen.getByRole("button", { name: "Next exercise" }));
    expect(screen.getByText("Record: 70 kg · est. 1RM 77 kg")).toBeInTheDocument();
  });
});

describe("celebrating a new record (S4)", () => {
  it("celebrates a set that beats the heaviest weight, as a status beside the rest's", () => {
    setup({ entries: benchHistory });
    doSet("1", "70");
    expect(celebration()).toHaveTextContent("New record! Heaviest: 70 kg");
    expect(celebration()).toHaveAttribute("role", "status");
    expect(celebration()).toBeVisible();
    expect(screen.getByText("Resting")).toHaveAttribute("role", "status");
  });

  it("celebrates a set that beats the best estimated 1RM", () => {
    setup({ entries: benchHistory });
    doSet("10", "60");
    expect(celebration()).toHaveTextContent("New record! Estimated 1RM: 80 kg");
  });

  it("lists every record a set beats", () => {
    setup({ entries: benchHistory });
    doSet("5", "70");
    expect(celebration()).toHaveTextContent("New record! Heaviest: 70 kg · Estimated 1RM: 81.7 kg");
  });

  it("celebrates a set without weight that beats the most reps", () => {
    setup({ trained: pullUps, entries: pullUpHistory });
    doSet("16");
    expect(celebration()).toHaveTextContent("New record! Most reps: 16");
  });

  it("says it in Spanish too", () => {
    setup({ entries: benchHistory, languages: ["es-AR"] });
    doSet("5", "70");
    expect(celebration()).toHaveTextContent(
      "¡Récord nuevo! Mayor peso: 70 kg · 1RM estimado: 81,7 kg",
    );
  });

  it("celebrates nothing on a tie", () => {
    setup({ entries: benchHistory });
    doSet("5", "65");
    expect(celebration()).not.toBeInTheDocument();
  });

  it("neither shows a record nor celebrates while the history is still loading", () => {
    // Without the history, a set could only be compared with this training's own sets.
    setup({ trained: pullUps, entries: pullUpHistory, loading: true });
    doSet("10");
    doSet("11");
    expect(screen.queryByText(/^Record:/)).not.toBeInTheDocument();
    expect(celebration()).not.toBeInTheDocument();
  });

  describe("while the whole history is not known (silent-data-loss T2b)", () => {
    /** A history the test answers or fails, as the outbox tells it. */
    function heldHistory() {
      const [onData, onError] = [vi.fn(), vi.fn()];
      type Told = Parameters<Parameters<SubscribeToList<HistoryEntry>>[0]>;
      return {
        history: ((answer, fail) => {
          onData.mockImplementation(answer);
          onError.mockImplementation(fail);
          return () => undefined;
        }) satisfies SubscribeToList<HistoryEntry>,
        tell: (...told: Told) => {
          act(() => {
            onData(...told);
          });
        },
        fail: () => {
          vi.spyOn(console, "error").mockImplementation(() => undefined);
          act(() => {
            onError(new Error("boom"));
          });
        },
      };
    }
    /** A session held on this device, of less than what the history has. */
    const held = [session([{ name: "Pull-ups", sets: [{ reps: 3 }] }])];

    it("shows no record from what is held here before the first answer, though it suggests it", () => {
      const { history, tell } = heldHistory();
      setup({ trained: pullUps, history });
      tell(held, "beforeAnswer");
      expect(screen.getByText("Last time: 3")).toBeInTheDocument();
      expect(screen.getByLabelText("Reps")).toHaveValue("3");
      expect(screen.queryByText(/^Record:/)).not.toBeInTheDocument();
      tell([...held, ...pullUpHistory]);
      expect(screen.getByText("Record: 15 reps")).toBeInTheDocument();
    });

    it("celebrates none before the first answer, and as usual once the history answers", () => {
      const { history, tell } = heldHistory();
      setup({ trained: pullUps, history });
      tell(held, "beforeAnswer");
      doSet("10");
      expect(celebration()).not.toBeInTheDocument();
      tell([...held, ...pullUpHistory]);
      doSet("14");
      expect(celebration()).not.toBeInTheDocument();
      doSet("16");
      expect(celebration()).toHaveTextContent("New record! Most reps: 16");
    });

    it("neither shows nor celebrates one after a failed read, until a read answers", () => {
      const { history, tell, fail } = heldHistory();
      setup({ trained: pullUps, history });
      tell(held, "beforeAnswer");
      fail();
      doSet("10");
      expect(celebration()).not.toBeInTheDocument();
      expect(screen.queryByText(/^Record:/)).not.toBeInTheDocument();
      // A change made meanwhile is told, and is no answer either.
      tell(held, "unread");
      doSet("11");
      expect(celebration()).not.toBeInTheDocument();
      expect(screen.queryByText(/^Record:/)).not.toBeInTheDocument();
      tell([...held, ...pullUpHistory]);
      expect(screen.getByText("Record: 15 reps")).toBeInTheDocument();
      doSet("16");
      expect(celebration()).toHaveTextContent("New record! Most reps: 16");
    });
  });

  it("celebrates nothing the first time an exercise is done, then counts that set (D4)", () => {
    setup({ trained: pullUps });
    doSet("10");
    expect(celebration()).not.toBeInTheDocument();
    doSet("11");
    expect(celebration()).toHaveTextContent("New record! Most reps: 11");
  });

  it("clears the celebration on the next set done without a record", () => {
    setup({ trained: pullUps, entries: pullUpHistory });
    doSet("16");
    doSet("12");
    expect(celebration()).not.toBeInTheDocument();
  });

  it("clears the celebration when the set that beat the record is undone", () => {
    setup({ trained: pullUps, entries: pullUpHistory });
    doSet("16");
    fireEvent.click(screen.getByRole("button", { name: "Undo last set" }));
    expect(celebration()).not.toBeInTheDocument();
  });

  it("clears the celebration when moving to another exercise", () => {
    setup({ trained: pullUps, entries: pullUpHistory });
    doSet("16");
    fireEvent.click(screen.getByRole("button", { name: "Next exercise" }));
    expect(celebration()).not.toBeInTheDocument();
  });
});

describe("the plates for a set (plate calculator T3, S1, S2, S7, D4)", () => {
  const squat: Routine = {
    id: "legs",
    name: "Legs",
    createdAt: 1,
    stages: [{ exercises: [{ name: "Sentadilla", repsMin: 5 }] }],
  };
  /** A store with nothing saved yet: the default bars and every plate. */
  const emptyStore = (): PlateSettingsStore => ({ get: () => null, set: vi.fn() });
  const weightField = () => screen.getByLabelText(/^(Weight|Peso)$/);
  const unitField = () => screen.getByLabelText(/^(Weight unit|Unidad de peso)$/);
  const typeWeight = (value: string) => {
    fireEvent.change(weightField(), { target: { value } });
  };

  it("offers no plates without a place to keep them", () => {
    setup();
    expect(screen.queryByRole("button", { name: /^Plates/ })).not.toBeInTheDocument();
  });

  it("names the set and exercise it is for, and follows the next set", () => {
    setup({ plateStore: emptyStore() });
    const plates = screen.getByRole("button", { name: "Plates for set 1 of ⁨Bench press⁩" });
    expect(plates).toHaveTextContent("Plates");
    doSet("8", "60");
    expect(screen.getByRole("button", { name: "Plates for set 2 of ⁨Bench press⁩" })).toBe(
      screen.getByRole("button", { name: /^Plates/ }),
    );
  });

  it("names it in Spanish too", () => {
    setup({ trained: squat, plateStore: emptyStore(), languages: ["es-AR"] });
    doSet("5", "60");
    const plates = screen.getByRole("button", { name: "Discos para la serie 2 de ⁨Sentadilla⁩" });
    expect(plates).toHaveTextContent("Discos");
  });

  it("opens with the set's weight in kg and the saved bar, and Use fills the weight", () => {
    const save = vi.fn();
    setup({ plateStore: { get: () => null, set: save } });
    typeWeight("100");
    const plates = screen.getByRole("button", { name: /^Plates for set 1/ });
    plates.focus();
    fireEvent.click(plates);

    const dialog = screen.getByRole("dialog", { name: "Plates for set 1 of ⁨Bench press⁩" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByLabelText("Total weight")).toHaveValue("100");
    expect(dialog).toHaveTextContent("Bar: 20 kg. You can change it and your plates in Profile.");
    expect(dialog).toHaveTextContent("Per side: 25 + 15");
    fireEvent.click(screen.getByRole("button", { name: "Use 100 kg" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(weightField()).toHaveValue("100");
    expect(unitField()).toHaveValue("kg");
    expect(plates).toHaveFocus();
    expect(save).not.toHaveBeenCalled();
  });

  it("opens with the set's weight in lb with the lb bar and plates saved", () => {
    const store: PlateSettingsStore = {
      get: () => JSON.stringify({ lb: { bar: 35, plates: [45, 5] } }),
      set: vi.fn(),
    };
    setup({ plateStore: store });
    fireEvent.change(unitField(), { target: { value: "lb" } });
    typeWeight("135");
    fireEvent.click(screen.getByRole("button", { name: /^Plates for set 1/ }));

    const dialog = screen.getByRole("dialog");
    expect(screen.getByLabelText("Total weight")).toHaveValue("135");
    expect(dialog).toHaveTextContent("Bar: 35 lb.");
    expect(dialog).toHaveTextContent("Per side: 45 + 5");
    fireEvent.click(screen.getByRole("button", { name: "Use 135 lb" }));

    expect(weightField()).toHaveValue("135");
    expect(unitField()).toHaveValue("lb");
  });

  it("fills the nearest load above with a decimal comma in Spanish", () => {
    setup({ trained: squat, plateStore: emptyStore(), languages: ["es-AR"] });
    typeWeight("61");
    fireEvent.click(screen.getByRole("button", { name: /^Discos para la serie 1/ }));

    const dialog = screen.getByRole("dialog", { name: "Discos para la serie 1 de ⁨Sentadilla⁩" });
    expect(screen.getByLabelText("Peso total")).toHaveValue("61");
    expect(dialog).toHaveTextContent("Barra: 20 kg. Puedes cambiarla, y tus discos, en Perfil.");
    expect(dialog).toHaveTextContent("Ese peso no se puede cargar exacto con tus discos.");
    fireEvent.click(screen.getByRole("button", { name: "Usar 62,5 kg" }));

    expect(weightField()).toHaveValue("62,5");
    expect(unitField()).toHaveValue("kg");
  });

  it("fills the heaviest weight, 1000 kg, without digit grouping", () => {
    setup({ plateStore: emptyStore() });
    fireEvent.click(screen.getByRole("button", { name: /^Plates for set 1/ }));
    fireEvent.change(screen.getByLabelText("Total weight"), { target: { value: "1000" } });
    expect(screen.getByRole("dialog")).toHaveTextContent("Per side: 19 × 25 + 15");
    fireEvent.click(screen.getByRole("button", { name: "Use 1000 kg" }));

    expect(weightField()).toHaveValue("1000");
    expect(weightField()).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByRole("button", { name: "Set done" })).toBeEnabled();
  });

  it("lets the target change in the dialog before using it", () => {
    setup({ plateStore: emptyStore() });
    typeWeight("100");
    fireEvent.click(screen.getByRole("button", { name: /^Plates for set 1/ }));
    fireEvent.change(screen.getByLabelText("Total weight"), { target: { value: "82.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Use 82.5 kg" }));
    expect(weightField()).toHaveValue("82.5");
  });

  it("starts empty with no weight typed, and says when the target is not a weight", () => {
    setup({ plateStore: emptyStore() });
    fireEvent.click(screen.getByRole("button", { name: /^Plates for set 1/ }));
    const target = screen.getByLabelText("Total weight");
    expect(target).toHaveValue("");
    expect(screen.queryByRole("button", { name: /^Use / })).not.toBeInTheDocument();
    fireEvent.change(target, { target: { value: "abc" } });
    expect(target).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("dialog")).toHaveTextContent("Use a number like 62.5.");
  });

  it("stays open when a press starts in the field and ends outside, like selecting its text", () => {
    setup({ plateStore: emptyStore() });
    fireEvent.click(screen.getByRole("button", { name: /^Plates for set 1/ }));
    const target = screen.getByLabelText("Total weight");
    fireEvent.change(target, { target: { value: "100" } });
    fireEvent.pointerDown(target);
    fireEvent.click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Total weight")).toHaveValue("100");
  });

  it("leaves the set as it was on Cancel, Escape or a click outside, and gives focus back", () => {
    setup({ plateStore: emptyStore() });
    typeWeight("61");
    const plates = screen.getByRole("button", { name: /^Plates for set 1/ });

    for (const close of [
      () => {
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      },
      () => {
        fireEvent.keyDown(document, { key: "Escape" });
      },
      () => {
        const backdrop = screen.getByRole("dialog").parentElement as HTMLElement;
        fireEvent.pointerDown(backdrop);
        fireEvent.click(backdrop);
      },
    ]) {
      plates.focus();
      fireEvent.click(plates);
      fireEvent.change(screen.getByLabelText("Total weight"), { target: { value: "100" } });
      close();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(weightField()).toHaveValue("61");
      expect(unitField()).toHaveValue("kg");
      expect(plates).toHaveFocus();
    }
  });

  it("keeps Tab inside the dialog", () => {
    setup({ plateStore: emptyStore() });
    typeWeight("100");
    fireEvent.click(screen.getByRole("button", { name: /^Plates for set 1/ }));
    const target = screen.getByLabelText("Total weight");
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(target).toHaveFocus();
    fireEvent.keyDown(target, { key: "Tab", shiftKey: true });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: "Tab" });
    expect(target).toHaveFocus();
  });

  it("keeps the weight entry and its check as before", () => {
    setup({ plateStore: emptyStore() });
    typeWeight("abc");
    expect(weightField()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Use a number like 62.5.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set done" })).toBeDisabled();
    typeWeight("62,5");
    expect(weightField()).toHaveAttribute("aria-invalid", "false");
    expect(screen.queryByText("Use a number like 62.5.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Set done" }));
    expect(screen.getByRole("list", { name: "Sets done" })).toHaveTextContent("8 × 62.5 kg");
  });
});

/** A superset of 2 rounds with a 120 s rest, then an exercise of its own. */
const supersetRoutine: Routine = {
  id: "ss",
  name: "Upper day",
  createdAt: 1,
  stages: [
    {
      exercises: [
        { name: "Press", restSeconds: 90 },
        { name: "Row", restSeconds: 60 },
        { name: "Plank", restSeconds: 30 },
      ],
    },
  ],
  groups: [{ stage: 0, first: 0, last: 1, rounds: 2, restSeconds: 120 }],
};

describe("training a group (routine-groups S4, S5)", () => {
  const heading = () => screen.getByRole("heading", { level: 2 });
  const setDone = () => screen.getByRole("button", { name: /^(Set done|Serie hecha)$/ });

  it("shows the group, its round and the exercise's place in it, with the group's rest", () => {
    setup({ trained: supersetRoutine });
    expect(screen.getByText("Superset A · round 1 of 2")).toBeInTheDocument();
    expect(heading()).toHaveAccessibleName("A1 Press");
    expect(screen.getByText("Rest after each round")).toBeInTheDocument();
    expect(screen.getByText("120''")).toBeInTheDocument();
    // The exercise's own rest is not used inside a group (D2).
    expect(screen.queryByText("90''")).not.toBeInTheDocument();
  });

  it("goes on to the next exercise of the group with no rest, saying so, focus kept", () => {
    const { rests } = setup({ trained: supersetRoutine });
    setDone().focus();
    fireEvent.click(setDone());
    expect(rests).toEqual([]);
    expect(screen.queryByRole("button", { name: "Skip rest" })).not.toBeInTheDocument();
    expect(heading()).toHaveAccessibleName("A2 Row");
    expect(screen.getByText("Next: A2 ⁨Row⁩, round 1 of 2")).toBeInTheDocument();
    expect(setDone()).toHaveFocus();
  });

  it("rests the group's rest when a round closes, then starts the next round at A1", () => {
    const { rests } = setup({ trained: supersetRoutine });
    fireEvent.click(setDone());
    fireEvent.click(setDone());
    expect(rests).toEqual([120]);
    expect(screen.getByRole("button", { name: "Skip rest" })).toBeInTheDocument();
    expect(heading()).toHaveAccessibleName("A1 Press");
    expect(screen.getByText("Superset A · round 2 of 2")).toBeInTheDocument();
    expect(screen.getByText("Next: A1 ⁨Press⁩, round 2 of 2")).toBeInTheDocument();
  });

  it("moves on to the exercise after the group once the last round closes", () => {
    const { rests } = setup({ trained: supersetRoutine });
    for (let index = 0; index < 4; index++) fireEvent.click(setDone());
    expect(rests).toEqual([120, 120]);
    expect(heading()).toHaveAccessibleName("Plank");
    expect(screen.getByText("Next: ⁨Plank⁩")).toBeInTheDocument();
    expect(screen.queryByText(/^Superset/)).not.toBeInTheDocument();
    // Outside the group, as before: its own rest after every set, staying on it.
    fireEvent.click(setDone());
    expect(rests).toEqual([120, 120, 30]);
    expect(heading()).toHaveAccessibleName("Plank");
  });

  it("still moves by hand into and out of the group", () => {
    setup({ trained: supersetRoutine });
    fireEvent.click(screen.getByRole("button", { name: "Next exercise" }));
    fireEvent.click(screen.getByRole("button", { name: "Next exercise" }));
    expect(heading()).toHaveAccessibleName("Plank");
    fireEvent.click(screen.getByRole("button", { name: "Previous exercise" }));
    expect(heading()).toHaveAccessibleName("A2 Row");
  });

  it("says it in Spanish too, a circuit for 3 or more", () => {
    setup({
      trained: {
        ...supersetRoutine,
        groups: [{ stage: 0, first: 0, last: 2, rounds: 3, restSeconds: 60 }],
      },
      languages: ["es-AR"],
    });
    expect(screen.getByText("Circuito A · vuelta 1 de 3")).toBeInTheDocument();
    expect(screen.getByText("Pausa tras cada vuelta")).toBeInTheDocument();
    fireEvent.click(setDone());
    expect(screen.getByText("Siguiente: A2 ⁨Row⁩, vuelta 1 de 3")).toBeInTheDocument();
  });

  it("letters two groups of a stage as the routine shows them, however they are listed (T7)", () => {
    setup({
      trained: {
        ...supersetRoutine,
        stages: [
          {
            exercises: [
              { name: "Press" },
              { name: "Row" },
              { name: "Plank" },
              { name: "Curl" },
              { name: "Dips" },
            ],
          },
        ],
        // Listed out of order: the later group first, a plain exercise between them.
        groups: [
          { stage: 0, first: 3, last: 4, rounds: 2, restSeconds: 60 },
          { stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 90 },
        ],
      },
    });
    expect(heading()).toHaveAccessibleName("A1 Press");
    expect(screen.getByText("Superset A · round 1 of 3")).toBeInTheDocument();
    for (let index = 0; index < 3; index++) {
      fireEvent.click(screen.getByRole("button", { name: "Next exercise" }));
    }
    expect(heading()).toHaveAccessibleName("B1 Curl");
    expect(screen.getByText("Superset B · round 1 of 2")).toBeInTheDocument();
  });

  it("keeps the rest after every set of an exercise outside any group", () => {
    const { rests } = setup();
    fireEvent.click(setDone());
    fireEvent.click(setDone());
    expect(rests).toEqual([30, 30]);
    expect(heading()).toHaveAccessibleName("Bench press");
    expect(screen.queryByText(/^Superset/)).not.toBeInTheDocument();
  });
});
