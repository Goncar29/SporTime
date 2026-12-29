import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import type { Language } from "../../i18n/domain/language";
import { MESSAGES } from "../../i18n/messages";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { HELP_TOPICS, type HelpTopic } from "../domain/helpTopic";
import { GuideScreen } from "./GuideScreen";
import { NewsScreen } from "./NewsScreen";

function renderIn(language: Language, screenOf: (onBack: () => void) => ReactNode) {
  const onBack = vi.fn();
  const store = { get: () => language, set: () => undefined };
  render(
    <I18nProvider store={store} browserLanguages={[language]}>
      {screenOf(onBack)}
    </I18nProvider>,
  );
  return onBack;
}

/** Opens a topic's help from the control named `name`, checks it, closes it. */
function opensHelp(name: string, topic: HelpTopic, language: Language) {
  const { title, summary } = MESSAGES[language].help.topics[topic];
  const opener = screen.getByRole("button", { name });
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog", { name: title });
  expect(dialog).toHaveAccessibleDescription(summary);
  fireEvent.click(within(dialog).getByRole("button", { name: MESSAGES[language].help.close }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
}

describe("GuideScreen, How to use (D5, S4)", () => {
  it("lists the 18 topics in order, with title and summary, each opening its help", () => {
    const onBack = renderIn("en", (back) => <GuideScreen onBack={back} />);
    const { help } = MESSAGES.en;
    expect(screen.getByRole("heading", { level: 1, name: "How to use" })).toBeInTheDocument();
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(18);
    items.forEach((item, index) => {
      const { title, summary } = help.topics[HELP_TOPICS[index]!];
      const button = within(item).getByRole("button");
      expect(button).toHaveAccessibleName(title);
      expect(button).toHaveAccessibleDescription(summary);
      expect(item).toHaveTextContent(`${title}${summary}`);
    });
    for (const topic of HELP_TOPICS) opensHelp(help.topics[topic].title, topic, "en");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    // It opens the help of every topic, which takes seconds on a busy machine.
  }, 20_000);

  it("includes the language, which has no \u201c?\u201d of its own, in Spanish", () => {
    renderIn("es", (back) => <GuideScreen onBack={back} />);
    const { help } = MESSAGES.es;
    expect(screen.getByRole("heading", { level: 1, name: "Cómo usar" })).toBeInTheDocument();
    opensHelp(help.topics.language.title, "language", "es");
    opensHelp(help.topics.supersets.title, "supersets", "es");
    expect(screen.getByRole("button", { name: "Volver" })).toBeInTheDocument();
  });
});

describe("NewsScreen, every What's new entry at any time (D4)", () => {
  it("lists every entry, newest first, each opening its topic's help", () => {
    const onBack = renderIn("en", (back) => <NewsScreen onBack={back} />);
    const { help } = MESSAGES.en;
    expect(screen.getByRole("heading", { level: 1, name: "What's new" })).toBeInTheDocument();
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(
      items.map((item) => within(item).getByRole("heading", { level: 2 }).textContent),
    ).toEqual([
      help.topics.feedback.title,
      help.topics.gymMode.title,
      help.topics.progress.title,
      help.topics.nextWeight.title,
      help.topics.myExercises.title,
      help.topics.supersets.title,
      help.topics.muscleMap.title,
    ]);
    expect(items[6]).toHaveTextContent(help.topics.muscleMap.summary);
    opensHelp(`How it works: ${help.topics.progress.title}`, "progress", "en");
    opensHelp(`How it works: ${help.topics.nextWeight.title}`, "nextWeight", "en");
    opensHelp(`How it works: ${help.topics.myExercises.title}`, "myExercises", "en");
    opensHelp(`How it works: ${help.topics.supersets.title}`, "supersets", "en");
    opensHelp(`How it works: ${help.topics.muscleMap.title}`, "muscleMap", "en");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("says it in Spanish", () => {
    renderIn("es", (back) => <NewsScreen onBack={back} />);
    const { help } = MESSAGES.es;
    expect(screen.getByRole("heading", { level: 1, name: "Novedades" })).toBeInTheDocument();
    opensHelp(`Cómo funciona: ${help.topics.muscleMap.title}`, "muscleMap", "es");
  });
});
