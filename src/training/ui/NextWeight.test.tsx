import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { HistoryEntry } from "../../history/domain/historyEntry";
import type { LoggedSet } from "../../history/domain/routineSession";
import type { WeightStep } from "../../history/domain/weightStep";
import type { SettingsState } from "../../history/ui/useExerciseSettings";
import type { ExerciseWeightSteps } from "../../history/ui/useWeightSteps";
import { isolate } from "../../i18n/messages/isolate";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { PlateSettingsStore } from "../../plates/application/ports";
import type { Exercise, Routine } from "../../routines/domain/routine";
import type { SubscribeToList } from "../../shared/application/liveList";
import { createTimerController } from "../../timer/application/timerController";
import { DEFAULT_SOUND_SETTINGS } from "../../timer/domain/soundSettings";
import { restTimeline, startTraining, type Training } from "../domain/training";
import { TrainingScreen } from "./TrainingScreen";

/** The next weight suggested while training (next-weight S1-S4, S6, D1-D6, D8). */

const BENCH: Exercise = { name: "Bench press", repsMin: 8, repsMax: 10, restSeconds: 30 };
const ROW: Exercise = { name: "Row", repsMin: 12 };

const routineOf = (...exercises: Exercise[]): Routine => ({
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises }],
});

const kg = (weight: number, reps: number): LoggedSet => ({ reps, weight, weightUnit: "kg" });
const session = (...exercises: { name: string; sets: LoggedSet[] }[]): HistoryEntry => ({
  id: "s1",
  routine: "Push",
  exercises,
  finishedAt: 1,
  activeMs: 60_000,
});
/** The steps as the App gives them, with nothing set and nothing refused. */
const STEPS: ExerciseWeightSteps = {
  list: [],
  state: "confirmed",
  blocked: false,
  retry: vi.fn(),
  unsaved: [],
  dismiss: vi.fn(),
  save: vi.fn(),
  restoreDefault: vi.fn(),
};
/** The top of 8 - 10 reached in every set, after a warm-up and before a lighter last set. */
const REACHED = [
  session(
    { name: "Bench press", sets: [kg(40, 12), kg(60, 10), kg(60, 10), kg(50, 9)] },
    { name: "Row", sets: [{ reps: 12, weight: 100, weightUnit: "lb" }] },
  ),
];

interface SetupOptions {
  trained?: Routine;
  entries?: HistoryEntry[];
  history?: SubscribeToList<HistoryEntry>;
  steps?: Partial<ExerciseWeightSteps> | null;
  languages?: string[];
  plateStore?: PlateSettingsStore;
}

function setup({
  trained = routineOf(BENCH, ROW),
  entries = REACHED,
  history = (onData) => {
    onData(entries);
    return () => undefined;
  },
  steps = {},
  languages = ["en-US"],
  plateStore,
}: SetupOptions = {}) {
  const onFinish = vi.fn();
  const onChange = vi.fn<(training: Training) => void>();
  const training = startTraining(trained, 0);
  const tree = (given: SetupOptions["steps"]) => (
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={languages}>
      <TrainingScreen
        training={training}
        onChange={onChange}
        now={() => 0}
        history={history}
        weightSteps={given ? { ...STEPS, ...given } : undefined}
        startRest={(seconds) =>
          createTimerController({
            timeline: restTimeline(seconds),
            clock: { now: () => 0 },
            cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
            voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
            sound: DEFAULT_SOUND_SETTINGS,
            screenAwake: { acquire: vi.fn(), release: vi.fn() },
            ending: "restOver",
          })
        }
        onFinish={onFinish}
        onExit={vi.fn()}
        plateStore={plateStore}
      />
    </I18nProvider>
  );
  const { rerender } = render(tree(steps));
  return {
    onFinish,
    onChange,
    /** The weight steps change while the training is shown. */
    giveSteps: (given: SetupOptions["steps"]) => {
      rerender(tree(given));
    },
  };
}

