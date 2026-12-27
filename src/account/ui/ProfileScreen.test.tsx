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

  it("offers My exercises right after Routines and opens it (muscle-map T4b, D13)", () => {
    const onOpenRoutines = vi.fn();
    const onOpenExercises = vi.fn();
    renderIn("en", { onOpenRoutines, onOpenExercises, onOpenContacts: vi.fn() });
    const names = items();
    expect(names.indexOf("My exercises")).toBe(names.indexOf("Routines") + 1);
    expect(names.indexOf("Contacts")).toBe(names.indexOf("My exercises") + 1);
    fireEvent.click(screen.getByRole("button", { name: "My exercises" }));
    expect(onOpenExercises).toHaveBeenCalledTimes(1);
    expect(onOpenRoutines).not.toHaveBeenCalled();
  });

  it("names My exercises in Spanish, and offers none without a way to open them", () => {
    renderIn("es", { onOpenExercises: vi.fn() });
    expect(screen.getByRole("button", { name: "Mis ejercicios" })).toBeInTheDocument();
    cleanup();
    renderIn("es");
    expect(screen.queryByRole("button", { name: "Mis ejercicios" })).not.toBeInTheDocument();
  });

  it("offers How to use and What's new right after Settings and opens them (feature-help D4, D5)", () => {
    const onOpenGuide = vi.fn();
    const onOpenNews = vi.fn();
    const handlers = renderIn("en", { onOpenExport: vi.fn(), onOpenGuide, onOpenNews });
    const names = items();
    expect(names.indexOf("How to use")).toBe(names.indexOf("Settings") + 1);
    expect(names.indexOf("What's new")).toBe(names.indexOf("How to use") + 1);
    expect(names.indexOf("Privacy")).toBe(names.indexOf("What's new") + 1);
    fireEvent.click(screen.getByRole("button", { name: "How to use" }));
    expect(onOpenGuide).toHaveBeenCalledTimes(1);
    expect(onOpenNews).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "What's new" }));
    expect(onOpenNews).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenSettings).not.toHaveBeenCalled();
  });

  it("names How to use and What's new in Spanish", () => {
    renderIn("es", { onOpenGuide: vi.fn(), onOpenNews: vi.fn() });
    expect(screen.getByRole("button", { name: "Cómo usar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Novedades" })).toBeInTheDocument();
  });

  it("offers neither without a way to open them", () => {
    renderIn("en");
    expect(screen.queryByRole("button", { name: "How to use" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "What's new" })).not.toBeInTheDocument();
  });

  it.each([
    ["en", "How to use", "Welcome tour", "What's new"],
    ["es", "Cómo usar", "Recorrido de bienvenida", "Novedades"],
  ] as const)(
    "offers the welcome tour right after How to use, and opens it (welcome-tour D7, %s)",
    (language, guide, tour, news) => {
      const onOpenTour = vi.fn();
      renderIn(language, { onOpenGuide: vi.fn(), onOpenTour, onOpenNews: vi.fn() });
      const names = items();
      expect(names.indexOf(tour)).toBe(names.indexOf(guide) + 1);
      expect(names.indexOf(news)).toBe(names.indexOf(tour) + 1);
      const item = screen.getByRole("button", { name: tour });
      fireEvent.click(item);
      expect(onOpenTour).toHaveBeenCalledTimes(1);
      // Told what opened it, to give it the focus back.
      expect(onOpenTour).toHaveBeenCalledWith(item);
    },
  );

  it("offers no welcome tour without a way to open it", () => {
    renderIn("en");
    expect(screen.queryByRole("button", { name: "Welcome tour" })).not.toBeInTheDocument();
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
