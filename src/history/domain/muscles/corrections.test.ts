// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import {
  INVALID_MUSCLE_CORRECTION,
  parseStoredMuscleCorrection,
  storableMuscleCorrection,
  type MuscleCorrection,
} from "./corrections";
import { MUSCLE_GROUPS } from "./muscleGroups";
import { muscleKey } from "./normalize";

const KEY = "press banca";

describe("parseStoredMuscleCorrection (muscle-map D8)", () => {
  it("reads a stored correction under its key, with nothing else the document holds", () => {
    expect(
      parseStoredMuscleCorrection(KEY, {
        primary: ["chest"],
        secondary: ["triceps", "deltoids"],
        updatedAt: {},
        note: "x",
      }),
    ).toEqual({ key: KEY, primary: ["chest"], secondary: ["triceps", "deltoids"] });
  });

  it("drops the groups it does not know and keeps the rest", () => {
    expect(
      parseStoredMuscleCorrection(KEY, {
        primary: ["neck", "chest", 7, null],
        secondary: [["triceps"], "triceps", "Chest"],
      }),
    ).toEqual({ key: KEY, primary: ["chest"], secondary: ["triceps"] });
  });

  it("keeps a group in both lists as primary only, and a repeated one once", () => {
    expect(
      parseStoredMuscleCorrection(KEY, {
        primary: ["chest", "chest"],
        secondary: ["chest", "triceps", "triceps"],
      }),
    ).toEqual({ key: KEY, primary: ["chest"], secondary: ["triceps"] });
  });

  it("reads a missing or broken list as empty", () => {
    expect(parseStoredMuscleCorrection(KEY, { primary: ["chest"] })).toEqual({
      key: KEY,
      primary: ["chest"],
      secondary: [],
    });
    expect(parseStoredMuscleCorrection(KEY, { primary: "chest", secondary: ["abs"] })).toEqual({
      key: KEY,
      primary: [],
      secondary: ["abs"],
    });
  });

  it.each([
    ["both lists empty", { primary: [], secondary: [] }],
    ["only unknown groups", { primary: ["neck"], secondary: ["head"] }],
    ["no lists", {}],
    ["null", null],
    ["text", "chest"],
    ["a list", ["chest"]],
    ["undefined", undefined],
  ])("counts as no correction when no known muscle is left: %s", (_what, data) => {
    expect(parseStoredMuscleCorrection(KEY, data)).toBeUndefined();
  });
});

describe("storableMuscleCorrection (muscle-map D8)", () => {
  it("returns the correction's own fields only, in the order given", () => {
    const given = {
      key: KEY,
      primary: ["triceps", "chest"],
      secondary: ["deltoids"],
      note: "x",
    } as MuscleCorrection;
    expect(storableMuscleCorrection(given)).toEqual({
      key: KEY,
      primary: ["triceps", "chest"],
      secondary: ["deltoids"],
    });
  });

  it("accepts primary only, secondary only and all sixteen groups", () => {
    for (const correction of [
      { key: KEY, primary: ["chest"], secondary: [] },
      { key: KEY, primary: [], secondary: ["chest"] },
      { key: KEY, primary: [...MUSCLE_GROUPS], secondary: [] },
    ] as MuscleCorrection[]) {
      expect(storableMuscleCorrection(correction)).toEqual(correction);
    }
  });

  it("accepts the key of any name, however its letters are written", () => {
    for (const name of ["Jalón al pecho", "벤치 프레스", "ΚΑΘΙΣΜΑΤΑ", "İtme", "Жим лёжа", "5x5"]) {
      const correction: MuscleCorrection = {
        key: muscleKey(name),
        primary: ["chest"],
        secondary: [],
      };
      expect(storableMuscleCorrection(correction)).toEqual(correction);
    }
  });

  it.each<[string, unknown]>([
    ["an empty key", { key: "", primary: ["chest"], secondary: [] }],
    ["a name instead of its key", { key: "Press Banca", primary: ["chest"], secondary: [] }],
    ["a key with an accent", { key: "jalón", primary: ["chest"], secondary: [] }],
    ["a key with a slash", { key: "press/banca", primary: ["chest"], secondary: [] }],
    ["a key that is not text", { key: 7, primary: ["chest"], secondary: [] }],
    ["no muscle at all", { key: KEY, primary: [], secondary: [] }],
    ["a repeated primary group", { key: KEY, primary: ["chest", "chest"], secondary: [] }],
    ["a repeated secondary group", { key: KEY, primary: [], secondary: ["abs", "abs"] }],
    ["a group in both lists", { key: KEY, primary: ["chest"], secondary: ["chest"] }],
    ["an unknown primary group", { key: KEY, primary: ["chest", "neck"], secondary: [] }],
    ["an unknown secondary group", { key: KEY, primary: ["chest"], secondary: ["neck"] }],
    ["a missing secondary list", { key: KEY, primary: ["chest"] }],
    ["a missing primary list", { key: KEY, secondary: ["chest"] }],
    ["no list at all", { key: KEY }],
  ])("refuses %s", (_what, correction) => {
    expect(() => storableMuscleCorrection(correction as MuscleCorrection)).toThrow(
      INVALID_MUSCLE_CORRECTION,
    );
  });
});