const reps = () => screen.getByLabelText(/^(Reps|Repeticiones)$/);
const weight = () => screen.getByLabelText(/^(Weight|Peso)$/);
const unit = () => screen.getByLabelText(/^(Weight unit|Unidad de peso)$/);
const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
};
const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
/** The button that applies the suggestion, only there while it is shown. */
const use = () => screen.queryByRole("button", { name: /^(Use|Usar) / });
const heading = () => screen.getByRole("heading", { level: 2 });
const announced = () =>
  screen.queryByText(/^(Filled in|Completamos) /)?.closest("[aria-live]")?.textContent;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the notice (next-weight S1-S4, D4)", () => {
  it("says what was reached, the weight to try, the step used, and what its button fills in", () => {
    setup();
    expect(screen.getByText("You reached 10 reps at 60 kg. Try 62.5 kg.")).toBeVisible();
    expect(screen.getByText("Weight step: 2.5 kg (default)")).toBeVisible();
    expect(use()).toHaveTextContent("Use 8 × 62.5 kg");
    expect(use()).toHaveAccessibleDescription("You reached 10 reps at 60 kg. Try 62.5 kg.");
  });

  it("says it in Spanish too, with a decimal comma", () => {
    setup({ languages: ["es-AR"] });
    expect(screen.getByText("Llegaste a 10 reps con 60 kg. Prueba 62,5 kg.")).toBeVisible();
    expect(screen.getByText("Incremento de peso: 2,5 kg (predeterminado)")).toBeVisible();
    expect(use()).toHaveTextContent("Usar 8 × 62,5 kg");
    fireEvent.click(use()!);
    expect(weight()).toHaveValue("62,5");
    expect(announced()).toBe("Completamos 8 × 62,5 kg. La serie todavía no está anotada.");
  });

  it("says one rep in the singular", () => {
    setup({
      trained: routineOf({ name: "Bench press", repsMin: 1 }),
      entries: [session({ name: "Bench press", sets: [kg(100, 1)] })],
    });
    expect(screen.getByText("You reached 1 rep at 100 kg. Try 102.5 kg.")).toBeVisible();
  });

  it("uses the user's own step, and says it is theirs", () => {
    setup({ steps: { list: [{ key: "bench press", step: 1, unit: "kg" }] } });
    expect(screen.getByText("Your weight step: 1 kg")).toBeVisible();
    expect(use()).toHaveTextContent("Use 8 × 61 kg");
  });

  it("uses the default for a step saved in the other unit, saying so", () => {
    setup({ steps: { list: [{ key: "bench press", step: 10, unit: "lb" }] } });
    expect(screen.getByText("Weight step: 2.5 kg (default)")).toBeVisible();
    expect(use()).toHaveTextContent("Use 8 × 62.5 kg");
  });

  it("is not shown when the top was not reached, and the fields are as always", () => {
    setup({ entries: [session({ name: "Bench press", sets: [kg(60, 10), kg(60, 9)] })] });
    expect(use()).not.toBeInTheDocument();
    expect(screen.queryByText(/weight step/)).not.toBeInTheDocument();
    expect(weight()).toHaveValue("60");
    expect(reps()).toHaveValue("9");
  });

  it("changes no field by itself: last time's last set fills them, as always", () => {
    const { onChange } = setup();
    expect(use()).toBeInTheDocument();
    expect(reps()).toHaveValue("9");
    expect(weight()).toHaveValue("50");
    expect(unit()).toHaveValue("kg");
    expect(onChange).not.toHaveBeenCalled();
    press("Set done");
    expect(screen.getByRole("list", { name: "Sets done" })).toHaveTextContent("Set 1: 9 × 50 kg");
  });
});

describe("while the weight steps are not read (next-weight D8)", () => {
  it.each<SettingsState>(["loading", "failed"])(
    "uses the default when %s, saying the user's could not be read, and training goes on",
    (state) => {
      const { giveSteps } = setup({ steps: { state } });
      expect(
        screen.getByText("Weight step: 2.5 kg (default). We couldn't read yours yet."),
      ).toBeVisible();
      fireEvent.click(use()!);
      expect(weight()).toHaveValue("62.5");
      press("Set done");
      expect(screen.getByRole("list", { name: "Sets done" })).toHaveTextContent("8 × 62.5 kg");

      giveSteps({ list: [{ key: "bench press", step: 1, unit: "kg" }] });
      press("Undo last set");
      expect(screen.getByText("Your weight step: 1 kg")).toBeVisible();
    },
  );

  it("uses one this device holds unsent, even while loading", () => {
    setup({ steps: { state: "loading", list: [{ key: "bench press", step: 5, unit: "kg" }] } });
    expect(screen.getByText("Your weight step: 5 kg")).toBeVisible();
    expect(use()).toHaveTextContent("Use 8 × 65 kg");
  });

  it("trusts this device's copy, and uses the default without a store", () => {
    const { giveSteps } = setup({ steps: { state: "cached" } });
    expect(screen.getByText("Weight step: 2.5 kg (default)")).toBeVisible();
    giveSteps(null);
    expect(screen.getByText("Weight step: 2.5 kg (default)")).toBeVisible();
  });

  it("keeps what was applied when the steps arrive later", () => {
    const { giveSteps } = setup({ steps: { state: "loading" } });
    fireEvent.click(use()!);
    giveSteps({ list: [{ key: "bench press", step: 1, unit: "kg" }] });
    expect(weight()).toHaveValue("62.5");
    expect(use()).not.toBeInTheDocument();
  });
});

