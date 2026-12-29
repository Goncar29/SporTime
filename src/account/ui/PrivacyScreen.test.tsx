import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import type { Language } from "../../i18n/domain/language";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { PrivacyScreen } from "./PrivacyScreen";

function renderIn(language: Language) {
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      <PrivacyScreen onBack={vi.fn()} />
    </I18nProvider>,
  );
}

const onThisDevice = (heading: string) =>
  screen.getByRole("heading", { level: 2, name: heading }).nextElementSibling;

describe("PrivacyScreen: what help keeps on this device (feature-help T3, D6)", () => {
  it("says which tips and news were seen stay here, in English", () => {
    renderIn("en");
    expect(onThisDevice("On this device")).toHaveTextContent(
      "Your language choice, your sound settings, whether you use gym mode and your kg/cm or lb/in choice stay here. So does a note of the tips you dismissed and the What's new entries you have seen.",
    );
  });

  it("says it in Spanish", () => {
    renderIn("es");
    expect(onThisDevice("En este dispositivo")).toHaveTextContent(
      "Tu idioma, tus ajustes de sonido, si usas el modo gimnasio y tu elección de kg/cm o lb/in se quedan aquí. También una marca de las sugerencias que cerraste y de las novedades que ya viste.",
    );
  });
});
