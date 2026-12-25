// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { guessMuscles } from "./dictionary";
import type { MuscleGroupId } from "./muscleGroups";

describe("guessMuscles: common exercises in Spanish and English", () => {
  it.each<[string, MuscleGroupId]>([
    // Chest
    ["Press de banca", "chest"],
    ["Press banca", "chest"],
    ["Bench Press", "chest"],
    ["Press inclinado con mancuernas", "chest"],
    ["Incline bench press", "chest"],
    ["Dumbbell press", "chest"],
    ["Flexiones", "chest"],
    ["Push-ups", "chest"],
    ["Aperturas con mancuernas", "chest"],
    ["Cable fly", "chest"],
    ["Pec deck", "chest"],
    ["Fondos en paralelas", "chest"],
    ["Dips", "triceps"],
    // Shoulders and trapezius
    ["Press militar", "deltoids"],
    ["Overhead press", "deltoids"],
    ["Press de hombros", "deltoids"],
    ["Elevaciones laterales", "deltoids"],
    // A user's name for the rear delt fly on a 45° incline bench (muscle-map L7).
    ["Vuelos posteriores en banco a 45°", "deltoids"],
    ["Vuelo posterior con mancuernas", "deltoids"],
    ["Vuelos laterales", "deltoids"],
    ["Lateral raise", "deltoids"],
    ["Front raise", "deltoids"],
    ["Elevaciones frontales", "deltoids"],
    ["Face pull", "deltoids"],
    ["Pájaros", "deltoids"],
    ["Rear delt fly", "deltoids"],
    ["Encogimientos", "trapezius"],
    ["Shrugs", "trapezius"],
    // Back
    ["Remo con barra", "upperBack"],
    // Hammer is also a brand of machines, and a neutral grip: neither makes a row or a pulldown a curl.
    ["Remo hammer con maquina agarre neutro.", "upperBack"],
    ["Hammer strength row", "upperBack"],
    ["Jalón hammer", "upperBack"],
    ["Barbell row", "upperBack"],
    ["Dominadas", "upperBack"],
    ["Pull-up", "upperBack"],
    ["Chin-ups", "upperBack"],
    ["Jalón al pecho", "upperBack"],
    ["Lat pulldown", "upperBack"],
    ["Peso muerto", "lowerBack"],
    ["Deadlift", "glutes"],
    ["Extensiones lumbares", "lowerBack"],
    ["Back extension", "lowerBack"],
    ["Good morning", "hamstrings"],
    // Legs
    ["Sentadilla", "quadriceps"],
    ["Back squat", "quadriceps"],
    ["Sentadilla frontal", "quadriceps"],
    ["Front squat", "quadriceps"],
    ["Prensa de piernas", "quadriceps"],
    ["Leg press", "quadriceps"],
    ["Zancadas", "quadriceps"],
    ["Estocadas", "quadriceps"],
    ["Walking lunges", "quadriceps"],
    ["Sentadilla búlgara", "quadriceps"],
    ["Bulgarian split squat", "quadriceps"],
    ["Extensión de cuádriceps", "quadriceps"],
    ["Sillón de cuádriceps", "quadriceps"],
    ["Leg extension", "quadriceps"],
    ["Leg curl", "hamstrings"],
    ["Hip thrust", "glutes"],
    ["Puente de glúteo", "glutes"],
    ["Elevación de gemelos", "calves"],
    ["Calf raise", "calves"],
    ["Pantorrillas", "calves"],
    ["Aductores", "adductors"],
    ["Adductor machine", "adductors"],
    ["Tibialis raise", "tibialis"],
    // Arms
    ["Curl de bíceps", "biceps"],
    ["Barbell curl", "biceps"],
    ["Curl martillo", "biceps"],
    ["Hammer curl", "forearms"],
    ["Curl biceps martillo con mancuernas.", "forearms"],
    ["Curl de bíceps hammer", "forearms"],
    ["Martillo con mancuernas", "forearms"],
    ["Press francés", "triceps"],
    ["Skull crusher", "triceps"],
    ["Triceps pushdown", "triceps"],
    ["Polea tríceps", "triceps"],
    ["Extensión de tríceps", "triceps"],
    // Core
    ["Crunch", "abs"],
    ["Abdominales", "abs"],
    ["Plancha", "abs"],
    ["Plank", "abs"],
    ["Russian twist", "obliques"],
    ["Oblicuos", "obliques"],
    // Full body
    ["Power clean", "quadriceps"],
    ["Snatch", "glutes"],
    ["Thrusters", "deltoids"],
    ["Burpees", "chest"],
    ["Kettlebell swing", "glutes"],
  ])("%j works %s as primary", (name, group) => {
    expect(guessMuscles(name)?.primary).toContain(group);
  });
});

describe("guessMuscles: the more specific pattern wins", () => {
  it.each<[string, MuscleGroupId[], MuscleGroupId[]]>([
    ["Curl femoral", ["hamstrings"], []],
    ["Lying leg curl", ["hamstrings"], []],
    ["Press francés", ["triceps"], []],
    ["Press militar", ["deltoids"], ["triceps", "trapezius"]],
    ["Press militar con mancuernas", ["deltoids"], ["triceps", "trapezius"]],
    ["Peso muerto rumano", ["hamstrings", "glutes"], ["lowerBack"]],
    ["Overhead triceps extension", ["triceps"], []],
    ["Reverse pec deck", ["deltoids"], ["upperBack", "trapezius"]],
    ["Remo al mentón", ["deltoids", "trapezius"], []],
    ["Plancha lateral", ["obliques"], ["abs"]],
    // A user's own name for it, and others; a row done with a landmine is still a row.
    ["Landmine rotacion.", ["obliques"], ["abs", "deltoids"]],
    ["Rotación en landmine", ["obliques"], ["abs", "deltoids"]],
    ["Landmine rotations", ["obliques"], ["abs", "deltoids"]],
    ["Landmine twist", ["obliques"], ["abs", "deltoids"]],
    ["Remo landmine", ["upperBack"], ["biceps", "trapezius", "deltoids"]],
    ["Close grip bench press", ["triceps", "chest"], ["deltoids"]],
    ["Curl martillo", ["biceps", "forearms"], []],
  ])("%j", (name, primary, secondary) => {
    expect(guessMuscles(name)).toEqual({ primary, secondary });
  });

  it("does not take leg exercises for the arm or chest ones they share a word with", () => {
    expect(guessMuscles("Curl femoral")?.primary).not.toContain("biceps");
    expect(guessMuscles("Leg press")?.primary).not.toContain("chest");
    expect(guessMuscles("Elevación de talones")?.primary).toEqual(["calves"]);
    expect(guessMuscles("Hip thrust")).not.toEqual(guessMuscles("Thruster"));
  });

  it("matches regardless of case, accents and punctuation", () => {
    expect(guessMuscles("PRESS-FRANCES")).toEqual(guessMuscles("press francés"));
    expect(guessMuscles("  jalon   AL pecho ")).toEqual(guessMuscles("Jalón al pecho"));
  });
});

describe("guessMuscles: unknown names", () => {
  it.each(["Yoga", "Press hammer", "Caminar", "Remolacha", "Rowing", "Crossfit", "", "!!!"])(
    "%j -> undefined",
    (name) => {
      expect(guessMuscles(name)).toBeUndefined();
    },
  );

  it("returns a fresh object each time, so a caller cannot change the dictionary", () => {
    const first = guessMuscles("Sentadilla");
    first?.primary.push("chest");
    expect(guessMuscles("Sentadilla")?.primary).not.toContain("chest");
  });
});
