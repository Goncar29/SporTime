// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { MUSCLE_GROUPS } from "./muscleGroups";
import { muscleKey } from "./normalize";

describe("MUSCLE_GROUPS", () => {
  it("lists the sixteen groups of D2 once each, in order", () => {
    expect(MUSCLE_GROUPS).toEqual([
      "chest",
      "deltoids",
      "biceps",
      "triceps",
      "forearms",
      "abs",
      "obliques",
      "trapezius",
      "upperBack",
      "lowerBack",
      "glutes",
      "quadriceps",
      "hamstrings",
      "adductors",
      "calves",
      "tibialis",
    ]);
  });
});

describe("muscleKey", () => {
  it.each([
    ["Press de Banca", "press de banca"],
    ["PRESS FRANCÉS", "press frances"],
    ["Jalón al pecho", "jalon al pecho"],
    ["Pájaros", "pajaros"],
    ["Curl de muñeca", "curl de muneca"],
    ["Extensión de cuádriceps", "extension de cuadriceps"],
    ["Pull-up", "pull up"],
    ["face_pull", "face pull"],
    ["  Elevaciones   LATERALES—(mancuerna)!! ", "elevaciones laterales mancuerna"],
    ["Press banca 3x10", "press banca 3x10"],
    ["Remo\tcon\nbarra", "remo con barra"],
    ["!!!", ""],
    ["", ""],
  ])("%j -> %j", (name, expected) => {
    expect(muscleKey(name)).toBe(expected);
  });
});
