// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { MESSAGES } from "../../i18n/messages";
import { feedbackDetails, feedbackMailto, type Device } from "./feedback";

const DEVICE: Device = {
  version: "2026-12-28 (ac44baa)",
  browser: "Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile & more",
  screen: { width: 390, height: 844, scale: 2.625 },
  installed: true,
};

describe("the details a feedback email carries (feedback S4)", () => {
  it("are the version, browser, screen, language and whether it is installed, and nothing else", () => {
    expect(feedbackDetails(DEVICE, "en", MESSAGES.en.feedback)).toBe(
      [
        "App version: 2026-12-28 (ac44baa)",
        "Browser: Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile & more",
        "Screen: 390 × 844 (2.63x)",
        "Language: en",
        "Installed: yes",
      ].join("\n"),
    );
  });

  it("are told in Spanish, and that it is not installed", () => {
    expect(feedbackDetails({ ...DEVICE, installed: false }, "es", MESSAGES.es.feedback)).toBe(
      [
        "Versión de la app: 2026-12-28 (ac44baa)",
        "Navegador: Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile & more",
        "Pantalla: 390 × 844 (2.63x)",
        "Idioma: es",
        "Instalada: no",
      ].join("\n"),
    );
  });
});

describe("the link that opens the email (feedback S1)", () => {
  it("carries the address, the subject and the details, after room to write", () => {
    const link = feedbackMailto(
      "someone@example.com",
      "Sportime: ¿qué tal? & más",
      "One: 1 & 2\nTwo: +3%",
    );
    const [address, query] = link.split("?");
    expect(address).toBe("mailto:someone@example.com");
    // RFC 6068: percent-encoded, line breaks as CRLF; a "+" would be read as itself, not a space.
    expect(query).not.toMatch(/[\s+]/);
    const fields = query!.split("&").map((field) => field.split("=").map(decodeURIComponent));
    expect(fields).toEqual([
      ["subject", "Sportime: ¿qué tal? & más"],
      ["body", "\r\n\r\n\r\n---\r\nOne: 1 & 2\r\nTwo: +3%"],
    ]);
  });
});
