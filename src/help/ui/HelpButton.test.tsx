import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import type { Language } from "../../i18n/domain/language";
import { MESSAGES } from "../../i18n/messages";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { HelpTopic } from "../domain/helpTopic";
import { HelpButton } from "./HelpButton";

function renderButton(topic: HelpTopic, language: Language = "en") {
  const store = { get: () => language, set: () => undefined };
  return render(
    <I18nProvider store={store} browserLanguages={[language]}>
      <p>Before</p>
      <HelpButton topic={topic} />
    </I18nProvider>,
  );
}

describe("HelpButton (D2)", () => {
  it('is a button named "Help: <topic>" that shows "?" and opens nothing yet', () => {
    renderButton("supersets");
    const button = screen.getByRole("button", { name: "Help: Supersets and circuits" });
    expect(button).toHaveTextContent("?");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveAttribute("type", "button");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens a modal dialog with the topic's title, summary, steps in order and example", () => {
    renderButton("supersets");
    fireEvent.click(screen.getByRole("button", { name: "Help: Supersets and circuits" }));
    const help = MESSAGES.en.help.topics.supersets;
    const dialog = screen.getByRole("dialog", { name: help.title });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(help.summary);
    expect(within(dialog).getByRole("heading", { level: 2, name: help.title })).toBeVisible();
    const steps = within(within(dialog).getByRole("list")).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([...help.steps]);
    expect(dialog).toHaveTextContent(`Example: ${help.example}`);
    // Focus starts on Close, the only control.
    expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("closes with Close and gives focus back to the button", () => {
    renderButton("muscleMap");
    const button = screen.getByRole("button", { name: "Help: Muscle map" });
    // No focus() first: Safari does not focus a button it clicks, and focus must still come back.
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("closes with Escape and gives focus back to the button", () => {
    renderButton("muscleMap");
    const button = screen.getByRole("button", { name: "Help: Muscle map" });
    button.focus();
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Muscle map" })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("opens at the end of the page, after whatever holds the button, such as the tab bar", () => {
    const { container } = renderButton("muscleMap");
    fireEvent.click(screen.getByRole("button", { name: "Help: Muscle map" }));
    const dialog = screen.getByRole("dialog", { name: "Muscle map" });
    expect(container).not.toContainElement(dialog);
    expect(document.body.lastElementChild).toContainElement(dialog);
  });

  it("gives its button to a ref, to be focused from outside", () => {
    const ref = { current: null as HTMLButtonElement | null };
    const store = { get: () => "en" as const, set: () => undefined };
    render(
      <I18nProvider store={store} browserLanguages={["en"]}>
        <HelpButton topic="supersets" ref={ref} />
      </I18nProvider>,
    );
    expect(ref.current).toBe(screen.getByRole("button", { name: "Help: Supersets and circuits" }));
  });

  it("opens again after closing", () => {
    renderButton("supersets");
    const button = screen.getByRole("button", { name: "Help: Supersets and circuits" });
    fireEvent.click(button);
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Supersets and circuits" })).toBeInTheDocument();
  });

  it("speaks Spanish: its name, the topic's texts and Close", () => {
    renderButton("supersets", "es");
    const help = MESSAGES.es.help.topics.supersets;
    fireEvent.click(screen.getByRole("button", { name: "Ayuda: Superseries y circuitos" }));
    const dialog = screen.getByRole("dialog", { name: "Superseries y circuitos" });
    expect(dialog).toHaveAccessibleDescription(help.summary);
    const steps = within(within(dialog).getByRole("list")).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([...help.steps]);
    expect(dialog).toHaveTextContent(`Ejemplo: ${help.example}`);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the muscle map's Spanish texts", () => {
    renderButton("muscleMap", "es");
    fireEvent.click(screen.getByRole("button", { name: "Ayuda: Mapa muscular" }));
    const help = MESSAGES.es.help.topics.muscleMap;
    const dialog = screen.getByRole("dialog", { name: "Mapa muscular" });
    expect(dialog).toHaveAccessibleDescription(help.summary);
    const steps = within(within(dialog).getByRole("list")).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([...help.steps]);
  });
});

describe("HelpButton with several topics (feature-help T5, S5, D8)", () => {
  function renderTopics(topics: readonly [HelpTopic, ...HelpTopic[]], language: Language = "en") {
    const store = { get: () => language, set: () => undefined };
    return render(
      <I18nProvider store={store} browserLanguages={[language]}>
        <HelpButton topics={topics} />
      </I18nProvider>,
    );
  }

  it("is one button named after every topic", () => {
    renderTopics(["routines", "supersets"]);
    const button = screen.getByRole("button", {
      name: "Help: Routines and Supersets and circuits",
    });
    expect(button).toHaveTextContent("?");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("opens one Help dialog with a section per topic: heading, summary, steps and example", () => {
    renderTopics(["routines", "supersets"]);
    fireEvent.click(screen.getByRole("button", { name: /^Help: / }));
    const dialog = screen.getByRole("dialog", { name: "Help" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByRole("heading", { level: 2, name: "Help" })).toBeVisible();
    const sections = within(dialog).getAllByRole("region");
    expect(sections).toHaveLength(2);
    for (const [index, topic] of (["routines", "supersets"] as const).entries()) {
      const help = MESSAGES.en.help.topics[topic];
      const section = sections[index]!;
      expect(section).toHaveAccessibleName(help.title);
      expect(within(section).getByRole("heading", { level: 3, name: help.title })).toBeVisible();
      expect(section).toHaveTextContent(help.summary);
      const steps = within(within(section).getByRole("list")).getAllByRole("listitem");
      expect(steps.map((step) => step.textContent)).toEqual([...help.steps]);
      expect(section).toHaveTextContent(`Example: ${help.example}`);
    }
    expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("closes with Escape or Close and gives focus back to the button", () => {
    renderTopics(["routines", "supersets"]);
    const button = screen.getByRole("button", { name: /^Help: / });
    fireEvent.click(button);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("speaks Spanish", () => {
    renderTopics(["routines", "supersets"], "es");
    fireEvent.click(
      screen.getByRole("button", { name: "Ayuda: Rutinas y Superseries y circuitos" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Ayuda" });
    expect(
      within(dialog)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(["Rutinas", "Superseries y circuitos"]);
    expect(dialog).toHaveTextContent(`Ejemplo: ${MESSAGES.es.help.topics.supersets.example}`);
    expect(within(dialog).getByRole("button", { name: "Cerrar" })).toHaveFocus();
  });

  it("with a single topic in the list, is the same as that topic's own button", () => {
    renderTopics(["muscleMap"]);
    fireEvent.click(screen.getByRole("button", { name: "Help: Muscle map" }));
    const dialog = screen.getByRole("dialog", { name: "Muscle map" });
    expect(dialog).toHaveAccessibleDescription(MESSAGES.en.help.topics.muscleMap.summary);
    expect(within(dialog).queryByRole("region")).not.toBeInTheDocument();
  });
});
