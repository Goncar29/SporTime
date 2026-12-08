import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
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

/** A training whose rests run on a clock the test moves. */
function setup() {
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
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
      <TrainingScreen
        training={startTraining(routine, 0)}
        now={() => now}
        history={(onData) => {
          onData([]);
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
