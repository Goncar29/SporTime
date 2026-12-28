// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { buildTimeline, type Timeline } from "../../workouts/domain/timeline";
import { defaultConfig } from "../../workouts/domain/workout";
import type { Session } from "../domain/session";
import { DEFAULT_SOUND_SETTINGS, type SoundSettings } from "../domain/soundSettings";
import { createTimerController } from "./timerController";

const timeline = buildTimeline({ ...defaultConfig("tabata"), prepareSeconds: 5, rounds: 2 });

function setup(workout = timeline, sound: SoundSettings = DEFAULT_SOUND_SETTINGS) {
  let now = 1_000;
  const cues = { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() };
  const voice = { unlock: vi.fn(), canSpeak: vi.fn(() => true), say: vi.fn() };
  const screenAwake = { acquire: vi.fn(), release: vi.fn() };
  const controller = createTimerController({
    timeline: workout,
    clock: { now: () => now },
    cues,
    voice,
    sound,
    screenAwake,
  });
  return {
    controller,
    cues,
    voice,
    screenAwake,
    advanceTo(ms: number) {
      now = 1_000 + ms;
      controller.tick();
    },
    /** Moves the clock as a browser does between interval ticks. */
    advanceWithoutTick(ms: number) {
      now = 1_000 + ms;
    },
  };
}

