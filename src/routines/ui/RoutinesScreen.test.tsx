import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import { withOutbox, type Outbox } from "../../shared/application/outbox";
import { useNewestList } from "../../shared/ui/useNewestList";
import type { Routine, RoutineDraft } from "../domain/routine";
import { RoutinesScreen } from "./RoutinesScreen";

const own: Routine = { id: "r1", name: "Empuje", createdAt: 2, stages: [] };
const received: Routine = {
  id: "c1",
  name: "Piernas",
  createdAt: 1,
  stages: [],
  receivedFrom: { uid: "ana", name: "Ana", email: "ana@example.com" },
};
const nameless: Routine = {
  ...received,
  id: "c2",
  name: "Brazos",
  receivedFrom: { uid: "bob", name: "", email: "bob@example.com" },
};

const renderIn = (language: "en-US" | "es-AR") =>
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={[language]}>
      <RoutinesScreen
        routines={[own, received, nameless]}
        errors={[]}
        onBack={vi.fn()}
        onNew={vi.fn()}
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    </I18nProvider>,
  );

it("marks a received routine in the list with who sent it, isolated (T26, S12)", () => {
  renderIn("es-AR");
  const items = within(screen.getByRole("list", { name: "Rutinas" })).getAllByRole("listitem");
  expect(within(items[0]!).queryByText(/Recibida de/)).not.toBeInTheDocument();
  const sender = within(items[1]!).getByText(
    "Recibida de \u2068Ana\u2069 (\u2068ana@example.com\u2069)",
  );
  expect(sender.tagName).toBe("BDI");
  expect(
    within(items[2]!).getByText("Recibida de \u2068bob@example.com\u2069"),
  ).toBeInTheDocument();
  // Read out with the routine's name, in the order shown, and not a second time as a description.
  const button = screen.getByRole("button", {
    name: "\u2068Piernas\u2069 Sin etapas Recibida de \u2068Ana\u2069 (\u2068ana@example.com\u2069)",
  });
  expect(button).not.toHaveAccessibleDescription();
  expect(button).not.toHaveAttribute("aria-label");
});

it("marks it in English too", () => {
  renderIn("en-US");
  expect(
    screen.getByText("Received from \u2068Ana\u2069 (\u2068ana@example.com\u2069)"),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "\u2068Empuje\u2069 No stages" }),
  ).not.toHaveAccessibleDescription();
});

it("isolates every routine's name, own or received, so none can reorder what is around it (L62)", () => {
  renderIn("es-AR");
  const items = within(screen.getByRole("list", { name: "Rutinas" })).getAllByRole("listitem");
  for (const [index, name] of ["Empuje", "Piernas", "Brazos"].entries()) {
    const shown = within(items[index]!).getByText(`\u2068${name}\u2069`);
    expect(shown.tagName, name).toBe("BDI");
    // Its summary is named by what it shows, which starts with the name, isolated (T9 B3).
    expect(
      within(items[index]!).getByRole("button", { name: new RegExp(`^\u2068${name}\u2069 `) }),
    ).toBeInTheDocument();
    for (const action of ["Editar", "Eliminar"]) {
      expect(
        within(items[index]!).getByRole("button", { name: `${action} \u2068${name}\u2069` }),
      ).toBeInTheDocument();
    }
  }
  fireEvent.click(screen.getByRole("button", { name: "Eliminar \u2068Piernas\u2069" }));
  expect(
    screen.getByRole("alertdialog", { name: '¿Eliminar "\u2068Piernas\u2069"?' }),
  ).toBeInTheDocument();
});

const BIDI_CONTROL = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

/** Each U+2068 closes at its own U+2069 with no bidi control inside, and none is left outside. */
function expectSealed(text: string | null) {
  const outside = (text ?? "").replace(
    /\u2068[^\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]*\u2069/gu,
    "",
  );
  expect(outside).not.toMatch(BIDI_CONTROL);
}

