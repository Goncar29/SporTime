// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import {
  SESSION_LIMITS,
  parseLoggedReps,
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

describe("editedAt (history-session-edit T1, S7, D3)", () => {
  const edited: RoutineSessionDraft = { ...draft, editedAt: 5_000 };

  it("is stored and read back when a session was edited", () => {
    const written = toStoredRoutineSession(edited);
    expect(written).toEqual({ ...stored, editedAt: 5_000 });
    expect(parseRoutineSession("s1", written)).toEqual({ id: "s1", ...edited });
    expect(parseRoutineSession("s1", edited)).toEqual({ id: "s1", ...edited });
  });

  it("is left out of a session never edited, exactly as before", () => {
    expect(toStoredRoutineSession(draft)).not.toHaveProperty("editedAt");
    expect(parseRoutineSession("s1", stored)).not.toHaveProperty("editedAt");
  });

  it("is dropped when it is not a time the rules accept: before finishing, or not a timestamp", () => {
    for (const editedAt of [999, -1, 1.5, "5000", null]) {
      const raw = { ...stored, editedAt };
      expect(parseRoutineSession("s1", raw)).toEqual({ id: "s1", ...draft });
      expect(toStoredRoutineSession({ ...draft, editedAt } as RoutineSessionDraft)).toEqual(stored);
    }
    expect(toStoredRoutineSession({ ...draft, editedAt: draft.finishedAt })).toEqual({
      ...stored,
      editedAt: draft.finishedAt,
    });
  });
});

describe("parseLoggedReps", () => {
  it("reads one whole number from 1 to 999, trimmed", () => {
    expect(parseLoggedReps("1")).toBe(1);
    expect(parseLoggedReps(" 12 ")).toBe(12);
    expect(parseLoggedReps("999")).toBe(999);
    expect(parseLoggedReps("0010")).toBe(10);
  });

  it("is undefined when empty and null when invalid", () => {
    expect(parseLoggedReps("")).toBeUndefined();
    expect(parseLoggedReps("   ")).toBeUndefined();
    for (const text of ["0", "1000", "8-10", "1.5", "-3", "abc", "12345"]) {
      expect(parseLoggedReps(text)).toBeNull();
    }
  });
});