describe("timerController", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it("starts idle at the beginning of the first phase", () => {
    expect(t.controller.getView()).toMatchObject({
      status: "idle",
      phaseIndex: 0,
      phaseElapsedMs: 0,
    });
  });

  it("start unlocks audio from the user gesture and keeps the screen awake", () => {
    t.controller.start();
    expect(t.cues.unlock).toHaveBeenCalledOnce();
    expect(t.screenAwake.acquire).toHaveBeenCalledOnce();
    expect(t.controller.getView().status).toBe("running");
  });

  it("plays each cue once as time advances", () => {
    t.controller.start();
    t.advanceTo(1_950);
    expect(t.cues.play).not.toHaveBeenCalled();
    t.advanceTo(2_050);
    t.advanceTo(2_150);
    expect(t.cues.play.mock.calls).toEqual([["tick"]]);
    t.advanceTo(5_000);
    expect(t.cues.play).toHaveBeenLastCalledWith("work");
  });

  it("reports the current phase and progress in the view", () => {
    t.controller.start();
    t.advanceTo(10_000);
    expect(t.controller.getView()).toMatchObject({
      phaseIndex: 1,
      phaseElapsedMs: 5_000,
      phaseRemainingMs: 15_000,
      positionMs: 10_000,
    });
  });

  it("does not advance or cue while paused, then resumes where it was", () => {
    t.controller.start();
    t.advanceTo(1_000);
    t.controller.pause();
    t.advanceTo(30_000);
    expect(t.controller.getView().positionMs).toBe(1_000);
    expect(t.cues.play).not.toHaveBeenCalled();
    expect(t.screenAwake.release).toHaveBeenCalledOnce();
    t.controller.resume();
    expect(t.screenAwake.acquire).toHaveBeenCalledTimes(2);
    t.advanceTo(31_000);
    expect(t.controller.getView().positionMs).toBe(2_000);
  });

  it("finishes, plays the finish cue and releases the screen", () => {
    t.controller.start();
    t.advanceTo(60_000);
    expect(t.controller.getView().status).toBe("finished");
    expect(t.cues.play).toHaveBeenLastCalledWith("finish");
    expect(t.screenAwake.release).toHaveBeenCalledOnce();
  });

  it("a pause pressed as the workout ends still finishes it and releases the screen", () => {
    const total = timeline.totalMs ?? 0;
    const status = vi.fn();
    t.controller.subscribe(() => status(t.controller.getView().status));
    t.controller.start();
    t.advanceTo(total - 60);
    status.mockClear();
    // The clock passes the end between interval ticks, and the pause lands first.
    t.advanceWithoutTick(total + 40);
    t.controller.pause();
    expect(status.mock.calls).toEqual([["finished"]]);
    expect(t.controller.getView().positionMs).toBe(total);
    expect(t.cues.play).toHaveBeenLastCalledWith("finish");
    expect(t.screenAwake.release).toHaveBeenCalledOnce();
  });

  it("a pause before the end still pauses", () => {
    const total = timeline.totalMs ?? 0;
    t.controller.start();
    t.advanceWithoutTick(total - 40);
    t.controller.pause();
    expect(t.controller.getView()).toMatchObject({ status: "paused", positionMs: total - 40 });
  });

  it("skip announces the phase it lands on", () => {
    t.controller.start();
    t.advanceTo(1_000);
    t.controller.skip();
    expect(t.controller.getView().phaseIndex).toBe(1);
    expect(t.cues.play).toHaveBeenLastCalledWith("work");
  });

  it("reset returns to idle, clears marks and allows starting again", () => {
    t.controller.start();
    t.advanceTo(3_000);
    t.controller.mark();
    t.controller.reset();
    expect(t.controller.getView()).toMatchObject({ status: "idle", positionMs: 0, marks: [] });
    expect(t.screenAwake.release).toHaveBeenCalledOnce();
    t.controller.start();
    expect(t.controller.getView().status).toBe("running");
  });

  it("notifies subscribers only until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = t.controller.subscribe(listener);
    t.controller.start();
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    t.advanceTo(1_000);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("keeps the same view between changes so React does not re-render needlessly", () => {
    expect(t.controller.getView()).toBe(t.controller.getView());
  });

  it("dispose releases the screen", () => {
    t.controller.start();
    t.controller.dispose();
    expect(t.screenAwake.release).toHaveBeenCalledOnce();
  });

  describe("with the voice on", () => {
    const voiceOn = { ...DEFAULT_SOUND_SETTINGS, voice: true };

    it("unlocks the voice from the user gesture, only when it is on", () => {
      const on = setup(timeline, voiceOn);
      on.controller.start();
      expect(on.voice.unlock).toHaveBeenCalledOnce();
      t.controller.start();
      expect(t.voice.unlock).not.toHaveBeenCalled();
    });

    it("says each announcement once, and only vibrates where the tone is replaced", () => {
      const on = setup(timeline, voiceOn);
      on.controller.start();
      expect(on.voice.say.mock.calls).toEqual([[{ kind: "phase", phase: "prepare" }]]);
      on.advanceTo(2_000);
      on.advanceTo(2_100);
      expect(on.voice.say).toHaveBeenCalledTimes(2);
      expect(on.voice.say).toHaveBeenLastCalledWith({ kind: "count", seconds: 3 });
      expect(on.cues.vibrate).toHaveBeenCalledWith("tick");
      // Getting ready has no tone of its own, so only the beep before the voice plays; the
      // spoken 3 replaces its tick, so the near-silent hold plays before it (T8, S9, D9).
      expect(on.cues.play.mock.calls).toEqual([["attention"], ["hold"]]);
    });

    it("goes back to tones for the rest of the workout once the voice cannot speak", () => {
      const on = setup(timeline, voiceOn);
      on.controller.start();
      on.voice.canSpeak.mockReturnValue(false);
      on.voice.say.mockClear();
      on.advanceTo(2_000);
      expect(on.cues.play).toHaveBeenLastCalledWith("tick");
      expect(on.voice.say).not.toHaveBeenCalled();
    });
  });

  describe("volume and the beep before the voice (T2, S4.2, S4.3)", () => {
    const voiceOnly = { ...DEFAULT_SOUND_SETTINGS, voice: true, intervalSound: false };

    it("unlocks the tones and the voice at the chosen volume, as a fraction", () => {
      const on = setup(timeline, { ...voiceOnly, volume: 60 });
      on.controller.start();
      expect(on.cues.unlock).toHaveBeenCalledWith(0.6);
      expect(on.voice.unlock).toHaveBeenCalledWith(0.6);
      on.controller.pause();
      on.controller.resume();
      expect(on.cues.unlock).toHaveBeenLastCalledWith(0.6);
      expect(on.voice.unlock).toHaveBeenLastCalledWith(0.6);
    });

    it("unlocks the tones at full volume by default, and at zero when muted", () => {
      t.controller.start();
      expect(t.cues.unlock).toHaveBeenCalledWith(1);
      const muted = setup(timeline, { ...DEFAULT_SOUND_SETTINGS, volume: 0 });
      muted.controller.start();
      expect(muted.cues.unlock).toHaveBeenCalledWith(0);
    });

    /** Moves to `ms` and expects exactly the beep, then `announcement`. */
    const expectBeepThen = (on: ReturnType<typeof setup>, ms: number, announcement: object) => {
      on.cues.play.mockClear();
      on.voice.say.mockClear();
      on.advanceTo(ms);
      expect(on.cues.play.mock.calls).toEqual([["attention"]]);
      expect(on.voice.say.mock.calls).toEqual([[announcement]]);
      const [beepAt] = on.cues.play.mock.invocationCallOrder;
      const [sayAt] = on.voice.say.mock.invocationCallOrder;
      expect(beepAt).toBeLessThan(sayAt!);
    };

    it("beeps right before a phase name and 10 seconds left when no tone plays", () => {
      const on = setup(timeline, voiceOnly);
      on.controller.start();
      expectBeepThen(on, 5_000, { kind: "phase", phase: "work" });
      expectBeepThen(on, 15_000, { kind: "tenSecondsLeft" });
    });

    it("beeps right before Halfway", () => {
      const on = setup(timeline, { ...voiceOnly, tenSecondsLeft: false });
      on.controller.start();
      on.advanceTo(5_000);
      expectBeepThen(on, 15_000, { kind: "halfway" });
    });

    it("does not beep when a tone already plays at that moment", () => {
      const on = setup(timeline, { ...DEFAULT_SOUND_SETTINGS, voice: true });
      on.controller.start();
      on.cues.play.mockClear();
      on.advanceTo(5_000);
      expect(on.cues.play.mock.calls).toEqual([["work"]]);
      expect(on.voice.say).toHaveBeenLastCalledWith({ kind: "phase", phase: "work" });
    });

    /** Moves to `ms` and expects exactly the near-silent hold, then `announcement`. */
    const expectHoldThen = (on: ReturnType<typeof setup>, ms: number, announcement: object) => {
      on.cues.play.mockClear();
      on.voice.say.mockClear();
      on.advanceTo(ms);
      expect(on.cues.play.mock.calls).toEqual([["hold"]]);
      expect(on.voice.say.mock.calls).toEqual([[announcement]]);
      const [holdAt] = on.cues.play.mock.invocationCallOrder;
      const [sayAt] = on.voice.say.mock.invocationCallOrder;
      expect(holdAt).toBeLessThan(sayAt!);
    };

    it("plays the near-silent hold, not the beep, right before each spoken 3-2-1 (T8, S9, D9)", () => {
      const on = setup(timeline, voiceOnly);
      on.controller.start();
      expectHoldThen(on, 2_000, { kind: "count", seconds: 3 });
      expectHoldThen(on, 3_000, { kind: "count", seconds: 2 });
      expectHoldThen(on, 4_000, { kind: "count", seconds: 1 });
    });

    it("plays the hold before the spoken 3-2-1 even with the beep switched off (T8, D9)", () => {
      const on = setup(timeline, { ...voiceOnly, beforeVoice: false });
      on.controller.start();
      expectHoldThen(on, 2_000, { kind: "count", seconds: 3 });
      // The phase name after it still gets no beep.
      on.cues.play.mockClear();
      on.advanceTo(5_000);
      expect(on.cues.play).not.toHaveBeenCalled();
    });

    it("does not beep when the beep is switched off", () => {
      const on = setup(timeline, { ...voiceOnly, beforeVoice: false });
      on.controller.start();
      on.advanceTo(5_000);
      on.advanceTo(15_000);
      expect(on.voice.say).toHaveBeenLastCalledWith({ kind: "tenSecondsLeft" });
      expect(on.cues.play).not.toHaveBeenCalled();
    });
  });

  it("makes no sound or speech for what is switched off, but still vibrates", () => {
    const quiet = setup(timeline, { ...DEFAULT_SOUND_SETTINGS, intervalSound: false });
    quiet.controller.start();
    quiet.advanceTo(5_000);
    expect(quiet.cues.play).not.toHaveBeenCalled();
    expect(quiet.cues.vibrate).toHaveBeenLastCalledWith("work");
    expect(quiet.voice.say).not.toHaveBeenCalled();
  });

  it("ending an open workout respects the settings too", () => {
    const open = buildTimeline({ ...defaultConfig("stopwatch"), prepareSeconds: 0 });
    const quiet = setup(open, { ...DEFAULT_SOUND_SETTINGS, voice: true, intervalSound: false });
    quiet.controller.start();
    quiet.voice.say.mockClear();
    quiet.cues.play.mockClear();
    quiet.controller.skip();
    // Only the beep before the voice plays, never the switched-off finish tone.
    expect(quiet.cues.play.mock.calls).toEqual([["attention"]]);
    expect(quiet.cues.vibrate).toHaveBeenLastCalledWith("finish");
    expect(quiet.voice.say).toHaveBeenLastCalledWith({ kind: "finish" });
  });
});

