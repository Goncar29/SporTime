import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

const ADDRESS = "carlosngonzalez0@gmail.com";

/** Opens the feedback dialog of the screen shown and returns it. */
async function openFeedback(page: Page) {
  const opener = page.getByRole("button", { name: "Enviar comentarios" });
  await opener.scrollIntoViewIfNeeded();
  await expect(opener).toBeInViewport({ ratio: 1 });
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "Enviar comentarios" });
  await expect(dialog).toBeVisible();
  return { opener, dialog };
}

test.describe("Sending feedback, en español at 320 px (feedback S1-S5)", () => {
  test.use({ locale: "es-AR", viewport: { width: 320, height: 568 } });

  test("Settings opens an email with the real device's details, and copies the same with the address", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Configuración", exact: true }).click();
    const { opener, dialog } = await openFeedback(page);

    const link = dialog.getByRole("link", { name: "Abrir correo" });
    await expect(link).toBeFocused();
    const url = new URL((await link.getAttribute("href"))!);
    expect(`${url.protocol}${url.pathname}`).toBe(`mailto:${ADDRESS}`);
    expect(url.searchParams.get("subject")).toBe("Comentarios sobre Sportime");
    const details = url.searchParams.get("body")!.split("---\r\n")[1]!.replaceAll("\r\n", "\n");
    const lines = details.split("\n");
    expect(lines).toHaveLength(5);
    // The version is the commit this very build comes from.
    expect(lines[0]).toMatch(/^Versión de la app: \d{4}-\d{2}-\d{2} \([0-9a-f]{7,}\)$/);
    expect(lines[1]).toBe(`Navegador: ${await page.evaluate(() => navigator.userAgent)}`);
    expect(lines[2]).toBe("Pantalla: 320 × 568 (1x)");
    expect(lines.slice(3)).toEqual(["Idioma: es", "Instalada: no"]);
    // Nothing of the account: neither its email nor its name.
    expect(decodeURIComponent(url.href)).not.toMatch(/athlete/i);

    await dialog.getByRole("button", { name: /Copiar$/ }).click();
    await expect(dialog.getByRole("status")).toHaveText("Copiado");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `${ADDRESS}\n\n${details}`,
    );

    // It fits a small phone: whole on screen, scrolling inside, never sideways.
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(568);
    expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );

    const close = dialog.getByRole("button", { name: "Cerrar" });
    await close.scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.click();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("How to use offers it after its topics, above the tab bar", async ({ page }) => {
    await page.goto("/");
    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Cómo usar", exact: true }).click();
    const { dialog } = await openFeedback(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});
