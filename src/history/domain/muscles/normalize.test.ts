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
    ["Curl PINGÜINO", "curl pinguino"],
    ["Elevação lateral à máquina", "elevacao lateral a maquina"],
    ["Ệ ǭ Ẅ İ", "e o w i"],
    ["Sentadilla 3️⃣ ❤️", "sentadilla 3"],
    ["\u0301 \ufe0f", ""],
  ])("%j -> %j", (name, expected) => {
    expect(muscleKey(name)).toBe(expected);
  });

  it("gives names of Latin letters the key they had when every mark was removed (D12 g)", () => {
    const before = (name: string) =>
      name
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
    const latin: string[] = [];
    for (let code = 0; code <= 0xffff; code += 1) {
      const letter = String.fromCharCode(code);
      if (/\p{Script=Latin}|\p{N}|\p{P}|\p{S}/u.test(letter)) latin.push(letter);
    }
    expect(latin.length).toBeGreaterThan(5000);
    for (const letter of latin) {
      for (const name of [letter, `a${letter}b`, `${letter}\u0301\u0323 x`]) {
        expect(muscleKey(name), JSON.stringify(name)).toBe(before(name));
      }
    }
  });

  it.each([
    ["Japanese voiced sounds", "バックスクワット", "ハックスクワット"],
    ["Hindi vowel signs", "कि", "का"],
    ["a Hindi vowel sign and none", "की", "क"],
    ["Thai vowel signs", "ปิด", "ปีด"],
    ["Thai tones", "ไม่", "ไม้"],
    ["Cyrillic letters", "йод", "иод"],
  ])("keeps apart names that differ only in %s (D12 g)", (_what, one, other) => {
    expect(muscleKey(one)).not.toBe(muscleKey(other));
  });

  it("gives a name the same key however its letters were composed, and a key its own (D12 g)", () => {
    for (const name of [
      "Extensión de cuádriceps",
      "Curl de muñeca",
      "バックスクワット",
      "ベンチプレス 3x10",
      "क़ैंची स्क्वाट",
      "ท่าสควอทน้ำหนัก",
      "스쿼트",
      "Άρση θανάτου",
      "Приседания йога",
      "Press バー",
    ]) {
      const key = muscleKey(name.normalize("NFC"));
      expect(key).not.toBe("");
      expect(muscleKey(name.normalize("NFD")), name).toBe(key);
      expect(muscleKey(key), name).toBe(key);
      expect(muscleKey(name.toUpperCase()), name).toBe(key);
    }
    expect(muscleKey("Press バー!")).toBe("press バー".normalize("NFD"));
  });

  it("ignores how a letter of any script is drawn: a variation selector after it (D12 g)", () => {
    for (const name of ["バ", "가", "ब"]) expect(muscleKey(`${name}\uFE0E`)).toBe(muscleKey(name));
  });
});
