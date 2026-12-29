import { locate, type Phase, type Timeline } from "../../workouts/domain/timeline";
import { BEFORE_START, endEvent, latestEvent, type CueEvent, type Ending } from "../domain/cues";
import * as session from "../domain/session";
import type { Mark, Session, SessionStatus } from "../domain/session";
import { effectiveSound, type SoundSettings } from "../domain/soundSettings";
import type { Announcer, Clock, CuePlayer, ScreenAwake } from "./ports";

export interface TimerView {
  status: SessionStatus;
  phase: Phase;
  phaseIndex: number;
  phaseElapsedMs: number;
  phaseRemainingMs: number | null;
  positionMs: number;
  activeElapsedMs: number;
  marks: readonly Mark[];
}

export interface TimerController {
  getView: () => TimerView;
  /** The run as it is now: a new object at each change, and the same one on each tick (gym-mode D1). */
  getSession: () => Session;
  subscribe: (listener: () => void) => () => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  /**
   * Goes on with the `initial` run, from the tap that asks for it: sound needs one. One that was
   * paused stays so (gym-mode D2, S10).
   */
  goOn: () => void;
  skip: () => void;
  mark: () => void;
  reset: () => void;
  tick: () => void;
  dispose: () => void;
}

interface Dependencies {
  timeline: Timeline;
  clock: Clock;
  cues: CuePlayer;
  voice: Announcer;
  sound: SoundSettings;
  screenAwake: ScreenAwake;
  /** A workout ends with its finish (the default); a rest after a set with "Rest over" (S3). */
  ending?: Ending;
  /**
   * Where it goes on from (gym-mode D2), with `goOn`, instead of from the start.
   */
  initial?: Session | undefined;
}

export function createTimerController({
  timeline,
  clock,
  cues,
  voice,
  sound,
  screenAwake,
  ending = "finish",
  initial,
}: Dependencies): TimerController {
  let current: Session = initial ?? session.createSession();
  // Nothing from before the moment it is resumed is heard any more (gym-mode D2).
  let lastPositionMs = initial ? session.positionAt(initial, clock.now()) : BEFORE_START;
  let awake = false;
  const listeners = new Set<() => void>();

  const buildView = (): TimerView => {
    const now = clock.now();
    const positionMs = session.positionAt(current, now);
    const { index, phase, elapsedInPhaseMs, remainingInPhaseMs } = locate(timeline, positionMs);
    return {
      status: current.status,
      phase,
      phaseIndex: index,
      phaseElapsedMs: elapsedInPhaseMs,
      phaseRemainingMs: remainingInPhaseMs,
      positionMs,
      activeElapsedMs: session.activeElapsedMs(current, timeline, now),
      marks: current.marks,
    };
  };

  let view = buildView();

  const setAwake = (next: boolean) => {
    if (next === awake) return;
    awake = next;
    if (next) screenAwake.acquire();
    else screenAwake.release();
  };

  const perform = ({ cue, tone, announcement }: CueEvent) => {
    const playsTone = cue !== null && tone;
    if (cue && tone) cues.play(cue);
    else if (cue) cues.vibrate(cue);
    if (!announcement) return;
    // Over music, a beep makes the voice that follows easy to catch; a tone already does that.
    if (sound.beforeVoice && announcement.kind !== "count" && !playsTone) cues.play("attention");
    // Android only lowers the music under a clip, never under speech, so a near-silent clip
    // keeps it down while a number is said, beep or not (D9).
    if (announcement.kind === "count" && !playsTone) cues.play("hold");
    voice.say(announcement);
  };

  const unlockSound = () => {
    const volume = sound.volume / 100;
    cues.unlock(volume);
    if (sound.voice) voice.unlock(volume);
  };

  /** Applies a transition, then derives every side effect from the new state. */
  const commit = (next: Session) => {
    const wasFinished = current.status === "finished";
    current = session.settle(next, timeline, clock.now());

    const positionMs = session.positionAt(current, clock.now());
    const active = effectiveSound(sound, () => voice.canSpeak());
    const event = latestEvent(timeline, lastPositionMs, positionMs, active, ending);
    if (event) perform(event);
    else if (current.status === "finished" && !wasFinished) perform(endEvent(ending, active));
    lastPositionMs = positionMs;

    setAwake(current.status === "running");
    view = buildView();
    listeners.forEach((listener) => {
      listener();
    });
  };

  return {
    getView: () => view,
    getSession: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start() {
      unlockSound();
      commit(session.start(current, clock.now()));
    },
    pause() {
      commit(session.pause(current, clock.now()));
    },
    resume() {
      unlockSound();
      commit(session.resume(current, clock.now()));
    },
    goOn() {
      unlockSound();
      commit(current);
    },
    skip() {
      commit(session.skip(current, timeline, clock.now()));
    },
    mark() {
      commit(session.addMark(current, timeline, clock.now()));
    },
    reset() {
      current = session.createSession();
      lastPositionMs = BEFORE_START;
      setAwake(false);
      view = buildView();
      listeners.forEach((listener) => {
        listener();
      });
    },
    tick() {
      if (current.status === "running") commit(current);
    },
    dispose() {
      setAwake(false);
      listeners.clear();
    },
  };
}
