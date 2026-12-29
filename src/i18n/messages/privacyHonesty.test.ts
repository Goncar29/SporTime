// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { MESSAGES } from "./index";

/** Every text of a language, however deep, leaving out the ones built by functions. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(textsOf);
  return [];
}

/**
 * Sign-in reads one date besides the name, email and photo: Firebase's account creation time,
 * which is when the person first signed in to Sportime, not when their Google account was created
 * (feature-help D7, T6). No text may leave it out or call it the Google account's date.
 */
const DISHONEST = [
  /only use your name, email and profile photo\./i,
  /Solo usamos tu nombre, correo y foto de perfil\./i,
  /date you created/i,
  /fecha en que (la )?creaste/i,
];

describe.each(["en", "es"] as const)("%s privacy texts", (language) => {
  const messages = MESSAGES[language];

  it("never leave out the date read at sign-in, nor call it the Google account's", () => {
    const texts = textsOf(messages);
    expect(texts.length).toBeGreaterThan(100);
    for (const pattern of DISHONEST) {
      expect(texts.filter((text) => pattern.test(text))).toEqual([]);
    }
  });
});

it("the sign-in notes and the privacy notice name the date you started using Sportime", () => {
  expect(MESSAGES.en.signInDataNote).toBe(
    "We only use your name, email, profile photo and the date you started using Sportime.",
  );
  expect(MESSAGES.es.signInDataNote).toBe(
    "Solo usamos tu nombre, correo, foto de perfil y la fecha en que empezaste a usar Sportime.",
  );
  expect(MESSAGES.en.privacySections[0]?.body).toContain(
    "and the date you started using Sportime, only to know whether to show you the welcome tour and which news to show you; that date comes with your sign-in, and we don't store it anywhere else.",
  );
  expect(MESSAGES.es.privacySections[0]?.body).toContain(
    "y la fecha en que empezaste a usar Sportime, solo para saber si mostrarte el recorrido de bienvenida y qué novedades mostrarte; esa fecha viene con tu inicio de sesión y no la guardamos en ningún otro lugar.",
  );
});

it("the privacy notice tells what a feedback email carries, and that deleting the account does not delete it (feedback D6)", () => {
  expect(MESSAGES.en.privacySections[1]?.body).toContain(
    "It comes with the app's version, your browser and system, your screen size, your language and whether the app is installed, which you can delete before sending.",
  );
  expect(MESSAGES.es.privacySections[1]?.body).toContain(
    "Lleva la versión de la app, tu navegador y sistema, el tamaño de tu pantalla, tu idioma y si la app está instalada, y puedes borrar esos datos antes de enviarlo.",
  );
  expect(MESSAGES.en.privacySections[4]?.body).toContain(
    "The emails you sent us stay in our mailbox",
  );
  expect(MESSAGES.es.privacySections[4]?.body).toContain(
    "Los correos que nos enviaste quedan en nuestro buzón",
  );
});

it("the privacy notice tells of the backups, and how long they keep what an account deleted (backups S2, S4, D1)", () => {
  expect(MESSAGES.en.privacySections[1]?.body).toContain(
    "Every day we make an encrypted copy of your data and keep each one for 4 weeks on GitHub. We use them only to recover data lost by mistake.",
  );
  expect(MESSAGES.es.privacySections[1]?.body).toContain(
    "Cada día hacemos una copia cifrada de tus datos y guardamos cada una durante 4 semanas en GitHub. Solo las usamos para recuperar datos perdidos por error.",
  );
  expect(MESSAGES.en.privacySections[4]?.body).toContain(
    "Your data stays in the backups until they expire, 4 weeks later at most.",
  );
  expect(MESSAGES.es.privacySections[4]?.body).toContain(
    "Tus datos siguen en las copias de seguridad hasta que vencen, como máximo 4 semanas después.",
  );
});

it("the privacy notice tells that this device keeps whether the welcome tour was seen (welcome-tour D4)", () => {
  expect(MESSAGES.en.privacySections[2]?.body).toContain(
    "Whether you saw the welcome tour stays here too.",
  );
  expect(MESSAGES.es.privacySections[2]?.body).toContain(
    "También se queda aquí si ya viste el recorrido de bienvenida.",
  );
});

it("the privacy notice names the timers and the rest this device keeps, erased on sign-out (gym-mode D1, D5)", () => {
  const [en, es] = [MESSAGES.en, MESSAGES.es].map((t) => t.privacySections[2]?.body ?? "");
  expect(en).toContain(
    "the timers in progress or waiting for your answer, the training in progress and its rest",
  );
  expect(en).toContain("All of it is erased from this device when you sign out");
  expect(es).toContain(
    "los timers en curso o que esperan tu respuesta, el entrenamiento en curso y su descanso",
  );
  expect(es).toContain("Todo eso se borra de este dispositivo al cerrar sesión");
});

it("the privacy notice tells that the gym mode stays on this device after signing out (gym-mode S7)", () => {
  const [en, es] = [MESSAGES.en, MESSAGES.es].map((t) => t.privacySections[2]?.body ?? "");
  // Told after what is erased, among what stays.
  expect(en?.split("All of it is erased")[1]).toMatch(/whether you use gym mode .+ stay here\./);
  expect(es?.split("Todo eso se borra")[1]).toMatch(/si usas el modo gimnasio .+ se quedan aquí\./);
});
