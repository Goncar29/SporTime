import type { Clock } from "../../timer/application/ports";
import type { TimerController } from "../../timer/application/timerController";
import type { KeptTimer } from "../../timer/domain/keptTimer";
import { activeElapsedMs } from "../../timer/domain/session";
import { buildTimeline } from "../../workouts/domain/timeline";
import type { WorkoutConfig } from "../../workouts/domain/workout";
import { createHistoryDraft } from "../domain/historyEntry";
import type { AddUnder, HistoryLog } from "./ports";

interface Dependencies {
  controller: TimerController;
  config: WorkoutConfig;
  log: Pick<HistoryLog, "add">;
  clock: Clock;
  onFailure: (error: unknown) => void;
  /** Told of each finish before it is recorded, and under which id to do it (gym-mode D3). */
  onFinish?: ((finishedAt: number) => AddUnder) | undefined;
}

/** Only finished sessions reach the history: leaving a workout early records nothing. */
export function recordFinishedSessions({
  controller,
  config,
  log,
  clock,
  onFailure,
  onFinish,
}: Dependencies): void {
  let lastStatus = controller.getView().status;
  controller.subscribe(() => {
    const view = controller.getView();
    if (view.status === "finished" && lastStatus !== "finished") {
      const draft = createHistoryDraft({
        config,
        activeElapsedMs: view.activeElapsedMs,
        markCount: view.marks.length,
        now: clock.now(),
      });
      const added = onFinish ? log.add(draft, onFinish(draft.finishedAt)) : log.add(draft);
      added.catch(onFailure);
    }
    lastStatus = view.status;
  });
}

/**
 * Records a timer kept on the device that finished, with the time it did (gym-mode D3). Under its
 * own id, so recording it again never makes two sessions.
 */
export function recordKeptTimer(
  log: Pick<HistoryLog, "add">,
  { id, config, session }: KeptTimer,
  finishedAt: number,
  onHeld: () => void,
): Promise<void> {
  const draft = createHistoryDraft({
    config,
    activeElapsedMs: activeElapsedMs(session, buildTimeline(config), finishedAt),
    markCount: session.marks.length,
    now: finishedAt,
  });
  return log.add(draft, { id, onHeld });
}
