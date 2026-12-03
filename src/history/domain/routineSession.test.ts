// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import {
  SESSION_LIMITS,
  parseRoutineSession,
  toStoredRoutineSession,
  type RoutineSessionDraft,
} from "./routineSession";
import { isRoutineSession, parseHistoryEntry } from "./historyEntry";

const draft: RoutineSessionDraft = {
  routine: "Día A",
  exercises: [
    {
      name: "Press banca",
      sets: [
        { reps: 10, weight: 60, weightUnit: "kg" },
        { reps: 8, weight: 62.5, weightUnit: "kg" },
      ],
    },
    { sets: [{ reps: 12 }, { weight: 20, weightUnit: "lb" }, {}] },
  ],
  finishedAt: 1_000,
  activeMs: 1_800_000,
};

const stored = {
  routine: "Día A",
  exercises: "Press banca\t10x60kg 8x62.5kg\n\t12 x20lb -",
  finishedAt: 1_000,
  activeMs: 1_800_000,
};

describe("toStoredRoutineSession", () => {
  it("writes an exercise per line: name, a tab, then its sets separated by spaces", () => {
    expect(toStoredRoutineSession(draft)).toEqual(stored);
  });

  it("drops exercises without sets and keeps the limits", () => {
    const many: RoutineSessionDraft = {
      ...draft,
      exercises: [
        { name: "Nada", sets: [] },
        ...Array.from({ length: SESSION_LIMITS.exercises + 5 }, () => ({
          name: "Sentadilla",
          sets: Array.from({ length: SESSION_LIMITS.setsPerExercise + 3 }, () => ({ reps: 5 })),
        })),
      ],
    };
    const lines = toStoredRoutineSession(many).exercises.split("\n");
    expect(lines).toHaveLength(SESSION_LIMITS.exercises);
    expect(lines[0]).toBe(
      `Sentadilla\t${Array(SESSION_LIMITS.setsPerExercise).fill("5").join(" ")}`,
    );
  });
});

describe("parseRoutineSession", () => {
  it("reads the stored form back", () => {
    expect(parseRoutineSession("s1", stored)).toEqual({ id: "s1", ...draft });
  });

  it("reads the app's own form, as a device keeps it before it is sent", () => {
    expect(parseRoutineSession("s1", draft)).toEqual({ id: "s1", ...draft });
  });

  it("skips lines it cannot read and refuses a session left with none", () => {
    expect(
      parseRoutineSession("s1", { ...stored, exercises: "Remo\t10x40kg\nmal\nPeso\tx2000kg" })
        ?.exercises,
    ).toEqual([{ name: "Remo", sets: [{ reps: 10, weight: 40, weightUnit: "kg" }] }]);
    expect(parseRoutineSession("s1", { ...stored, exercises: "mal" })).toBeNull();
  });

  it("refuses a session without a name, date or duration it can show", () => {
    expect(parseRoutineSession("s1", { ...stored, routine: "  " })).toBeNull();
    expect(parseRoutineSession("s1", { ...stored, finishedAt: "x" })).toBeNull();
    expect(parseRoutineSession("s1", { ...stored, activeMs: -1 })).toBeNull();
    expect(parseRoutineSession("s1", null)).toBeNull();
  });
});

describe("history entries", () => {
  it("reads a routine session from the history and tells it apart from a timer session", () => {
    const entry = parseHistoryEntry("s1", stored);
    expect(entry).toEqual({ id: "s1", ...draft });
    expect(entry && isRoutineSession(entry)).toBe(true);
  });
});

describe("limits shared with the rules", () => {
  it("writes weights 1000, 0 and 62.5 and reps 1 and 999 so they read back the same", () => {
    const limits: RoutineSessionDraft = {
      ...draft,
      exercises: [
        {
          name: "P",
          sets: [
            { reps: 1, weight: 1000, weightUnit: "kg" },
            { reps: 999, weight: 0, weightUnit: "lb" },
            { weight: 62.5, weightUnit: "kg" },
            {},
          ],
        },
      ],
    };
    const written = toStoredRoutineSession(limits);
    expect(written.exercises).toBe("P\t1x1000kg 999x0lb x62.5kg -");
    expect(parseRoutineSession("i", written)).toEqual({ id: "i", ...limits });
  });

  it("never writes a name the rules refuse: control characters become spaces, too long is dropped", () => {
    const line = (name: string) =>
      toStoredRoutineSession({ ...draft, exercises: [{ name, sets: [{ reps: 1 }] }] }).exercises;
    expect(line("Re\tmo\u0085")).toBe("Re mo\t1");
    expect(line("😀".repeat(21))).toBe("\t1");
  });
});
