// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { MESSAGES } from "../i18n/messages";
import { HELP_TOPICS } from "./domain/helpTopic";

/** Every string the app shows, from the messages, the help itself left out. */
function shownTexts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(shownTexts);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(shownTexts);
  return [];
}

describe.each(["en", "es"] as const)("the %s help catalogue (D1)", (language) => {
  const t = MESSAGES[language];

  it("gives every topic a title, a one-line summary, up to 6 steps and an example", () => {
    for (const topic of HELP_TOPICS) {
      const help = t.help.topics[topic];
      expect(help.title.trim()).not.toBe("");
      expect(help.summary.trim()).not.toBe("");
      expect(help.summary).not.toContain("\n");
      expect(help.example.trim()).not.toBe("");
      expect(help.example).not.toContain("\n");
      expect(help.steps.length).toBeGreaterThanOrEqual(3);
      expect(help.steps.length).toBeLessThanOrEqual(6);
      for (const step of help.steps) expect(step.trim()).not.toBe("");
    }
  });

  it("gives a tip only to the topics that show one (D3)", () => {
    expect(Object.keys(t.help.tips).sort()).toEqual(["muscleMap", "supersets"]);
    for (const tip of Object.values(t.help.tips)) expect(tip.trim()).not.toBe("");
  });

  it("quotes only labels the app really shows", () => {
    const { help, ...rest } = t;
    // What the app builds from a value, as the help quotes it.
    const built = [
      t.weeklyStreak(2),
      t.perSide("25 + 15"),
      t.lastValue("70 kg"),
      t.applyLoad(""),
      t.recordToBeat(""),
      t.lastTime(""),
      t.newRecord(""),
      // A screen's name, though it is among the help's own texts.
      t.help.guide,
    ];
    const texts = [...shownTexts(rest), ...built];
    const quote = language === "es" ? /«([^«»]+)»/g : /“([^“”]+)”/g;
    for (const topic of HELP_TOPICS) {
      const { title, summary, steps, example } = help.topics[topic];
      for (const [, label] of [summary, ...steps, example].join(" ").matchAll(quote)) {
        expect(
          texts.some((text) => text.includes(label!.trim())),
          `${topic}: ${label}`,
        ).toBe(true);
      }
      expect(title).not.toMatch(quote);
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

  it("tells that a closed app does not lose the timer or the rest, as the app says it (gym-mode S4, S6)", () => {
    const quoted = (label: string) => (language === "es" ? `«${label}»` : `“${label}”`);
    const timers = t.help.topics.timers.steps.join(" ");
    const training = t.help.topics.training.steps.join(" ");
    for (const label of [t.resume, t.discard]) {
      expect(timers).toContain(quoted(label));
      expect(training).toContain(quoted(label));
    }
    expect(timers).toMatch(language === "es" ? /si ya terminó/ : /if it already finished/);
    expect(training).toMatch(language === "es" ? /el descanso sigue/ : /the rest goes on/);
  });

  it("tells how the gym mode locks, unlocks and is turned off, what it cannot block and what it spends (gym-mode D7)", () => {
    const { summary, steps } = t.help.topics.gymMode;
    const text = steps.join(" ");
    const quoted = (label: string) => (language === "es" ? `«${label}»` : `“${label}”`);
    const { enter, turnOff, lock, unlock } = t.gymMode;
    for (const label of [enter, turnOff, lock, unlock, t.resume])
      expect(text).toContain(quoted(label));
    const told =
      language === "es"
        ? [
            /1 segundo/,
            /teclado/,
            /lector de pantalla/,
            /No puede bloquear los botones ni los gestos/,
            /batería/,
          ]
        : [
            /1 second/,
            /keyboard/,
            /screen reader/,
            /can't block the phone's own buttons/,
            /battery/,
          ];
    for (const part of told) expect(text).toMatch(part);
    // The screen stays on between sets too (S9).
    expect(text).toMatch(language === "es" ? /todo un entrenamiento/ : /whole training/);
    expect(summary).toMatch(language === "es" ? /casi negra/ : /almost black/);
  });

  it("names the feedback's controls, tells what it carries and leaves out, and what to do with no email app (feedback D5)", () => {
    const text = t.help.topics.feedback.steps.join(" ");
    const quoted = (label: string) => (language === "es" ? `«${label}»` : `“${label}”`);
    for (const label of [t.settings, t.help.guide, t.feedback.send, t.feedback.openEmail, t.copy])
      expect(text).toContain(quoted(label));
    expect(text).toMatch(
      language === "es"
        ? /la versión de la app, tu navegador y sistema, tu pantalla, tu idioma y si la app está instalada\. Puedes borrar esos datos\. No se agrega nada de tu cuenta ni de tus entrenamientos/
        : /the app's version, your browser and system, your screen, your language and whether the app is installed\. You can delete those details\. Nothing about your account or your workouts/,
    );
  });

  it("names the muscle map's unassigned list exactly as the session detail shows it", () => {
    const text = t.help.topics.muscleMap.steps.join(" ");
    expect(text).toContain(t.musclesUnassigned.replace(/:$/, ""));
  });

  it("names the controls that correct an exercise's muscles exactly as they are shown (muscle-map D11)", () => {
    const text = t.help.topics.muscleMap.steps.join(" ");
    const quoted = (label: string) => (language === "es" ? `«${label}»` : `“${label}”`);
    expect(text).toContain("✎");
    for (const label of [
      t.musclesReview,
      t.muscleRoles.primary,
      t.muscleRoles.secondary,
      t.muscleRoleNone,
      t.musclesSave,
      t.musclesUseDetected,
    ])
      expect(text).toContain(quoted(label));
  });

  it("names My exercises' own controls exactly as they are shown (muscle-map D13)", () => {
    const { title, steps } = t.help.topics.myExercises;
    const text = steps.join(" ");
    const quoted = (label: string) => (language === "es" ? `«${label}»` : `“${label}”`);
    expect(title).toBe(t.myExercises);
    expect(text).toContain("✎");
    for (const label of [
      t.profile,
      t.myExercises,
      t.onlyNotRecognised,
      t.musclesAutomatic,
      t.musclesYours,
      t.musclesSave,
    ])
      expect(text).toContain(quoted(label));
  });

  it("tells of the muscles under each name in the routine editor (muscle-map D13)", () => {
    const { routines, myExercises } = t.help.topics;
    expect(routines.steps.some((step) => step.includes("✎"))).toBe(true);
    const editor = language === "es" ? "editor de una rutina" : "routine editor";
    expect(myExercises.steps.some((step) => step.includes(editor))).toBe(true);
  });

  it("tells what the next weight looks at, that nothing changes by itself, and how to edit the step (next-weight T3)", () => {
    const { nextWeight, training, myExercises } = t.help.topics;
    const steps = nextWeight.steps.join(" ");
    const quoted = (label: string) => (language === "es" ? `«${label}»` : `“${label}”`);
    for (const label of [t.profile, t.myExercises, t.musclesSave, t.useDefaultWeightStep])
      expect(steps).toContain(quoted(label));
    const told =
      language === "es"
        ? [/más pesadas/, /hoy/, /2,5 kg/, /5 lb/, /incremento de peso/, /mancuerna/]
        : [/heaviest/, /today/, /2\.5 kg/, /5 lb/, /weight step/, /dumbbell/];
    for (const part of told) expect(steps).toMatch(part);
    const nothing = language === "es" ? /[Nn]ada cambia/ : /[Nn]othing changes/;
    expect(`${nextWeight.summary} ${steps}`).toMatch(nothing);
    // The screens it shows on say so in their own help.
    expect(training.steps.join(" ")).toMatch(language === "es" ? /más peso/ : /more weight/);
    expect(myExercises.steps.join(" ")).toMatch(
      language === "es" ? /incremento de peso/ : /weight step/,
    );
  });

  it("explains the three measures of the Progress chart: that the 1RM is an estimate, and that warm-ups add to the volume (progress-over-time D8)", () => {
    const { summary, steps } = t.help.topics.progress;
    const quoted = (label: string) => (language === "es" ? `«${label}»` : `“${label}”`);
    for (const label of Object.values(t.progressMeasures))
      expect(steps.join(" ")).toContain(quoted(label));
    const step = (measure: "oneRepMax" | "volume") =>
      steps.find((text) => text.startsWith(quoted(t.progressMeasures[measure])));
    expect(step("oneRepMax")).toMatch(
      language === "es" ? /es una estimación/ : /it is an estimate/,
    );
    expect(step("volume")).toMatch(/1800 kg/);
    expect(step("volume")).toMatch(language === "es" ? /calentamiento/ : /warm-up/);
    // The summary is What's new's text, so it names what was added.
    for (const measure of ["oneRepMax", "volume"] as const)
      expect(summary.toLowerCase()).toContain(t.progressMeasures[measure].toLowerCase());
  });

  it("explains the muscles by week in the topic of Progress, whose summary is What's new's text (weekly-muscles D9)", () => {
    const { summary, steps } = t.help.topics.progress;
    const quoted = (label: string) => (language === "es" ? `«${label}»` : `“${label}”`);
    const step = steps.find((text) => text.includes(quoted(t.muscleWeek.title)))!;
    const told =
      language === "es"
        ? [/lunes a domingo/, /semana anterior/, /media/, /Toca un músculo/, /‹/, /›/]
        : [/Monday to Sunday/, /week before/, /half/, /Tap a muscle/, /‹/, /›/];
    for (const part of told) expect(step).toMatch(part);
    expect(summary).toMatch(language === "es" ? /series.+músculo.+semana/ : /sets.+muscle.+week/);
  });

  it("titles each topic as its feature is named in the app", () => {
    expect(t.help.topics.muscleMap.title).not.toBe(t.musclesWorked);
  });
});

it("says the help in English", () => {
  const { help } = MESSAGES.en;
  expect(help.open(["Supersets and circuits"])).toBe("Help: Supersets and circuits");
  expect(help.open(["Routines", "Supersets and circuits"])).toBe(
    "Help: Routines and Supersets and circuits",
  );
  expect(help.title).toBe("Help");
  expect(help.close).toBe("Close");
  expect(help.dismissTip).toBe("Dismiss tip");
  expect(help.exampleLabel).toBe("Example:");
  expect(help.topics.supersets.title).toBe("Supersets and circuits");
  expect(help.topics.muscleMap.title).toBe("Muscle map");
});

it("says the help in Spanish, with tú like the rest of the app", () => {
  const { help } = MESSAGES.es;
  expect(help.open(["Mapa muscular"])).toBe("Ayuda: Mapa muscular");
  expect(help.open(["Rutinas", "Superseries y circuitos"])).toBe(
    "Ayuda: Rutinas y Superseries y circuitos",
  );
  expect(help.title).toBe("Ayuda");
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
  const everything = Object.values(help.topics)
    .flatMap(({ title, summary, steps, example }) => [title, summary, ...steps, example])
    .join(" ");
  expect(everything).not.toMatch(
    /(?<!\p{L})(tocá|usá|elegí|ordená|poné|escribí|abrí|activá|andá|agregá|mirá|guardá|registrá|podés|tenés|querés|acá)(?!\p{L})/iu,
  );
});