it("keeps a name with a stray isolate end from reordering the dialog and labels (L64 B1)", () => {
  const tricky: Routine = {
    id: "c9",
    name: "Piernas\u2069\u202e",
    createdAt: 1,
    stages: [],
    receivedFrom: { uid: "ana", name: "Ana\u2069\u202e", email: "ana@example.com" },
  };
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <RoutinesScreen
        routines={[tricky]}
        errors={[]}
        onBack={vi.fn()}
        onNew={vi.fn()}
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    </I18nProvider>,
  );
  const item = within(screen.getByRole("list", { name: "Rutinas" })).getByRole("listitem");
  const buttons = within(item).getAllByRole("button");
  for (const button of buttons) expectSealed(button.getAttribute("aria-label"));
  // The summary is named by what it shows.
  expectSealed(buttons[0]!.textContent);
  expect(buttons[0]).toHaveAccessibleName(
    "\u2068Piernas\u2069 Sin etapas Recibida de \u2068Ana\u2069 (\u2068ana@example.com\u2069)",
  );
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
    null,
    "Editar \u2068Piernas\u2069",
    "Eliminar \u2068Piernas\u2069",
  ]);
  // The sender line, read out with the routine's name.
  const sender = within(item).getByText(/^Recibida de/);
  expectSealed(sender.textContent);
  expect(sender.textContent).toBe("Recibida de \u2068Ana\u2069 (\u2068ana@example.com\u2069)");

  fireEvent.click(buttons[2]!);
  const dialog = screen.getByRole("alertdialog");
  const title = dialog.querySelector(`#${CSS.escape(dialog.getAttribute("aria-labelledby")!)}`);
  expectSealed(title!.textContent);
  expect(title!.textContent).toBe('¿Eliminar "\u2068Piernas\u2069"?');
});

it("shows the sender's Google photo, or an initial, next to who sent it (T29 W3)", () => {
  const photo = "https://lh3.googleusercontent.com/a/ana=s96-c";
  const { container } = render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
      <RoutinesScreen
        routines={[{ ...received, receivedFrom: { ...received.receivedFrom!, photo } }, nameless]}
        errors={[]}
        onBack={vi.fn()}
        onNew={vi.fn()}
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    </I18nProvider>,
  );
  const items = within(screen.getByRole("list", { name: "Routines" })).getAllByRole("listitem");
  expect(container.querySelectorAll("img")).toHaveLength(1);
  expect(items[0]!.querySelector("img")).toHaveAttribute("src", photo);
  expect(within(items[1]!).getByText("B")).toHaveAttribute("aria-hidden", "true");
  // Only the routine's own buttons: the photo is not one, and adds nothing to the name.
  expect(within(items[0]!).getAllByRole("button")).toHaveLength(3);
  expect(
    screen.getByRole("button", {
      name: "\u2068Piernas\u2069 No stages Received from \u2068Ana\u2069 (\u2068ana@example.com\u2069)",
    }),
  ).toBeInTheDocument();
});

it("names a routine marked New by what it shows, New first (T9 B3)", () => {
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
      <RoutinesScreen
        routines={[own, received]}
        newIds={new Set(["c1"])}
        errors={[]}
        onBack={vi.fn()}
        onNew={vi.fn()}
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    </I18nProvider>,
  );
  const items = within(screen.getByRole("list", { name: "Routines" })).getAllByRole("listitem");
  expect(within(items[0]!).getAllByRole("button")[0]).toHaveAccessibleName(
    "\u2068Empuje\u2069 No stages",
  );
  const summary = within(items[1]!).getAllByRole("button")[0]!;
  expect(summary).toHaveAccessibleName(
    "New \u2068Piernas\u2069 No stages Received from \u2068Ana\u2069 (\u2068ana@example.com\u2069)",
  );
  expect(summary).not.toHaveAttribute("aria-label");
});

