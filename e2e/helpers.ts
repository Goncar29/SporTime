import type { Page } from "@playwright/test";

/** The tab labels in English and Spanish (Timer is the same in both). */
type TabName = "Timer" | "Saved" | "History" | "Profile" | "Guardados" | "Historial" | "Perfil";

/** Opens History's Progress view (chart and personal records), in either language. */
export const openProgress = (page: Page) =>
  page
    .getByRole("group", { name: /^(History view|Vista del historial)$/ })
    .getByRole("button", { name: /^(Progress|Progreso)$/ })
    .click();

/** Opens History's Calendar view (trained days of a month), in either language. */
export const openCalendar = (page: Page) =>
  page
    .getByRole("group", { name: /^(History view|Vista del historial)$/ })
    .getByRole("button", { name: /^(Calendar|Calendario)$/ })
    .click();

/** Opens Profile's "Export my data" page, in either language. */
export async function openExport(page: Page, language: "en" | "es") {
  await openTab(page, language === "en" ? "Profile" : "Perfil");
  await page
    .getByRole("button", { name: language === "en" ? /^Export my data/ : /^Exportar mis datos/ })
    .click();
}

/** Opens Profile's "Plate calculator" page, in either language. */
export async function openPlates(page: Page, language: "en" | "es") {
  await openTab(page, language === "en" ? "Profile" : "Perfil");
  await page
    .getByRole("button", {
      name: language === "en" ? /^Plate calculator/ : /^Calculadora de discos/,
    })
    .click();
}

/** Opens Profile's "My body" page (body weight and measurements), in either language. */
export async function openBody(page: Page, language: "en" | "es") {
  await openTab(page, language === "en" ? "Profile" : "Perfil");
  await page.getByRole("button", { name: language === "en" ? /^My body/ : /^Mi cuerpo/ }).click();
}

/** Opens a section from the bottom tab bar, named in either language. */
export const openTab = (page: Page, name: TabName) =>
  page
    .getByRole("navigation", { name: /^(Sections|Secciones)$/ })
    .getByRole("button", { name })
    .click();
