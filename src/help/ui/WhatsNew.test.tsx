import { fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import type { Language } from "../../i18n/domain/language";
import { MESSAGES } from "../../i18n/messages";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { HelpStore } from "../application/ports";
import type { HelpState } from "../domain/helpState";
import { HelpStoreProvider } from "./HelpStoreProvider";
import { WhatsNew } from "./WhatsNew";

const ALL = [
  "2026-12-feedback",
  "2026-12-gym-mode",
  "2026-12-weekly-muscles",
  "2026-12-progress-measures",
  "2026-12-next-weight",
  "2026-12-my-exercises",
  "2026-12-supersets",
  "2026-12-muscle-map",
];

/** A store kept in memory, as localStorage keeps it between visits. */
function memoryStore(initial: string | null = null) {
  let stored = initial;
  const store: HelpStore = {
    get: () => stored,
    set: (state: HelpState) => {
      stored = JSON.stringify(state);
    },
  };
  return { store, news: () => (JSON.parse(stored ?? "null") as HelpState | null)?.news };
}

const seen = (...news: string[]) => JSON.stringify({ tips: [], news });

/** An account from before the entries, and one created on their day (local time, D7). */
const EXISTING = new Date(2026, 0, 15).getTime();
const NEW = new Date(2026, 11, 29, 10).getTime();

function renderSheet(
  store: HelpStore,
  { paused = false, language = "en" as Language, createdAt = EXISTING as number | null } = {},
) {
  const languageStore = { get: () => language, set: () => undefined };
  const tree = (isPaused: boolean, accountCreatedAt: number | null) => (
    <I18nProvider store={languageStore} browserLanguages={[language]}>
      <HelpStoreProvider store={store}>
        <p>The app</p>
        <WhatsNew paused={isPaused} accountCreatedAt={accountCreatedAt} />
      </HelpStoreProvider>
    </I18nProvider>
  );
  let current = { paused, createdAt };
  const view = render(tree(paused, createdAt));
  return {
    ...view,
    setPaused: (next: boolean) => {
      current = { ...current, paused: next };
      view.rerender(tree(current.paused, current.createdAt));
    },
    setCreatedAt: (next: number | null) => {
      current = { ...current, createdAt: next };
      view.rerender(tree(current.paused, current.createdAt));
    },
  };
}

describe("WhatsNew, the one-time sheet (D4, D7)", () => {
  it("shows an existing account every entry on a device that never saw any", () => {
    const memory = memoryStore();
    renderSheet(memory.store);
    const sheet = screen.getByRole("dialog", { name: "What's new" });
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(7);
    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(memory.news()).toEqual(ALL);
  });

  it("shows nothing to an account created on or after the entries' day", () => {
    const memory = memoryStore();
    renderSheet(memory.store, { createdAt: NEW });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(memory.news()).toBeUndefined();
  });

  it("shows nothing while the creation time is unknown, and shows once it is known", () => {
    const memory = memoryStore();
    const { setCreatedAt } = renderSheet(memory.store, { createdAt: null });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(memory.news()).toBeUndefined();
    setCreatedAt(EXISTING);
    expect(screen.getByRole("dialog", { name: "What's new" })).toBeInTheDocument();
  });

  it("shows nothing when every entry was already seen", () => {
    const memory = memoryStore(seen(...ALL));
    renderSheet(memory.store);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lists only the unseen entries, with title, summary and How it works, until closed", () => {
    const memory = memoryStore(
      seen(
        "2026-12-feedback",
        "2026-12-gym-mode",
        "2026-12-weekly-muscles",
        "2026-12-progress-measures",
        "2026-12-next-weight",
        "2026-12-my-exercises",
        "2026-12-muscle-map",
      ),
    );
    const { unmount } = renderSheet(memory.store);
    const { supersets } = MESSAGES.en.help.topics;
    const sheet = screen.getByRole("dialog", { name: "What's new" });
    expect(sheet).toHaveAttribute("aria-modal", "true");
    const entries = within(within(sheet).getByRole("list")).getAllByRole("listitem");
    expect(entries).toHaveLength(1);
    expect(within(entries[0]!).getByRole("heading", { level: 3 })).toHaveTextContent(
      supersets.title,
    );
    expect(entries[0]).toHaveTextContent(supersets.summary);
    expect(
      within(entries[0]!).getByRole("button", { name: `How it works: ${supersets.title}` }),
    ).toHaveTextContent("How it works");
    // Focus starts on Close.
    expect(within(sheet).getByRole("button", { name: "Close" })).toHaveFocus();
    // Not seen until it is closed.
    expect(memory.news()).toEqual([
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-progress-measures",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-muscle-map",
    ]);

    // Shown again on the next start while it was not closed.
    unmount();
    renderSheet(memory.store);
    expect(screen.getByRole("dialog", { name: "What's new" })).toBeInTheDocument();
  });

  it("closing marks the listed entries seen, so it never shows again", () => {
    const memory = memoryStore(seen());
    const { unmount } = renderSheet(memory.store);
    const sheet = screen.getByRole("dialog", { name: "What's new" });
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(7);
    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(memory.news()).toEqual(ALL);
    unmount();
    renderSheet(memory.store);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Escape closes it and marks the entries seen too", () => {
    const memory = memoryStore(seen());
    renderSheet(memory.store);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(memory.news()).toEqual(ALL);
  });

  it("How it works opens the topic's help over it; closing the help goes back to the sheet", () => {
    const memory = memoryStore(seen());
    renderSheet(memory.store);
    const { muscleMap } = MESSAGES.en.help.topics;
    const howItWorks = screen.getByRole("button", { name: `How it works: ${muscleMap.title}` });
    fireEvent.click(howItWorks);
    const help = screen.getByRole("dialog", { name: muscleMap.title });
    expect(help).toHaveAccessibleDescription(muscleMap.summary);
    // Escape closes only the help, and the sheet is still to be read.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: muscleMap.title })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "What's new" })).toBeInTheDocument();
    expect(howItWorks).toHaveFocus();
    expect(memory.news()).toEqual([]);
    // Its Close closes only the help as well.
    fireEvent.click(howItWorks);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: muscleMap.title })).getByRole("button", {
        name: "Close",
      }),
    );
    expect(screen.getByRole("dialog", { name: "What's new" })).toBeInTheDocument();
    expect(howItWorks).toHaveFocus();
  });

  it("waits while paused, as during a workout or a training, and shows once it is not", () => {
    const memory = memoryStore(seen());
    const { setPaused } = renderSheet(memory.store, { paused: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(memory.news()).toEqual([]);
    setPaused(false);
    expect(screen.getByRole("dialog", { name: "What's new" })).toBeInTheDocument();
  });

  it("never shows a new account anything, paused or not", () => {
    const memory = memoryStore();
    const { setPaused } = renderSheet(memory.store, { paused: true, createdAt: NEW });
    setPaused(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("writes nothing while rendering: the write-back waits for the effects (R3-001)", () => {
    const memory = memoryStore(seen());
    const set = vi.spyOn(memory.store, "set");
    const languageStore = { get: () => "en" as const, set: () => undefined };
    const tree = (paused: boolean) => (
      <I18nProvider store={languageStore} browserLanguages={["en"]}>
        <HelpStoreProvider store={memory.store}>
          <WhatsNew paused={paused} accountCreatedAt={EXISTING} />
        </HelpStoreProvider>
      </I18nProvider>
    );
    // A server render runs the render alone, never the effects.
    for (const paused of [true, false]) {
      renderToString(tree(paused));
      expect(set).not.toHaveBeenCalled();
    }
    // Once the effects run, the value is written back as read and the sheet shows.
    render(tree(false));
    expect(set).toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "What's new" })).toBeInTheDocument();
    expect(memory.news()).toEqual([]);
  });

  it("says it in Spanish", () => {
    const memory = memoryStore(
      seen(
        "2026-12-feedback",
        "2026-12-gym-mode",
        "2026-12-weekly-muscles",
        "2026-12-progress-measures",
        "2026-12-next-weight",
        "2026-12-my-exercises",
        "2026-12-supersets",
      ),
    );
    renderSheet(memory.store, { language: "es" });
    const { muscleMap } = MESSAGES.es.help.topics;
    const sheet = screen.getByRole("dialog", { name: "Novedades" });
    expect(sheet).toHaveTextContent(muscleMap.summary);
    expect(
      within(sheet).getByRole("button", { name: `Cómo funciona: ${muscleMap.title}` }),
    ).toHaveTextContent("Cómo funciona");
    fireEvent.click(within(sheet).getByRole("button", { name: "Cerrar" }));
    expect(memory.news()).toEqual(ALL);
  });
});
