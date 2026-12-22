import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { Routine } from "../domain/routine";
import { RoutineView } from "./RoutineView";

it("shows a stage's table in Spanish, with the weight's decimal comma", () => {
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <RoutineView
        routine={{
          id: "r1",
          name: "Empuje",
          createdAt: 1_000,
          stages: [
            {
              exercises: [
                {
                  name: "Press banca",
                  repsMin: 8,
                  repsMax: 10,
                  restSeconds: 90,
                  weight: 62.5,
                  weightUnit: "kg",
                },
              ],
            },
          ],
        }}
        errors={[]}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    </I18nProvider>,
  );
  const table = screen.getByRole("table", { name: "Etapa 1" });
  for (const name of ["Ejercicio", "Repeticiones", "Pausa", "Peso"]) {
    expect(within(table).getByRole("columnheader", { name })).toBeInTheDocument();
  }
  // A phone too narrow for "Repeticiones" shows "Reps"; screen readers keep the full word.
  const reps = within(table).getByRole("columnheader", { name: "Repeticiones" });
  expect(within(reps).getByText("Reps")).toHaveAttribute("aria-hidden", "true");
  expect(
    within(table)
      .getAllByRole("cell")
      .map((cell) => cell.textContent),
  ).toEqual(["Press banca", "8 - 10", "90''", "62,5 kg"]);
  expect(screen.getByRole("button", { name: "Editar \u2068Empuje\u2069" })).toBeInTheDocument();
});

it("isolates every text the routine holds, so none can reorder what is around it (L62)", () => {
  const onShare = vi.fn();
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <RoutineView
        routine={{
          id: "r1",
          name: "\u202eEmpuje",
          notes: "Calentar",
          createdAt: 1_000,
          stages: [
            {
              name: "Bloque",
              notes: "Sin prisa",
              exercises: [
                {
                  name: "Press",
                  repsMin: 8,
                  notes: "Lento",
                  link: "https://www.youtube.com/watch?v=abc",
                },
              ],
            },
          ],
        }}
        errors={[]}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
        onShare={onShare}
      />
    </I18nProvider>,
  );
  const title = screen.getByRole("heading", { level: 1 });
  expect(title.textContent).toBe("\u202eEmpuje");
  expect(title.querySelector("bdi")?.textContent).toBe("\u202eEmpuje");
  for (const text of ["Calentar", "Bloque", "Sin prisa", "Press", "Lento"]) {
    expect(screen.getByText(text).tagName, text).toBe("BDI");
  }
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Bloque");
  expect(screen.getByRole("table", { name: "Bloque" })).toBeInTheDocument();
  for (const name of ["Editar", "Eliminar", "Compartir"]) {
    expect(screen.getByRole("button", { name: `${name} \u2068Empuje\u2069` })).toBeInTheDocument();
  }
  expect(
    screen.getByRole("link", { name: "Ver youtube.com (\u2068Press\u2069)" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Eliminar \u2068Empuje\u2069" }));
  expect(
    screen.getByRole("alertdialog", { name: '¿Eliminar "\u2068Empuje\u2069"?' }),
  ).toBeInTheDocument();
});

/** A cell as screen readers read it, without the short header only narrow phones show. */
const spokenText = (cell: HTMLElement) => {
  const copy = cell.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => {
    hidden.remove();
  });
  return copy.textContent;
};

const renderSpanish = (stages: Parameters<typeof RoutineView>[0]["routine"]["stages"]) =>
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <RoutineView
        routine={{ id: "r1", name: "Empuje", createdAt: 1_000, stages }}
        errors={[]}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
      />
    </I18nProvider>,
  );

