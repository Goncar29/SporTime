import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { ProfileScreen } from "./ProfileScreen";

type Props = ComponentProps<typeof ProfileScreen>;

function renderIn(language: "en" | "es", props: Partial<Props> = {}) {
  const handlers = {
    onOpenSettings: vi.fn(),
    onOpenPrivacy: vi.fn(),
    onOpenShareApp: vi.fn(),
  };
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      <ProfileScreen
        deletion={{ deleting: false, failure: null, start: vi.fn() }}
        {...handlers}
        {...props}
      />
    </I18nProvider>,
  );
  return handlers;
}

const items = () => screen.getAllByRole("button").map((button) => button.textContent);

describe("ProfileScreen", () => {
  afterEach(cleanup);

  it("offers Export my data next to Privacy and opens it (S5, D7)", () => {
    const onOpenExport = vi.fn();
    renderIn("en", { onOpenExport });
    const names = items();
    expect(names.indexOf("Export my data")).toBe(names.indexOf("Privacy") + 1);
    fireEvent.click(screen.getByRole("button", { name: "Export my data" }));
    expect(onOpenExport).toHaveBeenCalledTimes(1);
  });

  it("names it in Spanish", () => {
    renderIn("es", { onOpenExport: vi.fn() });
    expect(screen.getByRole("button", { name: "Exportar mis datos" })).toBeInTheDocument();
  });

  it("offers no export without a way to open it", () => {
    renderIn("en");
    expect(screen.queryByRole("button", { name: "Export my data" })).not.toBeInTheDocument();
  });

  it("offers the plate calculator right after Export my data and opens it (S1, D4)", () => {
    const onOpenPlates = vi.fn();
    renderIn("en", { onOpenExport: vi.fn(), onOpenPlates });
    const names = items();
    expect(names.indexOf("Plate calculator")).toBe(names.indexOf("Export my data") + 1);
    fireEvent.click(screen.getByRole("button", { name: "Plate calculator" }));
    expect(onOpenPlates).toHaveBeenCalledTimes(1);
  });

  it("names the plate calculator in Spanish", () => {
    renderIn("es", { onOpenPlates: vi.fn() });
    expect(screen.getByRole("button", { name: "Calculadora de discos" })).toBeInTheDocument();
  });

  it("offers no plate calculator without a way to open it", () => {
    renderIn("en", { onOpenExport: vi.fn() });
    expect(screen.queryByRole("button", { name: "Plate calculator" })).not.toBeInTheDocument();
  });

  it("offers My body right after the plate calculator and opens it (body log T3, S5)", () => {
    const onOpenBody = vi.fn();
    renderIn("en", { onOpenExport: vi.fn(), onOpenPlates: vi.fn(), onOpenBody });
    const names = items();
    expect(names.indexOf("My body")).toBe(names.indexOf("Plate calculator") + 1);
    fireEvent.click(screen.getByRole("button", { name: "My body" }));
    expect(onOpenBody).toHaveBeenCalledTimes(1);
  });

  it("names My body in Spanish", () => {
    renderIn("es", { onOpenBody: vi.fn() });
    expect(screen.getByRole("button", { name: "Mi cuerpo" })).toBeInTheDocument();
  });

  it("offers no body log without a way to open it", () => {
    renderIn("en", { onOpenPlates: vi.fn() });
    expect(screen.queryByRole("button", { name: "My body" })).not.toBeInTheDocument();
  });

  it("still opens every other item with My body offered (body log T3)", () => {
    const onOpenExport = vi.fn();
    const onOpenPlates = vi.fn();
    const onOpenBody = vi.fn();
    const handlers = renderIn("en", { onOpenExport, onOpenPlates, onOpenBody });
    for (const name of [
      "Share SporTime",
      "Settings",
      "Privacy",
      "Export my data",
      "Plate calculator",
    ]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(handlers.onOpenShareApp).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenSettings).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenPrivacy).toHaveBeenCalledTimes(1);
    expect(onOpenExport).toHaveBeenCalledTimes(1);
    expect(onOpenPlates).toHaveBeenCalledTimes(1);
    expect(onOpenBody).not.toHaveBeenCalled();
  });

  it("still opens Share SporTime, Settings and Privacy", () => {
    const onOpenExport = vi.fn();
    const handlers = renderIn("en", { onOpenExport, onOpenPlates: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Share SporTime" }));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Privacy" }));
    expect(handlers.onOpenShareApp).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenSettings).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenPrivacy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Export my data" }));
    expect(onOpenExport).toHaveBeenCalledTimes(1);
  });
});
