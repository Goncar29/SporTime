// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { defaultConfig, type WorkoutMode } from "../../workouts/domain/workout";
import {
  finishKept,
  hasEnded,
  keptEnd,
  parseKeptTimer,
  sessionToResume,
  type KeptTimer,
} from "./keptTimer";

/** 10 s to get ready and 8 rounds of 20 s and 10 s: it lasts 240 s. */
const running = (mode: WorkoutMode = "tabata"): KeptTimer => ({
  id: "run-1",
  page: "page-1",
  startedAt: 90_000,
  config: defaultConfig(mode),
  session: {
    status: "running",
    positionMs: 30_000,
    anchorAt: 100_000,
    skippedMs: 0,
    marks: [],
  },
});
const paused: KeptTimer = {
  ...running(),
  session: { ...running().session, status: "paused", anchorAt: null },
};
const reread = (value: unknown) => parseKeptTimer(JSON.parse(JSON.stringify(value)));

describe("the end of a kept timer (gym-mode D3, D4)", () => {
  it("is when what was left of it ran out, not when it is read", () => {
    expect(keptEnd(running())).toBe(100_000 + 210_000);
    expect(hasEnded(running(), 309_999)).toBe(false);
    expect(hasEnded(running(), 310_000)).toBe(true);
    expect(finishKept(running())).toEqual({
      ...running(),
      finishedAt: 310_000,
      session: { ...running().session, status: "finished", positionMs: 240_000, anchorAt: null },
    });
  });

  it("is none while paused or without a limit, however long ago it was", () => {
    expect(keptEnd(paused)).toBeNull();
    expect(hasEnded(paused, 9_000_000_000)).toBe(false);
    expect(keptEnd(running("stopwatch"))).toBeNull();
    expect(hasEnded(running("stopwatch"), 9_000_000_000)).toBe(false);
  });

  it("goes on from the last time known when the clock was set backwards", () => {
    const { session } = running();
    expect(sessionToResume(session, 40_000)).toEqual({ ...session, anchorAt: 40_000 });
    expect(sessionToResume(session, 150_000)).toEqual(session);
    expect(sessionToResume(paused.session, 40_000)).toEqual(paused.session);
  });
});

describe("reading a kept timer back (gym-mode D1)", () => {
  it("reads back whole what was kept: running, paused or finished, with names, skips and marks", () => {
    const named: KeptTimer = {
      ...running(),
      config: { ...defaultConfig("tabata"), roundNames: ["Burpees", "", "Squats"] },
    };
    const marked: KeptTimer = {
      ...running("amrap"),
      session: {
        ...running().session,
        skippedMs: 5_000,
        marks: [{ phaseIndex: 1, phaseElapsedMs: 12_345 }],
      },
    };
    const finished = finishKept(running());
    for (const kept of [running(), paused, named, marked, finished, running("stopwatch")]) {
      expect(reread(kept)).toEqual(kept);
    }
  });

  it.each([
    ["nothing", null],
    ["a list", []],
    ["another thing", { routine: "Push" }],
    ["no id", { ...running(), id: undefined }],
    ["an id that is no document id", { ...running(), id: "a/b" }],
    ["an empty id", { ...running(), id: "" }],
    ["no page", { ...running(), page: 3 }],
    ["no start", { ...running(), startedAt: undefined }],
    ["an unknown mode", { ...running(), config: { ...defaultConfig("tabata"), mode: "x" } }],
    // `parseConfig` alone would clamp or fill these in, and the timer would come back another one.
    ["a setting out of range", { ...running(), config: { ...running().config, rounds: 500 } }],
    ["a missing setting", { ...running(), config: { mode: "tabata" } }],
    [
      "a name cut short",
      { ...running(), config: { ...running().config, roundNames: ["x\u0007"] } },
    ],
    ["no session", { ...running(), session: undefined }],
    ["an idle session", { ...running(), session: { ...paused.session, status: "idle" } }],
    ["running since nowhere", { ...running(), session: { ...running().session, anchorAt: null } }],
    ["paused and running", { ...paused, session: { ...paused.session, anchorAt: 5 } }],
    ["a negative position", { ...running(), session: { ...running().session, positionMs: -1 } }],
    ["a position past the end", { ...paused, session: { ...paused.session, positionMs: 240_001 } }],
    ["a broken position", { ...running(), session: { ...running().session, positionMs: "1" } }],
    [
      "more skipped than run",
      { ...running(), session: { ...running().session, skippedMs: 30_001 } },
    ],
    ["no marks", { ...running(), session: { ...running().session, marks: undefined } }],
    [
      "a mark in no phase",
      {
        ...running(),
        session: { ...running().session, marks: [{ phaseIndex: 99, phaseElapsedMs: 1 }] },
      },
    ],
    [
      "a broken mark",
      {
        ...running(),
        session: { ...running().session, marks: [{ phaseIndex: 0, phaseElapsedMs: -4 }] },
      },
    ],
    ["finished without its time", { ...finishKept(running()), finishedAt: undefined }],
    ["a time of finishing while running", { ...running(), finishedAt: 5 }],
    ["an impossible time", { ...finishKept(running()), finishedAt: 1.5 }],
  ])("drops %s", (_what, raw) => {
    expect(reread(raw)).toBeNull();
  });
});