it("puts an icon link right after the exercise's name, without a column of its own", () => {
  renderSpanish([
    {
      exercises: [
        { name: "Press banca", repsMin: 10, link: "https://www.youtube.com/watch?v=abc" },
        { name: "Remo", repsMin: 8, notes: "Lento" },
      ],
    },
  ]);
  const table = screen.getByRole("table", { name: "Etapa 1" });
  expect(within(table).getAllByRole("columnheader").map(spokenText)).toEqual([
    "Ejercicio",
    "Repeticiones",
  ]);
  const link = within(table).getByRole("link", {
    name: "Ver youtube.com (\u2068Press banca\u2069)",
  });
  // Only an icon shows: no text to squeeze the exercise's name.
  expect(link.textContent).toBe("");
  expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(link).toHaveAttribute("title", "youtube.com");
  expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=abc");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const rows = within(table).getAllByRole("row");
  // Header, Press banca, Remo, Remo's notes below it.
  expect(
    rows.map((row) => [...row.children].map((cell) => spokenText(cell as HTMLElement))),
  ).toEqual([["Ejercicio", "Repeticiones"], ["Press banca", "10"], ["Remo", "8"], ["Lento"]]);
  expect(rows[1]?.firstElementChild).toContainElement(link);
});

it("names the link without an exercise name by its site only", () => {
  renderSpanish([{ exercises: [{ repsMin: 10, link: "https://youtu.be/abc" }] }]);
  expect(screen.getByRole("link", { name: "Ver youtu.be" })).toBeInTheDocument();
});

it("gives a stage with links the same columns as one without", () => {
  renderSpanish([
    { exercises: [{ name: "Press banca", repsMin: 10, link: "https://youtu.be/abc" }] },
    { exercises: [{ name: "Remo", repsMin: 8 }] },
  ]);
  for (const name of ["Etapa 1", "Etapa 2"]) {
    const table = screen.getByRole("table", { name });
    expect(within(table).getAllByRole("columnheader").map(spokenText)).toEqual([
      "Ejercicio",
      "Repeticiones",
    ]);
    expect(
      within(table)
        .getAllByRole("row")
        .map((row) => row.children.length),
    ).toEqual([2, 2]);
  }
});

it("shows no link for an unsafe one, nor for a stored link to the local network or an IP address", () => {
  renderSpanish([
    {
      exercises: [
        { name: "Remo", repsMin: 8, link: "https://192.168.0.1/video" },
        { name: "Curl", link: "https://router/admin" },
        { name: "Press", link: "javascript:alert(1)" },
      ],
    },
  ]);
  const table = screen.getByRole("table", { name: "Etapa 1" });
  expect(within(table).queryByRole("link")).not.toBeInTheDocument();
  expect(within(table).getAllByRole("columnheader").map(spokenText)).toEqual([
    "Ejercicio",
    "Repeticiones",
  ]);
});

it("offers Compartir only when sharing is possible, and hands it the routine", () => {
  const onShare = vi.fn();
  const routine = { id: "r1", name: "Piernas", createdAt: 1_000, stages: [] };
  const view = (share?: typeof onShare) => (
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <RoutineView
        routine={routine}
        errors={[]}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
        onShare={share}
      />
    </I18nProvider>
  );
  const { rerender } = render(view());
  expect(
    screen.queryByRole("button", { name: "Compartir \u2068Piernas\u2069" }),
  ).not.toBeInTheDocument();
  rerender(view(onShare));
  const button = screen.getByRole("button", { name: "Compartir \u2068Piernas\u2069" });
  expect(button.textContent).toBe("Compartir");
  button.click();
  expect(onShare).toHaveBeenCalledWith(routine);
});

it("offers Duplicar only when it can be done, and hands it the routine (T6, S8)", () => {
  const onDuplicate = vi.fn();
  const routine = { id: "r1", name: "Piernas", createdAt: 1_000, stages: [] };
  const view = (duplicate?: typeof onDuplicate) => (
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <RoutineView
        routine={routine}
        errors={[]}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
        onDuplicate={duplicate}
      />
    </I18nProvider>
  );
  const { rerender } = render(view());
  expect(
    screen.queryByRole("button", { name: "Duplicar \u2068Piernas\u2069" }),
  ).not.toBeInTheDocument();
  rerender(view(onDuplicate));
  const button = screen.getByRole("button", { name: "Duplicar \u2068Piernas\u2069" });
  expect(button.textContent).toBe("Duplicar");
  button.click();
  expect(onDuplicate).toHaveBeenCalledWith(routine);
});

