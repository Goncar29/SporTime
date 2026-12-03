import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { DirectoryListing } from "../../directory/application/ports";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { ShareAppScreen } from "./ShareAppScreen";
import { ShareContactScreen } from "./ShareContactScreen";

const ADDRESS = "https://sportime.example/";
const EMAIL = "Ana@Example.com";

const renderIn = (language: "en-US" | "es-AR", ui: ReactNode) =>
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={[language]}>
      {ui}
    </I18nProvider>,
  );

/** A directory that answers at once whether the account is listed, and never changes. */
const listing = (listed: boolean): DirectoryListing => ({
  subscribe: (onListed) => {
    onListed(listed);
    return () => undefined;
  },
  list: () => Promise.resolve(),
  unlist: () => Promise.resolve(),
});

const settle = () => act(() => Promise.resolve());

afterEach(() => {
  vi.useRealTimers();
});

describe("Share SporTime's copy button (S9)", () => {
  it("copies the address, says it was copied, and stops saying so after a few seconds", async () => {
    vi.useFakeTimers();
    const copyText = vi.fn(() => Promise.resolve());
    renderIn("en-US", <ShareAppScreen address={ADDRESS} onBack={vi.fn()} copyText={copyText} />);
    expect(screen.getByRole("img", { name: `QR code: ${ADDRESS}` })).toBeInTheDocument();
    const button = screen.getByRole("button", { name: `Copy address \u2068${ADDRESS}\u2069` });
    expect(button).toHaveTextContent(ADDRESS);
    expect(screen.getByRole("status")).toHaveTextContent("");

    fireEvent.click(button);
    await settle();
    expect(copyText).toHaveBeenCalledTimes(1);
    expect(copyText).toHaveBeenCalledWith(ADDRESS);
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("says how to copy it by hand when copying fails", async () => {
    renderIn(
      "en-US",
      <ShareAppScreen
        address={ADDRESS}
        onBack={vi.fn()}
        copyText={() => Promise.reject(new Error("denied"))}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: `Copy address \u2068${ADDRESS}\u2069` }));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't copy. Select the text to copy it.",
    );
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(screen.getByText(ADDRESS)).toBeInTheDocument();
  });

  it("speaks Spanish", async () => {
    const copyText = vi.fn(() => Promise.resolve());
    renderIn("es-AR", <ShareAppScreen address={ADDRESS} onBack={vi.fn()} copyText={copyText} />);
    fireEvent.click(
      screen.getByRole("button", { name: `Copiar la dirección \u2068${ADDRESS}\u2069` }),
    );
    await settle();
    expect(copyText).toHaveBeenCalledWith(ADDRESS);
    expect(screen.getByRole("status")).toHaveTextContent("Copiado");
  });

  it("explains a failure in Spanish", async () => {
    renderIn(
      "es-AR",
      <ShareAppScreen
        address={ADDRESS}
        onBack={vi.fn()}
        copyText={() => Promise.reject(new Error("denied"))}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: `Copiar la dirección \u2068${ADDRESS}\u2069` }),
    );
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se pudo copiar. Selecciona el texto para copiarlo.",
    );
  });
});

describe("my contact QR's copy button (S9)", () => {
  it("copies my email and says it was copied", async () => {
    const copyText = vi.fn(() => Promise.resolve());
    renderIn(
      "en-US",
      <ShareContactScreen
        email={EMAIL}
        listing={listing(true)}
        onBack={vi.fn()}
        copyText={copyText}
      />,
    );
    expect(screen.getByRole("img", { name: /^QR code: / })).toBeInTheDocument();
    const button = screen.getByRole("button", { name: `Copy email \u2068${EMAIL}\u2069` });
    expect(button).toHaveTextContent(EMAIL);
    fireEvent.click(button);
    await settle();
    expect(copyText).toHaveBeenCalledTimes(1);
    expect(copyText).toHaveBeenCalledWith(EMAIL);
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
  });

  it("says how to copy it by hand when copying fails", async () => {
    renderIn(
      "en-US",
      <ShareContactScreen
        email={EMAIL}
        listing={listing(true)}
        onBack={vi.fn()}
        copyText={() => Promise.reject(new Error("denied"))}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: `Copy email \u2068${EMAIL}\u2069` }));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't copy. Select the text to copy it.",
    );
  });

  it("speaks Spanish", async () => {
    const copyText = vi.fn(() => Promise.resolve());
    renderIn(
      "es-AR",
      <ShareContactScreen
        email={EMAIL}
        listing={listing(true)}
        onBack={vi.fn()}
        copyText={copyText}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: `Copiar el email \u2068${EMAIL}\u2069` }));
    await settle();
    expect(copyText).toHaveBeenCalledWith(EMAIL);
    expect(screen.getByRole("status")).toHaveTextContent("Copiado");
  });

  it("is not offered while people cannot find me by email", () => {
    const copyText = vi.fn(() => Promise.resolve());
    renderIn(
      "en-US",
      <ShareContactScreen
        email={EMAIL}
        listing={listing(false)}
        onBack={vi.fn()}
        copyText={copyText}
      />,
    );
    expect(screen.getByRole("button", { name: "Let people find me" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Copy/ })).not.toBeInTheDocument();
    expect(screen.queryByText(EMAIL)).not.toBeInTheDocument();
  });
});