describe("applying it (next-weight S4, S6, D6)", () => {
  it("puts the focus on the exercise when the click did not focus the button, as in Safari", () => {
    setup();
    weight().focus();
    fireEvent.click(use()!);
    expect(weight()).toHaveValue("62.5");
    expect(heading()).toHaveFocus();
  });

  it("fills the weight, its unit and the bottom of the range, and logs nothing", () => {
    const { onChange } = setup();
    type(reps(), "3");
    fireEvent.change(unit(), { target: { value: "lb" } });
    fireEvent.click(use()!);
    expect(reps()).toHaveValue("8");
    expect(weight()).toHaveValue("62.5");
    expect(unit()).toHaveValue("kg");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("list", { name: "Sets done" })).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("goes away with the focus on the exercise, and says what it filled in", () => {
    setup();
    use()!.focus();
    expect(announced()).toBeUndefined();
    fireEvent.click(use()!);
    expect(use()).not.toBeInTheDocument();
    expect(heading()).toHaveFocus();
    expect(announced()).toBe("Filled in 8 × 62.5 kg. The set is not logged yet.");
    // Said once: it is no longer true of a set changed or logged.
    press("Set done");
    expect(announced()).toBeUndefined();
  });

  it("leaves every field editable, and logs what they hold", () => {
    setup();
    fireEvent.click(use()!);
    type(reps(), "9");
    expect(weight()).toHaveValue("62.5");
    expect(unit()).toHaveValue("kg");
    expect(announced()).toBeUndefined();
    press("Set done");
    expect(screen.getByRole("list", { name: "Sets done" })).toHaveTextContent("Set 1: 9 × 62.5 kg");
  });

  it("gives its weight to the plate calculator, and takes the one used there", () => {
    setup({ plateStore: { get: () => null, set: vi.fn() } });
    fireEvent.click(use()!);
    press(/^Plates for set 1/);
    expect(screen.getByLabelText("Total weight")).toHaveValue("62.5");
    type(screen.getByLabelText("Total weight"), "65");
    press("Use 65 kg");
    expect(weight()).toHaveValue("65");
    expect(reps()).toHaveValue("8");
  });

  it("does not count as a set typed and not logged when finishing", () => {
    const { onFinish } = setup();
    type(reps(), "7");
    fireEvent.click(use()!);
    press("Finish");
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("You haven't logged any set, so nothing will be saved.");
    expect(dialog).not.toHaveTextContent("You typed a set");
    fireEvent.click(within(dialog).getByRole("button", { name: "Finish" }));
    expect(onFinish).toHaveBeenCalledWith(null);
  });

  it("still offers a set changed after applying it when finishing", () => {
    setup();
    fireEvent.click(use()!);
    type(reps(), "9");
    press("Finish");
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "You typed a set you haven't logged: 9 × 62.5 kg.",
    );
  });
});