describe("a routine received from a contact (T26, S12)", () => {
  const receivedRoutine = (receivedFrom?: { uid: string; name: string; email: string }) => ({
    id: "r1",
    name: "Piernas",
    createdAt: 1_000,
    stages: [],
    ...(receivedFrom === undefined ? {} : { receivedFrom }),
  });

  const renderIn = (language: "en-US" | "es-AR", routine: ReturnType<typeof receivedRoutine>) => {
    const onEdit = vi.fn();
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={[language]}>
        <RoutineView
          routine={routine}
          errors={[]}
          onBack={vi.fn()}
          onEdit={onEdit}
          onRemove={vi.fn()}
        />
      </I18nProvider>,
    );
    return { onEdit };
  };

  it("says who sent it, with the name isolated and the email always shown", () => {
    renderIn("es-AR", receivedRoutine({ uid: "ana", name: "Ana", email: "ana@example.com" }));
    const sender = screen.getByText("Recibida de \u2068Ana\u2069 (\u2068ana@example.com\u2069)");
    expect(sender.tagName).toBe("BDI");
  });

  it("says it in English too", () => {
    renderIn("en-US", receivedRoutine({ uid: "ana", name: "Ana", email: "ana@example.com" }));
    expect(
      screen.getByText("Received from \u2068Ana\u2069 (\u2068ana@example.com\u2069)"),
    ).toBeInTheDocument();
  });

  it("shows only the email when the sender has no name, or one that shows nothing", () => {
    renderIn("es-AR", receivedRoutine({ uid: "ana", name: " \u200b ", email: "ana@example.com" }));
    expect(screen.getByText("Recibida de \u2068ana@example.com\u2069")).toBeInTheDocument();
  });

  it("keeps a name with bidi controls from reordering the email around it", () => {
    renderIn(
      "en-US",
      receivedRoutine({ uid: "ana", name: "\u202eecilA", email: "ana@example.com" }),
    );
    expect(
      screen.getByText("Received from \u2068ecilA\u2069 (\u2068ana@example.com\u2069)"),
    ).toBeInTheDocument();
  });

  it("is the user's own to edit, sender included", () => {
    const routine = receivedRoutine({ uid: "ana", name: "Ana", email: "ana@example.com" });
    const { onEdit } = renderIn("en-US", routine);
    fireEvent.click(screen.getByRole("button", { name: "Edit \u2068Piernas\u2069" }));
    expect(onEdit).toHaveBeenCalledWith(routine);
  });

  it("says nothing about a sender on the user's own routines", () => {
    renderIn("en-US", receivedRoutine());
    expect(screen.queryByText(/Received from/)).not.toBeInTheDocument();
  });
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

it("keeps texts with a stray isolate end from reordering labels, dialog and sender (L64 B1)", () => {
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <RoutineView
        routine={{
          id: "c9",
          name: "Piernas\u2069\u202e",
          createdAt: 1,
          stages: [
            {
              exercises: [
                { name: "Press\u2069\u202e", repsMin: 8, link: "https://www.youtube.com/x" },
              ],
            },
          ],
          receivedFrom: { uid: "ana", name: "Ana\u2069\u202e", email: "ana@example.com" },
        }}
        errors={[]}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
        onShare={vi.fn()}
      />
    </I18nProvider>,
  );
  const labels = [...document.querySelectorAll("[aria-label]")].map((element) =>
    element.getAttribute("aria-label"),
  );
  expect(labels).toEqual([
    "Editar \u2068Piernas\u2069",
    "Eliminar \u2068Piernas\u2069",
    "Compartir \u2068Piernas\u2069",
    "Ver youtube.com (\u2068Press\u2069)",
  ]);
  labels.forEach(expectSealed);
  const sender = screen.getByText(/^Recibida de/);
  expectSealed(sender.textContent);
  expect(sender.textContent).toBe("Recibida de \u2068Ana\u2069 (\u2068ana@example.com\u2069)");

  fireEvent.click(screen.getByRole("button", { name: "Eliminar \u2068Piernas\u2069" }));
  const dialog = screen.getByRole("alertdialog");
  const title = dialog.querySelector(`#${CSS.escape(dialog.getAttribute("aria-labelledby")!)}`);
  expectSealed(title!.textContent);
  expect(title!.textContent).toBe('¿Eliminar "\u2068Piernas\u2069"?');
});

