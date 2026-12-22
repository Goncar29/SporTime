// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { MESSAGES } from "../i18n/messages";
import { HELP_TOPICS } from "./domain/helpTopic";

describe.each(["en", "es"] as const)("the %s help catalogue (D1)", (language) => {
  const t = MESSAGES[language];

  it("gives every topic a title, a one-line summary, steps and an example", () => {
    for (const topic of HELP_TOPICS) {
      const help = t.help.topics[topic];
      expect(help.title).not.toBe("");
      expect(help.summary).not.toBe("");
      expect(help.summary).not.toContain("\n");
      expect(help.example).not.toBe("");
      expect(help.example).not.toContain("\n");
      expect(help.steps.length).toBeGreaterThanOrEqual(3);
      for (const step of help.steps) expect(step).not.toBe("");
      expect(t.help.tips[topic]).not.toBe("");
    }
  });

  it("names the supersets controls exactly as the routine editor shows them", () => {
    const text = t.help.topics.supersets.steps.join(" ");
    for (const label of [t.groupWithNext, t.groupRounds, t.groupRest, t.ungroup])
      expect(text).toContain(label);
    expect(text).toContain("↑");
    expect(text).toContain("↓");
    expect(text).toContain("A1");
    expect(text).toContain("A2");
    expect(text).toContain("1");
    expect(text).toContain("20");
    expect(text).toContain("15");
  });

  it("names the muscle map's unassigned list exactly as the session detail shows it", () => {
    const text = t.help.topics.muscleMap.steps.join(" ");
    expect(text).toContain(t.musclesUnassigned.replace(/:$/, ""));
  });

  it("titles each topic as its feature is named in the app", () => {
    expect(t.help.topics.muscleMap.title).not.toBe(t.musclesWorked);
  });
});

it("says the help in English", () => {
  const { help } = MESSAGES.en;
  expect(help.open("Supersets and circuits")).toBe("Help: Supersets and circuits");
  expect(help.close).toBe("Close");
  expect(help.dismissTip).toBe("Dismiss tip");
  expect(help.exampleLabel).toBe("Example:");
  expect(help.topics.supersets.title).toBe("Supersets and circuits");
  expect(help.topics.muscleMap.title).toBe("Muscle map");
});

it("says the help in Spanish, with tú like the rest of the app", () => {
  const { help } = MESSAGES.es;
  expect(help.open("Mapa muscular")).toBe("Ayuda: Mapa muscular");
  expect(help.close).toBe("Cerrar");
  expect(help.dismissTip).toBe("Cerrar sugerencia");
  expect(help.exampleLabel).toBe("Ejemplo:");
  expect(help.topics.supersets.title).toBe("Superseries y circuitos");
  expect(help.topics.muscleMap.title).toBe("Mapa muscular");
  expect(help.tips.muscleMap).toBe("Toca un músculo para ver qué ejercicios lo trabajaron.");

  const supersets = help.topics.supersets;
  const all = [supersets.summary, ...supersets.steps, supersets.example].join(" ");
  // What it is: 2 in a row with no rest is a superset, 3 to 15 a circuit, rest after each round.
  expect(supersets.summary).toMatch(/superserie/);
  expect(supersets.summary).toMatch(/circuito/);
  expect(supersets.summary).toMatch(/sin descanso/);
  expect(all).toMatch(/de 3 a 15/);
  expect(all).toMatch(/de 1 a 20/);
  expect(supersets.example).toMatch(/Press banca/);
  expect(supersets.example).toMatch(/Remo/);
  expect(supersets.example).toMatch(/4 vueltas/);
  expect(supersets.example).toMatch(/90 s/);

  const muscleMap = help.topics.muscleMap;
  const map = [muscleMap.summary, ...muscleMap.steps, muscleMap.example].join(" ");
  expect(map).toMatch(/rojo/);
  expect(map).toMatch(/secundarios cuentan media/);
  expect(map).toMatch(/Toca un músculo/);
  expect(map).toMatch(/no reconoció/);
  // The app speaks with tú, never vos.
  expect(`${all} ${map} ${help.tips.supersets}`).not.toMatch(/\b(Tocá|Usá|Elegí|Ordená|Poné)\b/);
});
