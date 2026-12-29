import type { WorkoutConfig } from "../../workouts/domain/workout";
import type { KeptTimer } from "../domain/keptTimer";
import type { Session } from "../domain/session";
import type { Clock, TimerInProgressStore } from "./ports";
import type { TimerController } from "./timerController";

interface Dependencies {
  controller: TimerController;
  config: WorkoutConfig;
  store: TimerInProgressStore;
  clock: Clock;
  /** The timer kept that the controller goes on with; without it, a new one. */
  resumed?: KeptTimer | undefined;
}

export interface TimerKeeper {
  /**
   * The run just finished: it stays on the device until the history has it. Returns the id to
   * record it under and what to call then, so closing the app midway neither loses it nor makes two
   * of it (gym-mode D3).
   */
  finish: (finishedAt: number) => { id: string; onHeld: () => void };
  /** The timer is left: a run not finished is forgotten. */
  leave: () => void;
  /** This page shows it no more, but nobody left it: it stays kept, free to be offered again. */
  letGo: () => void;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** 20 random letters and digits, like the ids Firestore gives; works without a secure context. */
function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(20)), (value) =>
    LETTERS.charAt(value % LETTERS.length),
  ).join("");
}

const isGoingOn = ({ status }: Session) => status === "running" || status === "paused";

/**
 * Keeps the run of a timer on the device (gym-mode D1): written when it starts, pauses, resumes,
 * skips or marks, never on each tick, as its settings and session tell where it is at any time.
 * Each run has an id of its own, "Go again" too.
 */
export function keepTimer({
  controller,
  config,
  store,
  clock,
  resumed,
}: Dependencies): TimerKeeper {
  const page = newId();
  let id = "";
  let startedAt = 0;
  let last: Session | null = null;
  let letGo: () => void = () => undefined;

  const keep = () => {
    const session = controller.getSession();
    if (session === last) return;
    const begins = last === null || !isGoingOn(last);
    last = session;
    if (!isGoingOn(session)) return;
    if (begins) {
      letGo();
      const kept = id === "" ? resumed : undefined;
      id = kept?.id ?? newId();
      startedAt = kept?.startedAt ?? clock.now();
      // Before it is written, so another tab told of it already finds it running here (D6).
      letGo = store.hold(id);
    }
    store.save({ id, page, startedAt, config, session });
  };

  controller.subscribe(keep);
  // One resumed is this page's from now on, paused or not.
  if (resumed) keep();

  return {
    finish(finishedAt) {
      const run = { id, letGo };
      store.save({ id, page, startedAt, config, session: controller.getSession(), finishedAt });
      return {
        id: run.id,
        onHeld() {
          store.erase(run.id);
          run.letGo();
        },
      };
    },
    leave() {
      if (last !== null && isGoingOn(last)) store.erase(id);
      letGo();
    },
    letGo: () => {
      letGo();
    },
  };
}