describe("the sender's Google photo (T29 W3)", () => {
  const photo = "https://lh3.googleusercontent.com/a/ana=s96-c";
  const renderWith = (receivedFrom: Routine["receivedFrom"]) =>
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
        <RoutineView
          routine={{ id: "r1", name: "Piernas", createdAt: 1, stages: [], receivedFrom }}
          errors={[]}
          onBack={vi.fn()}
          onEdit={vi.fn()}
          onRemove={vi.fn()}
        />
      </I18nProvider>,
    );

  it("is shown next to the name and email, which stay as text", () => {
    const { container } = renderWith({ uid: "ana", name: "Ana", email: "ana@example.com", photo });
    const line = screen.getByText("Received from \u2068Ana\u2069 (\u2068ana@example.com\u2069)");
    const image = container.querySelector("img");
    expect(image).toHaveAttribute("src", photo);
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(line.parentElement).toContainElement(image);
  });

  it("is the name's initial without a photo, or with one not on googleusercontent.com", () => {
    for (const other of [undefined, "https://example.com/ana.png"]) {
      const { container, unmount } = renderWith({
        uid: "ana",
        name: "ana",
        email: "ana@example.com",
        ...(other === undefined ? {} : { photo: other }),
      });
      expect(container.querySelector("img")).toBeNull();
      const line = screen.getByText("Received from \u2068ana\u2069 (\u2068ana@example.com\u2069)");
      const initial = within(line.parentElement!).getByText("A");
      expect(initial).toHaveAttribute("aria-hidden", "true");
      unmount();
    }
  });

  it("is the email's initial when the sender has no name", () => {
    renderWith({ uid: "bob", name: "", email: "bob@example.com" });
    const line = screen.getByText("Received from \u2068bob@example.com\u2069");
    expect(within(line.parentElement!).getByText("B")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Train (T2, S1)", () => {
  const routine: Routine = { id: "r1", name: "Empuje", createdAt: 1_000, stages: [] };
  const renderView = (onTrain?: (routine: Routine) => void) =>
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
        <RoutineView
          routine={routine}
          errors={[]}
          onBack={vi.fn()}
          onEdit={vi.fn()}
          onRemove={vi.fn()}
          onTrain={onTrain}
        />
      </I18nProvider>,
    );

  it("is offered in Spanish and starts training the routine", () => {
    const onTrain = vi.fn();
    renderView(onTrain);
    const train = screen.getByRole("button", { name: "Entrenar \u2068Empuje\u2069" });
    expect(train.textContent).toBe("Entrenar");
    fireEvent.click(train);
    expect(onTrain).toHaveBeenCalledWith(routine);
  });

  it("is not offered without onTrain", () => {
    renderView();
    expect(screen.queryByRole("button", { name: /^Entrenar/ })).not.toBeInTheDocument();
  });
});

describe("groups (routine groups T4, S1-S4, D2)", () => {
  const routine: Routine = {
    id: "r1",
    name: "Empuje",
    createdAt: 1_000,
    stages: [
      {
        exercises: [
          { name: "Press", repsMin: 8, restSeconds: 60 },
          { name: "Remo", repsMin: 10, restSeconds: 45 },
          { name: "Fondos", repsMin: 12 },
          { name: "Curl", repsMin: 12, restSeconds: 30 },
        ],
      },
    ],
    groups: [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 90 }],
  };
  const renderIn = (language: "es-AR" | "en-US", value: Routine) =>
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={[language]}>
        <RoutineView
          routine={value}
          errors={[]}
          onBack={vi.fn()}
          onEdit={vi.fn()}
          onRemove={vi.fn()}
        />
      </I18nProvider>,
    );

  it("labels grouped exercises A1, A2 under a header with rounds and rest; the rest stay as they were", () => {
    renderIn("es-AR", routine);
    const table = screen.getByRole("table", { name: "Etapa 1" });
    const header = within(table).getByRole("rowheader");
    expect(header).toHaveTextContent("Superserie A: 3 vueltas, pausa de 90'' tras cada vuelta");
    expect(within(table).getAllByRole("cell").map(spokenText)).toEqual([
      "A1 Press",
      "8",
      // D2: inside a group an exercise's own rest is not used.
      "—",
      "A2 Remo",
      "10",
      "—",
      "Fondos",
      "12",
      "—",
      "Curl",
      "12",
      "30''",
    ]);
    // The table still scrolls on its own on the narrowest phones.
    expect(table.parentElement?.className).toMatch(/tableScroll/);
  });

  it("says a circuit and one round in English", () => {
    renderIn("en-US", {
      ...routine,
      groups: [{ stage: 0, first: 1, last: 3, rounds: 1, restSeconds: 0 }],
    });
    expect(screen.getByRole("rowheader")).toHaveTextContent(
      "Circuit A: 1 round, 0'' rest after each round",
    );
    const cells = screen.getAllByRole("cell").map(spokenText);
    expect(cells.filter((_, index) => index % 3 === 0)).toEqual([
      "Press",
      "A1 Remo",
      "A2 Fondos",
      "A3 Curl",
    ]);
  });

  it("shows two groups of a stage by their place, however they are listed (T7)", () => {
    renderIn("es-AR", {
      ...routine,
      stages: [
        {
          exercises: [
            { name: "Press", repsMin: 8 },
            { name: "Remo", repsMin: 10 },
            { name: "Fondos", repsMin: 12 },
            { name: "Curl", repsMin: 12 },
            { name: "Dominadas", repsMin: 6 },
          ],
        },
      ],
      // Listed out of order: the later group first.
      groups: [
        { stage: 0, first: 3, last: 4, rounds: 2, restSeconds: 60 },
        { stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 90 },
      ],
    });
    const table = screen.getByRole("table", { name: "Etapa 1" });
    const headers = within(table).getAllByRole("rowheader");
    expect(headers).toHaveLength(2);
    expect(headers[0]).toHaveTextContent("Superserie A: 3 vueltas, pausa de 90'' tras cada vuelta");
    expect(headers[1]).toHaveTextContent("Superserie B: 2 vueltas, pausa de 60'' tras cada vuelta");
    const cells = within(table).getAllByRole("cell").map(spokenText);
    expect(cells.filter((_, index) => index % 2 === 0)).toEqual([
      "A1 Press",
      "A2 Remo",
      "Fondos",
      "B1 Curl",
      "B2 Dominadas",
    ]);
  });
});

