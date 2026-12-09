import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { HistoryEntry } from "../../history/domain/historyEntry";
import type { LoggedSet } from "../../history/domain/routineSession";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { Routine } from "../../routines/domain/routine";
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
}

/** A training whose rests run on a clock the test moves. */
function setup({
  trained = routine,
  entries = [],
  languages = ["en-US"],
  loading = false,
}: SetupOptions = {}) {
  let now = 0;
  let rest: TimerController | null = null;
  const startRest = (seconds: number) => {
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
        history={(onData) => {
          if (!loading) onData(entries);
          return () => undefined;
        }}
        startRest={startRest}
        onFinish={vi.fn()}
        onExit={vi.fn()}
      />
    </I18nProvider>,
  );
  return {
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