describe("a rest after a set (routine training, T10, S3)", () => {
  const restOf90: Timeline = {
    phases: [
      {
        kind: "rest",
        startMs: 0,
        durationMs: 90_000,
        display: "countdown",
        round: 1,
        totalRounds: 1,
        set: 1,
        totalSets: 1,
      },
    ],
    totalMs: 90_000,
  };

  function setupRest(sound: SoundSettings) {
    let now = 1_000;
    const cues = { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() };
    const voice = { unlock: vi.fn(), canSpeak: vi.fn(() => true), say: vi.fn() };
    const screenAwake = { acquire: vi.fn(), release: vi.fn() };
    const controller = createTimerController({
      timeline: restOf90,
      clock: { now: () => now },
      cues,
      voice,
      sound,
      screenAwake,
      ending: "restOver",
    });
    return {
      controller,
      cues,
      voice,
      advanceTo(ms: number) {
        now = 1_000 + ms;
        controller.tick();
      },
    };
  }

  it("ends with the work cue and Rest over, never the workout's finish or Halfway", () => {
    const on = setupRest({ ...DEFAULT_SOUND_SETTINGS, voice: true });
    on.controller.start();
    expect(on.voice.say.mock.calls).toEqual([[{ kind: "phase", phase: "rest" }]]);
    on.advanceTo(45_000);
    on.advanceTo(87_000);
    on.advanceTo(88_000);
    on.advanceTo(89_000);
    on.advanceTo(90_000);
    expect(on.controller.getView().status).toBe("finished");
    expect(on.voice.say.mock.calls.slice(1)).toEqual([
      [{ kind: "count", seconds: 3 }],
      [{ kind: "count", seconds: 2 }],
      [{ kind: "count", seconds: 1 }],
      [{ kind: "restOver" }],
    ]);
    expect(on.cues.play).toHaveBeenLastCalledWith("work");
    expect(on.cues.play).not.toHaveBeenCalledWith("finish");
    expect(on.cues.vibrate).not.toHaveBeenCalledWith("finish");
  });

  it("ends with the work tone after a long gap too, with the voice off", () => {
    const off = setupRest(DEFAULT_SOUND_SETTINGS);
    off.controller.start();
    off.advanceTo(120_000);
    expect(off.controller.getView().status).toBe("finished");
    expect(off.cues.play).toHaveBeenLastCalledWith("work");
    expect(off.cues.play).not.toHaveBeenCalledWith("finish");
  });
});