describe("help with supersets (feature-help T2, S2, S3, D2)", () => {
  const view = (value: Routine) =>
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
        <RoutineView
          routine={value}
          errors={[]}
          onBack={vi.fn()}
          onEdit={vi.fn()}
          onRemove={vi.fn()}
        />
      </I18nProvider>,
    );
  const exercises = [{ name: "Press" }, { name: "Row" }, { name: "Dips" }];

  it("puts a ? by the stage with a group, which opens the supersets help", () => {
    view({
      id: "r1",
      name: "Push",
      createdAt: 1_000,
      stages: [{ exercises }, { name: "Finisher", exercises }],
      groups: [{ stage: 1, first: 0, last: 1, rounds: 3, restSeconds: 90 }],
    });
    const help = screen.getByRole("button", { name: "Help: Supersets and circuits" });
    expect(help).toHaveTextContent("?");
    // By the grouped stage's title, outside its table, whose headers stay as they were.
    expect(help.parentElement).toBe(
      screen.getByRole("heading", { level: 2, name: "Finisher" }).parentElement,
    );
    expect(
      within(screen.getByRole("table", { name: "Finisher" })).getByRole("rowheader"),
    ).toHaveTextContent(/^Superset A: 3 rounds, 90'' rest after each round$/);
    fireEvent.click(help);
    expect(screen.getByRole("dialog", { name: "Supersets and circuits" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(help).toHaveFocus();
  });

  it("offers no ? on a routine without groups", () => {
    view({ id: "r1", name: "Push", createdAt: 1_000, stages: [{ exercises }] });
    expect(screen.queryByRole("button", { name: /^Help:/ })).not.toBeInTheDocument();
  });
});
