// @vitest-environment node
import { expect, it } from "vite-plus/test";
import type { MuscleCorrection } from "./corrections";
import { guessMuscles } from "./dictionary";
import { muscleResolver } from "./resolveMuscles";

const BENCH: MuscleCorrection = { key: "press banca", primary: ["deltoids"], secondary: ["abs"] };

it("uses the correction instead of the guess, whole, for every spelling of the name (D9)", () => {
  const resolve = muscleResolver([BENCH]);
  for (const name of ["Press banca", "PRESS  BANCA", "Préss-banca"]) {
    expect(resolve(name)).toEqual({ primary: ["deltoids"], secondary: ["abs"], corrected: true });
  }
});

it("gives muscles to an exercise the dictionary does not know", () => {
  const juggling: MuscleCorrection = { key: "malabares", primary: ["forearms"], secondary: [] };
  expect(muscleResolver([juggling])("Malabares")).toEqual({
    primary: ["forearms"],
    secondary: [],
    corrected: true,
  });
});

it("guesses when there is no correction for that very name", () => {
  const resolve = muscleResolver([BENCH]);
  // Another name for the same exercise is another key (L8).
  expect(resolve("Press de banca")).toEqual({
    ...guessMuscles("Press de banca"),
    corrected: false,
  });
  expect(muscleResolver([])("Press banca")).toEqual({
    ...guessMuscles("Press banca"),
    corrected: false,
  });
  expect(resolve("Malabares")).toBeUndefined();
  expect(resolve("!!!")).toBeUndefined();
});

it("lets a correction win because it exists, not because it names muscles", () => {
  expect(muscleResolver([{ ...BENCH, primary: [], secondary: [] }])("Press banca")).toEqual({
    primary: [],
    secondary: [],
    corrected: true,
  });
});
