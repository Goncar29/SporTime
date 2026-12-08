import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { buildTimeline } from "../../workouts/domain/timeline";
import { defaultConfig } from "../../workouts/domain/workout";
import { DEFAULT_SOUND_SETTINGS } from "../domain/soundSettings";
import { createTimerController } from "../application/timerController";
import { TimerScreen } from "./TimerScreen";

const timeline = buildTimeline({ ...defaultConfig("tabata"), prepareSeconds: 5, rounds: 1 });

/** A short Tabata on a clock the test moves, already running. */
function setup({ elsewhere = false } = {}) {
  let now = 0;
  const controller = createTimerController({
    timeline,
    clock: { now: () => now },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    sound: DEFAULT_SOUND_SETTINGS,
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  });
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
      {elsewhere && <button type="button">Elsewhere</button>}
      <TimerScreen mode="tabata" timeline={timeline} controller={controller} onExit={vi.fn()} />
    </I18nProvider>,
  );
  act(() => {
    controller.start();
  });
  return {
    controller,
    /** Runs the clock past the end of the workout. */
    runToEnd: () => {
      act(() => {
        now += (timeline.totalMs ?? 0) + 1_000;
        controller.tick();
      });
    },
  };
}

afterEach(cleanup);

const done = () => screen.getByRole("heading", { level: 1, name: "Done!" });

it("moves the focus to the Done heading when the timer finishes by itself and its focus went with it (T9 B4)", () => {
  const { runToEnd } = setup();
  screen.getByRole("button", { name: "Pause" }).focus();

  runToEnd();

  expect(done()).toHaveFocus();
  expect(done()).toHaveAttribute("tabindex", "-1");
  expect(document.body).not.toHaveFocus();
});

it("leaves the focus where it is when the timer finishes and it is still on something shown", () => {
  const { runToEnd } = setup({ elsewhere: true });
  const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
  elsewhere.focus();

  runToEnd();

  expect(done()).toBeInTheDocument();
  expect(elsewhere).toHaveFocus();
});

it("Go again starts the workout over from the finished summary, keeping the focus on the screen", () => {
  const { controller, runToEnd } = setup();
  runToEnd();
  const again = screen.getByRole("button", { name: "Go again" });
  again.focus();

  fireEvent.click(again);

  expect(controller.getView().status).toBe("running");
  expect(screen.getByRole("timer")).toHaveTextContent("00:05");
  expect(screen.getByRole("heading", { level: 1, name: "Get ready" })).toHaveFocus();
});
