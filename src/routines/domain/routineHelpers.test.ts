// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { ROUTINE_LIMITS, normalizeRoutineName, type Routine } from "./routine";
import { duplicateRoutine, exerciseNameSuggestions } from "./routineHelpers";

const routine = (id: string, names: (string | undefined)[][]): Routine => ({
  id,
  name: id,
  createdAt: 1,
  stages: names.map((stage) => ({
    exercises: stage.map((name) => (name === undefined ? { repsMin: 8 } : { name })),
  })),
});

describe("exercise name suggestions (T5, S7)", () => {
  it("lists every exercise name once, alphabetically", () => {
    expect(
      exerciseNameSuggestions(
        [
          routine("b", [
            ["Squat", "Bench press"],
            [undefined, "Deadlift"],
          ]),
          routine("a", [["Row", "Squat"]]),
        ],
        "en",
      ),
    ).toEqual(["Bench press", "Deadlift", "Row", "Squat"]);
  });

  it("tells names apart without case or extra spaces, keeping the newest routine's spelling", () => {
    // Routines come newest first, as the library lists them.
    expect(
      exerciseNameSuggestions(
        [routine("new", [["Press banca"]]), routine("old", [["press  BANCA", "Remo"]])],
        "es",
      ),
    ).toEqual(["Press banca", "Remo"]);
  });

  it("sorts with the language's own order", () => {
    expect(
      exerciseNameSuggestions([routine("r", [["Zancadas", "Ábdominales", "Burpees"]])], "es"),
    ).toEqual(["Ábdominales", "Burpees", "Zancadas"]);
  });

  it("keeps at most the 200 newest names", () => {
    const names = Array.from(
      { length: 205 },
      (_, index) => `Exercise ${String(index).padStart(3, "0")}`,
    );
    // The first routine is the newest: the last five names, in the oldest one, are left out.
    const suggestions = exerciseNameSuggestions(
      [routine("new", [names.slice(0, 200)]), routine("old", [names.slice(200)])],
      "en",
    );
    expect(suggestions).toHaveLength(200);
    expect(suggestions).not.toContain("Exercise 200");
    expect(suggestions.at(-1)).toBe("Exercise 199");
  });

  it("suggests nothing without routines or names", () => {
    expect(exerciseNameSuggestions([], "en")).toEqual([]);
    expect(exerciseNameSuggestions([routine("r", [[undefined]])], "en")).toEqual([]);
  });
});

describe("duplicating a routine (T6, S8)", () => {
  const push: Routine = {
    id: "push",
    name: "Push",
    notes: "Warm up",
    createdAt: 1_000,
    stages: [
      {
        name: "Main",
        exercises: [{ name: "Bench press", repsMin: 8, weight: 60, weightUnit: "kg" }],
      },
    ],
  };

  it("names the copy with the suffix and keeps the notes, stages and exercises", () => {
    expect(duplicateRoutine(push, "(copy)")).toEqual({
      name: "Push (copy)",
      notes: "Warm up",
      stages: [
        {
          name: "Main",
          exercises: [{ name: "Bench press", repsMin: 8, weight: 60, weightUnit: "kg" }],
        },
      ],
    });
  });

  it("keeps the groups of the copied routine (feature 7, S2)", () => {
    const groups = [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 90 }];
    const copy = duplicateRoutine({ ...push, groups }, "(copy)");
    expect(copy.groups).toEqual(groups);
    copy.groups![0]!.rounds = 5;
    expect(groups[0]!.rounds).toBe(3);
    expect(duplicateRoutine(push, "(copy)")).not.toHaveProperty("groups");
  });

  it("is a new routine of one's own: no id, creation time or sender", () => {
    const copy = duplicateRoutine(
      { ...push, receivedFrom: { uid: "ana", name: "Ana", email: "ana@example.com" } },
      "(copia)",
    );
    expect(copy).not.toHaveProperty("id");
    expect(copy).not.toHaveProperty("createdAt");
    expect(copy).not.toHaveProperty("receivedFrom");
    expect(copy.name).toBe("Push (copia)");
  });

  it("copies the stages, so changing the copy leaves the original as it was", () => {
    const copy = duplicateRoutine(push, "(copy)");
    copy.stages[0]!.exercises[0]!.name = "Dips";
    copy.stages[0]!.exercises.push({ name: "Fly" });
    expect(push.stages).toEqual([
      {
        name: "Main",
        exercises: [{ name: "Bench press", repsMin: 8, weight: 60, weightUnit: "kg" }],
      },
    ]);
  });

  it("shortens a long name so the copy fits the routine name limit", () => {
    const long = "A".repeat(ROUTINE_LIMITS.nameLength);
    const copy = duplicateRoutine({ ...push, name: long }, "(copy)");
    expect(copy.name).toBe(`${"A".repeat(ROUTINE_LIMITS.nameLength - 7)} (copy)`);
    expect(copy.name).toHaveLength(ROUTINE_LIMITS.nameLength);
    expect(normalizeRoutineName(copy.name)).toBe(copy.name);
  });

  it("counts UTF-16 units and never splits an emoji, nor leaves a space before the suffix", () => {
    // 32 units, then an emoji of two: cutting at 33 would split it.
    const emoji = duplicateRoutine({ ...push, name: `${"B".repeat(32)}💪 legs` }, "(copy)");
    expect(emoji.name).toBe(`${"B".repeat(32)} (copy)`);
    expect(normalizeRoutineName(emoji.name)).toBe(emoji.name);

    const spaced = duplicateRoutine({ ...push, name: `${"C".repeat(32)} day after` }, "(copy)");
    expect(spaced.name).toBe(`${"C".repeat(32)} (copy)`);
  });
});
