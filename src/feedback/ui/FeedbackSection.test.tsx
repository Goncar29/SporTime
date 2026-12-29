import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { GuideScreen } from "../../help/ui/GuideScreen";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { MESSAGES } from "../../i18n/messages";
import { DEFAULT_SOUND_SETTINGS } from "../../timer/domain/soundSettings";
import { SettingsScreen } from "../../settings/ui/SettingsScreen";
import { FeedbackSection } from "./FeedbackSection";

const DEVICE = {
  version: "2026-12-28 (ac44baa)",
  browser: "A browser/1.0",
  screen: { width: 390, height: 844, scale: 3 },
  installed: false,
};
const DETAILS =
  "Versión de la app: 2026-12-28 (ac44baa)\nNavegador: A browser/1.0\nPantalla: 390 × 844 (3x)\nIdioma: es\nInstalada: no";

const inSpanish = (ui: React.ReactNode) =>
  render(
    <I18nProvider store={{ get: () => "es", set: () => {} }} browserLanguages={[]}>
      {ui}
    </I18nProvider>,
  );

function openDialog() {
  const opener = screen.getByRole("button", { name: "Enviar comentarios" });
  fireEvent.click(opener);
  return { opener, dialog: screen.getByRole("dialog", { name: "Enviar comentarios" }) };
}

describe("sending feedback (feedback S1, S4, S5)", () => {
  it("opens an email to us with the details, which the dialog shows too", () => {
    inSpanish(<FeedbackSection readDevice={() => DEVICE} />);
    const { dialog } = openDialog();
    const link = within(dialog).getByRole("link", { name: "Abrir correo" });
    expect(link).toHaveFocus();
    const url = new URL(link.getAttribute("href")!);
    expect(url.protocol).toBe("mailto:");
    expect(url.pathname).toBe("carlosngonzalez0@gmail.com");
    expect(url.searchParams.get("subject")).toBe("Comentarios sobre Sportime");
    expect(url.searchParams.get("body")).toBe(
      `\r\n\r\n\r\n---\r\n${DETAILS.replaceAll("\n", "\r\n")}`,
    );
    for (const line of DETAILS.split("\n")) expect(dialog).toHaveTextContent(line);
  });

  it("copies the address and the details, as shown, and says so", async () => {
    const copyText = vi.fn(() => Promise.resolve());
    inSpanish(<FeedbackSection readDevice={() => DEVICE} copyText={copyText} />);
    const { dialog } = openDialog();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: /Copiar$/ }));
    });
    expect(copyText.mock.calls).toEqual([[`carlosngonzalez0@gmail.com\n\n${DETAILS}`]]);
    expect(within(dialog).getByRole("status")).toHaveTextContent("Copiado");
  });

  it("closes with Cerrar or Escape, giving the focus back to the button, even where a click does not focus it", () => {
    inSpanish(<FeedbackSection readDevice={() => DEVICE} />);
    const { opener, dialog } = openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    openDialog();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

describe("where it is offered (feedback S3)", () => {
  it("in Settings", () => {
    inSpanish(
      <SettingsScreen
        sound={DEFAULT_SOUND_SETTINGS}
        voiceAvailable
        onChangeSound={() => {}}
        onBack={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "Enviar comentarios" })).toBeInTheDocument();
  });

  it("in How to use, after its topics", () => {
    inSpanish(<GuideScreen onBack={() => {}} />);
    const button = screen.getByRole("button", { name: "Enviar comentarios" });
    const list = screen.getByRole("list");
    expect(list).not.toContainElement(button);
    expect(list.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(MESSAGES.es.help.topics.feedback.title).not.toBe("Enviar comentarios");
  });
});