describe("when it shows (next-weight D5)", () => {
  it("hides while the weight typed reaches it, in either unit, and returns under it", () => {
    setup();
    for (const [value, shown] of [
      ["62.4", true],
      ["62.5", false],
      ["70", false],
      ["", true],
      ["6", true],
      ["abc", true],
    ] as const) {
      type(weight(), value);
      expect(use() !== null, value).toBe(shown);
    }
    fireEvent.change(unit(), { target: { value: "lb" } });
    type(weight(), "137.7");
    expect(use()).toBeInTheDocument();
    type(weight(), "137.8");
    expect(use()).not.toBeInTheDocument();
  });

  it("returns when the weight applied is lowered, and says it again when applied again", () => {
    setup();
    fireEvent.click(use()!);
    type(weight(), "61");
    expect(use()).toBeInTheDocument();
    expect(announced()).toBeUndefined();
    fireEvent.click(use()!);
    expect(weight()).toHaveValue("62.5");
    expect(announced()).toBe("Filled in 8 × 62.5 kg. The set is not logged yet.");
  });

  it("is only for the first set, and returns if that set is undone", () => {
    setup();
    press("Set done");
    expect(use()).not.toBeInTheDocument();
    press("Undo last set");
    expect(use()).toBeInTheDocument();
  });

  it("returns after leaving the exercise, with the fields as they were before", () => {
    setup();
    fireEvent.click(use()!);
    press("Next exercise");
    expect(use()).toHaveTextContent("Use 12 × 105 lb");
    expect(weight()).toHaveValue("100");
    expect(announced()).toBeUndefined();
    press("Previous exercise");
    expect(use()).toHaveTextContent("Use 8 × 62.5 kg");
    expect(weight()).toHaveValue("50");
    expect(reps()).toHaveValue("9");
  });

  describe("only once the history is known", () => {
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

    it("shows nothing while it loads or only this device's part is known, then shows it", () => {
      const { history, tell } = heldHistory();
      setup({ history });
      expect(use()).not.toBeInTheDocument();
      tell(REACHED, "beforeAnswer");
      expect(screen.getByText(/^Last time: /)).toBeInTheDocument();
      expect(use()).not.toBeInTheDocument();
      tell(REACHED);
      expect(use()).toBeInTheDocument();
    });

    it("shows nothing after a failed read", () => {
      const { history, tell, fail } = heldHistory();
      setup({ history });
      tell(REACHED);
      expect(use()).toBeInTheDocument();
      fail();
      expect(use()).not.toBeInTheDocument();
      expect(weight()).toHaveValue("50");
    });
  });
});

describe("in a superset (next-weight D1)", () => {
  const superset = (rounds: number): Routine => ({
    ...routineOf(BENCH, ROW),
    groups: [{ stage: 0, first: 0, last: 1, rounds, restSeconds: 60 }],
  });

  it("needs as many sets at the heaviest weight as rounds, for each exercise", () => {
    // Bench press got 2 sets at 60 kg, Row a single one.
    setup({ trained: superset(2) });
    expect(use()).toHaveTextContent("Use 8 × 62.5 kg");
    press("Next exercise");
    expect(heading()).toHaveAccessibleName("A2 Row");
    expect(use()).not.toBeInTheDocument();
    cleanup();
    setup({ trained: superset(3) });
    expect(use()).not.toBeInTheDocument();
  });

  it("goes on to the next exercise with its own suggestion, and never in the second round", () => {
    const both = [
      session(
        { name: "Bench press", sets: [kg(60, 10), kg(60, 10)] },
        { name: "Row", sets: [kg(50, 12), kg(50, 12)] },
      ),
    ];
    setup({ trained: superset(2), entries: both });
    fireEvent.click(use()!);
    press("Set done");
    expect(heading()).toHaveAccessibleName("A2 Row");
    // What was applied to the first exercise stays there.
    expect(weight()).toHaveValue("50");
    expect(use()).toHaveTextContent("Use 12 × 52.5 kg");
    press("Set done");
    expect(heading()).toHaveAccessibleName("A1 Bench press");
    expect(weight()).toHaveValue("62.5");
    expect(use()).not.toBeInTheDocument();
    press("Set done");
    expect(heading()).toHaveAccessibleName("A2 Row");
    expect(use()).not.toBeInTheDocument();
  });
});

it("suggests it for each place of an exercise listed twice, by that place's own range", () => {
  // A warm-up of 15 and then the working sets, under the same name: the warm-up blocks nothing.
  setup({ trained: routineOf({ name: "Bench press", repsMin: 15 }, BENCH) });
  expect(use()).not.toBeInTheDocument();
  press("Set done");
  press("Next exercise");
  expect(use()).toHaveTextContent("Use 8 × 62.5 kg");
});

