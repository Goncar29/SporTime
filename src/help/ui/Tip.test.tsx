import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { HelpStore } from "../application/ports";
import type { HelpState } from "../domain/helpState";
import { HelpStoreProvider } from "./HelpStoreProvider";
import { Tip } from "./Tip";

/** A store kept in memory, as localStorage keeps it between visits. */
function memoryStore(initial: string | null = null) {
  let stored = initial;
  const store: HelpStore = {
    get: () => stored,
    set: (state: HelpState) => {
      stored = JSON.stringify(state);
    },
  };
  return { store, stored: () => stored };
}

function renderTip(store: HelpStore, { id = "muscleMap", onDismiss = () => {} } = {}) {
  const languageStore = { get: () => "en" as const, set: () => undefined };
  return render(
    <I18nProvider store={languageStore} browserLanguages={["en"]}>
      <HelpStoreProvider store={store}>
        <Tip id={id} text="Tap a muscle to see which exercises worked it." onDismiss={onDismiss} />
      </HelpStoreProvider>
    </I18nProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
});

describe("Tip (D3, D6)", () => {
  it("shows its line of text and a × button named Dismiss tip", () => {
    const { store } = memoryStore();
    renderTip(store);
    expect(screen.getByRole("note")).toHaveTextContent(
      "Tap a muscle to see which exercises worked it.",
    );
    const dismiss = screen.getByRole("button", { name: "Dismiss tip" });
    expect(dismiss).toHaveTextContent("×");
    expect(dismiss).toHaveAttribute("type", "button");
  });

  it("goes away with its × and remembers it on the device", () => {
    const memory = memoryStore();
    const onDismiss = vi.fn();
    renderTip(memory.store, { onDismiss });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(JSON.parse(memory.stored() ?? "null")).toEqual({ tips: ["muscleMap"], news: [] });
  });

  it("stays hidden on a re-render and on a new mount", () => {
    const memory = memoryStore();
    const { rerender, unmount } = renderTip(memory.store);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
    rerender(
      <I18nProvider store={{ get: () => "en", set: () => undefined }} browserLanguages={["en"]}>
        <HelpStoreProvider store={memory.store}>
          <Tip id="muscleMap" text="Tap a muscle to see which exercises worked it." />
        </HelpStoreProvider>
      </I18nProvider>,
    );
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    unmount();
    renderTip(memory.store);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dismiss tip" })).not.toBeInTheDocument();
  });

  it("renders nothing when its id was already dismissed, and still shows another tip", () => {
    const memory = memoryStore(JSON.stringify({ tips: ["muscleMap"], news: [] }));
    renderTip(memory.store);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    renderTip(memory.store, { id: "supersets" });
    expect(screen.getByRole("note")).toBeInTheDocument();
  });

  it("shows when what is stored is broken, and dismissing keeps the news seen", () => {
    const broken = memoryStore("{nope");
    renderTip(broken.store);
    expect(screen.getByRole("note")).toBeInTheDocument();

    const withNews = memoryStore(JSON.stringify({ tips: [], news: ["supersets"] }));
    renderTip(withNews.store, { id: "supersets" });
    fireEvent.click(screen.getAllByRole("button", { name: "Dismiss tip" }).at(-1)!);
    expect(JSON.parse(withNews.stored() ?? "null")).toEqual({
      tips: ["supersets"],
      news: ["supersets"],
    });
  });

  it("uses this device's localStorage when no store is given", () => {
    const languageStore = { get: () => "en" as const, set: () => undefined };
    const view = (
      <I18nProvider store={languageStore} browserLanguages={["en"]}>
        <Tip id="supersets" text="Group them" />
      </I18nProvider>
    );
    const { unmount } = render(view);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss tip" }));
    expect(JSON.parse(localStorage.getItem("sportime.help") ?? "null")).toEqual({
      tips: ["supersets"],
      news: [],
    });
    unmount();
    render(view);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("names its × in Spanish", () => {
    const { store } = memoryStore();
    render(
      <I18nProvider store={{ get: () => "es", set: () => undefined }} browserLanguages={["es"]}>
        <HelpStoreProvider store={store}>
          <Tip id="supersets" text="Agrúpalos" />
        </HelpStoreProvider>
      </I18nProvider>,
    );
    expect(screen.getByRole("button", { name: "Cerrar sugerencia" })).toBeInTheDocument();
  });
});