describe("a timer resumed from what was kept (gym-mode D2, S10)", () => {
  // 5 s to get ready, then 20 s of work and 10 s of rest, twice.
  const kept = {
    status: "running",
    positionMs: 0,
    anchorAt: 1_000,
    skippedMs: 0,
    marks: [],
  } as const;

  function resumeAt(ms: number, initial: Session = kept) {
    let now = 1_000 + ms;
    const cues = { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() };
    const voice = { unlock: vi.fn(), canSpeak: () => true, say: vi.fn() };
    const screenAwake = { acquire: vi.fn(), release: vi.fn() };
    const controller = createTimerController({
      timeline,
      clock: { now: () => now },
      cues,
      voice,
      sound: { ...DEFAULT_SOUND_SETTINGS, voice: true },
      screenAwake,
      initial,
    });
    return {
      controller,
      cues,
      voice,
      screenAwake,
      advanceTo(next: number) {
        now = 1_000 + next;
        controller.tick();
      },
    };
  }

  it("goes on where it should be, with no cue from before, and the later ones", () => {
    // Half a second into the first rest, whose cue nobody heard.
    const t = resumeAt(25_500);
    t.controller.goOn();
    expect(t.controller.getView()).toMatchObject({
      status: "running",
      phaseIndex: 2,
      phaseElapsedMs: 500,
    });
    expect(t.cues.unlock).toHaveBeenCalledOnce();
    expect(t.voice.unlock).toHaveBeenCalledOnce();
    expect(t.screenAwake.acquire).toHaveBeenCalledOnce();
    t.advanceTo(25_600);
    expect(t.cues.play).not.toHaveBeenCalled();
    expect(t.cues.vibrate).not.toHaveBeenCalled();
    expect(t.voice.say).not.toHaveBeenCalled();

    t.advanceTo(35_000);
    expect(t.cues.play).toHaveBeenCalledWith("work");
    expect(t.voice.say).toHaveBeenCalledOnce();
  });

  it("one paused stays so, but the tap already unlocks the sound for Skip", () => {
    const t = resumeAt(900_000, { ...kept, status: "paused", positionMs: 7_000, anchorAt: null });
    t.controller.goOn();
    expect(t.controller.getView()).toMatchObject({ status: "paused", positionMs: 7_000 });
    expect(t.cues.unlock).toHaveBeenCalledOnce();
    expect(t.cues.play).not.toHaveBeenCalled();
    t.controller.skip();
    expect(t.cues.play).toHaveBeenCalledWith("rest");
  });

  it("stays paused where it was, and goes on from there", () => {
    const t = resumeAt(900_000, { ...kept, status: "paused", positionMs: 7_000, anchorAt: null });
    expect(t.controller.getView()).toMatchObject({ status: "paused", positionMs: 7_000 });
    t.advanceTo(950_000);
    expect(t.controller.getView().positionMs).toBe(7_000);
    expect(t.screenAwake.acquire).not.toHaveBeenCalled();
    t.controller.resume();
    t.advanceTo(951_000);
    expect(t.controller.getView()).toMatchObject({ status: "running", positionMs: 8_000 });
    expect(t.cues.play).not.toHaveBeenCalled();
  });

  it("goes again from the start, with its first cues", () => {
    const t = resumeAt(25_500);
    t.controller.goOn();
    t.controller.reset();
    t.controller.start();
    expect(t.controller.getView()).toMatchObject({ status: "running", positionMs: 0, marks: [] });
    t.advanceTo(30_500);
    expect(t.cues.play).toHaveBeenCalledWith("work");
  });
});