describe("editing the step from the notice (next-weight T3, D11)", () => {
  const edit = () => screen.queryByRole("button", { name: /weight step$/ });
  const sheet = () => within(screen.getByRole("dialog"));
  const amount = () => sheet().getByLabelText("Go up by");
  /** Has the steps the App would then give: the user's own, just saved. */
  const own = (step: number): WeightStep[] => [{ key: "bench press", step, unit: "kg" }];

  it("is offered on the step used, named by it and by its exercise", () => {
    const { giveSteps } = setup();
    expect(edit()).toHaveAccessibleName(
      `Weight step: 2.5 kg (default) Edit ${isolate("Bench press")}'s weight step`,
    );
    expect(edit()).toHaveAttribute("aria-haspopup", "dialog");
    giveSteps({ list: own(1) });
    expect(edit()).toHaveAccessibleName(
      `Your weight step: 1 kg Edit ${isolate("Bench press")}'s weight step`,
    );
  });

  it("is not offered for a name with an empty key, nor without a place for the steps", () => {
    const { giveSteps } = setup({
      trained: routineOf({ ...BENCH, name: "!!!" }),
      entries: [session({ name: "!!!", sets: [kg(60, 10)] })],
    });
    expect(use()).toBeInTheDocument();
    expect(edit()).not.toBeInTheDocument();
    giveSteps(null);
    expect(edit()).not.toBeInTheDocument();
    cleanup();
    setup({ steps: null });
    expect(use()).toBeInTheDocument();
    expect(edit()).not.toBeInTheDocument();
  });

  it("the suggestion follows the new step at once; nothing is logged and the set typed stays", () => {
    const save = vi.fn();
    const { onChange, onFinish, giveSteps } = setup({ steps: { save } });
    type(reps(), "7");
    type(weight(), "55");
    fireEvent.change(unit(), { target: { value: "lb" } });
    fireEvent.click(edit()!);
    fireEvent.change(amount(), { target: { value: "5" } });
    fireEvent.click(sheet().getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledExactlyOnceWith("Bench press", { step: 5, unit: "kg" });
    giveSteps({ save, list: own(5) });
    expect(use()).toHaveTextContent("Use 8 × 65 kg");
    expect(reps()).toHaveValue("7");
    expect(weight()).toHaveValue("55");
    expect(unit()).toHaveValue("lb");
    expect(onChange).not.toHaveBeenCalled();
    expect(onFinish).not.toHaveBeenCalled();
    expect(screen.queryByRole("list", { name: "Sets done" })).not.toBeInTheDocument();
    // What was typed still counts as typed.
    press("Finish");
    expect(screen.getByRole("alertdialog")).toHaveTextContent("7 × 55 lb");
  });

  it("does not stop the rest of the exercise before", () => {
    setup({ trained: routineOf(BENCH, ROW) });
    press("Set done");
    press("Next exercise");
    expect(screen.getByRole("timer")).toBeInTheDocument();
    fireEvent.click(edit()!);
    fireEvent.change(amount(), { target: { value: "10" } });
    fireEvent.click(sheet().getByRole("button", { name: "Save" }));
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(heading()).toHaveAccessibleName("Row");
  });

  it("puts the focus on the exercise when the new step takes the notice away", () => {
    // 61 kg typed is under 62.5 kg, and reaches 61 kg.
    let given: (steps: Partial<ExerciseWeightSteps>) => void = () => undefined;
    const save = vi.fn(() => {
      given({ save, list: own(1) });
    });
    const { giveSteps } = setup({ steps: { save } });
    given = giveSteps;
    type(weight(), "61");
    fireEvent.click(edit()!);
    fireEvent.change(amount(), { target: { value: "1" } });
    fireEvent.click(sheet().getByRole("button", { name: "Save" }));
    expect(use()).not.toBeInTheDocument();
    expect(heading()).toHaveFocus();
    expect(weight()).toHaveValue("61");
  });

  it("does the same when the step changes only later, with the focus still in the notice", () => {
    const { giveSteps } = setup();
    type(weight(), "61");
    fireEvent.click(edit()!);
    fireEvent.change(amount(), { target: { value: "1" } });
    fireEvent.click(sheet().getByRole("button", { name: "Save" }));
    expect(edit()).toHaveFocus();
    giveSteps({ list: own(1) });
    expect(use()).not.toBeInTheDocument();
    expect(heading()).toHaveFocus();
  });
});