describe("copies that could not be opened (T29 W5)", () => {
  const mallory = { uid: "mallory", name: "Mallory\u202e", email: "mallory@example.com" };
  const unopened = [
    { id: "odd", sender: mallory },
    { id: "odd2", sender: { uid: "x", name: "", email: "x@example.com" } },
  ];

  function renderNotices(
    language: "en-US" | "es-AR",
    { withBlock = true }: { withBlock?: boolean } = {},
  ) {
    const onDeleteUnopened = vi.fn();
    const onBlock = vi.fn();
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={[language]}>
        <RoutinesScreen
          routines={[]}
          errors={[]}
          unopened={unopened}
          onDeleteUnopened={onDeleteUnopened}
          {...(withBlock ? { onBlock } : {})}
          onBack={vi.fn()}
          onNew={vi.fn()}
          onOpen={vi.fn()}
          onEdit={vi.fn()}
          onRemove={vi.fn()}
        />
      </I18nProvider>,
    );
    return { onDeleteUnopened, onBlock };
  }

  it("names each one by its sender, isolated, with Delete and Block sender", () => {
    const { onDeleteUnopened, onBlock } = renderNotices("es-AR");
    const notices = within(
      screen.getByRole("list", { name: "Rutinas que no se pudieron abrir" }),
    ).getAllByRole("listitem");
    expect(notices).toHaveLength(2);
    expect(
      within(notices[0]!).getByText(
        "\u2068Mallory\u2069 (\u2068mallory@example.com\u2069) te envió una rutina que no se pudo abrir.",
      ),
    ).toBeInTheDocument();
    expect(
      within(notices[1]!).getByText(
        "\u2068x@example.com\u2069 te envió una rutina que no se pudo abrir.",
      ),
    ).toBeInTheDocument();

    const remove = within(notices[0]!).getByRole("button", {
      name: "Eliminar la rutina de \u2068Mallory\u2069 (\u2068mallory@example.com\u2069)",
    });
    expect(remove).toHaveTextContent("Eliminar");
    fireEvent.click(remove);
    expect(onDeleteUnopened).toHaveBeenCalledWith("odd");

    const block = within(notices[0]!).getByRole("button", {
      name: "Bloquear a \u2068Mallory\u2069 (\u2068mallory@example.com\u2069)",
    });
    expect(block).toHaveTextContent("Bloquear remitente");
    fireEvent.click(block);
    expect(onBlock).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog", {
      name: "¿Bloquear a \u2068Mallory\u2069 (\u2068mallory@example.com\u2069)?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Bloquear" }));
    expect(onBlock).toHaveBeenCalledWith(mallory);
  });

  it("offers no Block sender without a blocked list, and says it in English too", () => {
    renderNotices("en-US", { withBlock: false });
    expect(
      screen.getByText(
        "\u2068Mallory\u2069 (\u2068mallory@example.com\u2069) sent you a routine that couldn't be opened.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Block/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Delete the routine from/ })).toHaveLength(2);
  });
});

describe("Show more while a save is held on the device (T40)", () => {
  /** Routines read through an outbox still holding one save; each read answers when told to. */
  function ShownThroughOutbox({ outbox }: { outbox: Outbox<Routine, RoutineDraft> }) {
    const list = useNewestList(outbox.subscribe, "Loading routines");
    return (
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
        <RoutinesScreen
          routines={list.items}
          errors={[]}
          onBack={vi.fn()}
          onNew={vi.fn()}
          onOpen={vi.fn()}
          onEdit={vi.fn()}
          onRemove={vi.fn()}
          onShowMore={list.hasMore ? list.showMore : undefined}
        />
      </I18nProvider>
    );
  }

  it("keeps the list and the focused Show more button until the bigger read answers", () => {
    const reads: { newest: number | undefined; answer: (items: Routine[]) => void }[] = [];
    const routine = (index: number): Routine => ({
      id: `r${index}`,
      name: `Routine ${index}`,
      createdAt: 100 - index,
      stages: [],
    });
    const outbox = withOutbox<Routine, RoutineDraft>({
      collection: {
        subscribe(onData, _onError, newest) {
          reads.push({ newest, answer: onData });
          return () => undefined;
        },
        newId: () => "new",
        put: () => new Promise(() => undefined),
        has: () => Promise.resolve(false),
      },
      store: {
        load: () => [{ id: "held", draft: { name: "Held", createdAt: 1000, stages: [] } }],
        save: () => undefined,
      },
      parse: (id, draft) => ({ id, ...(draft as RoutineDraft) }),
      newestFirst: (a, b) => b.createdAt - a.createdAt,
      // Never ready, so the save stays held on the device.
      whenReady: () => Promise.resolve(false),
    });
    const answer = () => {
      const read = reads.at(-1)!;
      act(() => {
        read.answer(
          Array.from({ length: Math.min(50, read.newest ?? 50) }, (_, i) => routine(i + 1)),
        );
      });
    };
    render(<ShownThroughOutbox outbox={outbox} />);
    answer();
    const list = () =>
      within(screen.getByRole("list", { name: "Routines" })).getAllByRole("listitem");
    expect(list()).toHaveLength(20);
    const showMore = screen.getByRole("button", { name: "Show more" });
    showMore.focus();
    fireEvent.click(showMore);
    expect(reads.map(({ newest }) => newest)).toEqual([21, 41]);
    expect(list()).toHaveLength(20);
    expect(screen.getByRole("button", { name: "Show more" })).toHaveFocus();
    answer();
    expect(list()).toHaveLength(40);
    expect(screen.getByRole("button", { name: "Show more" })).toHaveFocus();
  });
});
