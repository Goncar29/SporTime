import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";
import type { HelpStore } from "../../help/application/ports";
import { HelpStoreProvider } from "../../help/ui/HelpStoreProvider";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { Routine } from "../domain/routine";
import { RoutineEditor } from "./RoutineEditor";

const LOCAL_LINK_ERROR = "Usa el enlace de un sitio web, no una dirección de red local o IP.";
const INVALID_LINK_ERROR = "Usa un enlace completo que empiece con https://.";

const renderSpanish = (routine: Routine | null) => {
  const onSave = vi.fn();
  render(
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <RoutineEditor routine={routine} onSave={onSave} onCancel={vi.fn()} />
    </I18nProvider>,
  );
  return { onSave, user: userEvent.setup() };
};

it("refuses to save a link to the local network or an IP address, with an error on the link", async () => {
  const { onSave, user } = renderSpanish(null);
  await user.type(screen.getByRole("textbox", { name: "Nombre de la rutina" }), "Empuje");
  await user.click(screen.getByRole("button", { name: "Agregar etapa" }));
  const link = screen.getByRole("textbox", { name: "Enlace" });
  // Pasted rather than typed: a key at a time re-renders the editor for each one, which made this
  // the suite's slowest test and let it pass 5 s on a busy machine.
  await user.click(link);
  await user.paste("https://192.168.0.1/video");

  expect(link).toHaveAttribute("aria-invalid", "true");
  expect(link).toHaveAccessibleDescription(LOCAL_LINK_ERROR);
  expect(screen.queryByText(INVALID_LINK_ERROR)).not.toBeInTheDocument();
  const save = screen.getByRole("button", { name: "Guardar rutina" });
  expect(save).toBeDisabled();
  await user.click(save);
  expect(onSave).not.toHaveBeenCalled();

  await user.clear(link);
  await user.paste("https://www.youtube.com/watch?v=abc");
  expect(link).toHaveAttribute("aria-invalid", "false");
  expect(screen.queryByText(LOCAL_LINK_ERROR)).not.toBeInTheDocument();
  await user.click(save);
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(onSave.mock.calls[0]![0].stages[0].exercises).toEqual([
    { link: "https://www.youtube.com/watch?v=abc" },
  ]);
});

it("shows a stored link to the local network with its error, and saves only once it is fixed", async () => {
  const { onSave, user } = renderSpanish({
    id: "r1",
    name: "Empuje",
    createdAt: 1_000,
    stages: [{ exercises: [{ name: "Remo", link: "https://router/admin" }] }],
  });
  const link = screen.getByRole("textbox", { name: "Enlace" });
  expect(link).toHaveValue("https://router/admin");
  expect(link).toHaveAttribute("aria-invalid", "true");
  expect(link).toHaveAccessibleDescription(LOCAL_LINK_ERROR);
  const save = screen.getByRole("button", { name: "Guardar cambios" });
  expect(save).toBeDisabled();
  await user.click(save);
  expect(onSave).not.toHaveBeenCalled();

  await user.clear(link);
  await user.click(save);
  expect(onSave).toHaveBeenCalledWith({
    name: "Empuje",
    createdAt: 1_000,
    stages: [{ exercises: [{ name: "Remo" }] }],
  });
});

it("still explains a link that is not https as before", async () => {
  const { onSave, user } = renderSpanish(null);
  await user.type(screen.getByRole("textbox", { name: "Nombre de la rutina" }), "Empuje");
  await user.click(screen.getByRole("button", { name: "Agregar etapa" }));
  const link = screen.getByRole("textbox", { name: "Enlace" });
  await user.type(link, "http://youtube.com");
  expect(link).toHaveAccessibleDescription(INVALID_LINK_ERROR);
  expect(screen.getByRole("button", { name: "Guardar rutina" })).toBeDisabled();
  expect(onSave).not.toHaveBeenCalled();
});

it("keeps who sent a received routine when it is edited (T26, S12)", async () => {
  const receivedFrom = { uid: "ana", name: "Ana", email: "ana@example.com" };
  const { onSave, user } = renderSpanish({
    id: "c1",
    name: "Piernas",
    createdAt: 1_750_000_000_000,
    stages: [],
    receivedFrom,
  });
  const name = screen.getByRole("textbox", { name: "Nombre de la rutina" });
  await user.clear(name);
  await user.type(name, "Mis piernas");
  await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(onSave).toHaveBeenCalledWith({
    name: "Mis piernas",
    createdAt: 1_750_000_000_000,
    stages: [],
    receivedFrom,
  });
});

it("isolates a stage's own name in its title and its remove button (L62)", () => {
  renderSpanish({
    id: "r1",
    name: "Piernas",
    createdAt: 1,
    stages: [{ name: "\u202eBloque", exercises: [] }, { exercises: [] }],
  });
  const named = screen.getByRole("group", { name: "\u202eBloque" });
  expect(named.querySelector("legend > bdi")?.textContent).toBe("\u202eBloque");
  expect(screen.getByRole("button", { name: "Quitar \u2068Bloque\u2069" })).toBeInTheDocument();
  // A stage without a name is called by its number, which is the app's own text.
  expect(screen.getByRole("group", { name: "Etapa 2" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Quitar Etapa 2" })).toBeInTheDocument();
});

describe("exercise name suggestions (T5, S7)", () => {
  const suggestionsOf = (input: HTMLElement) => {
    const id = input.getAttribute("list");
    const list = id === null ? null : document.getElementById(id);
    return list === null
      ? null
      : [...list.querySelectorAll("option")].map((option) => option.getAttribute("value"));
  };
  const renderWith = (exerciseNames?: readonly string[]) => {
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
        <RoutineEditor
          routine={{
            id: "r1",
            name: "Empuje",
            createdAt: 1,
            stages: [{ exercises: [{ name: "Remo" }, { repsMin: 8 }] }],
          }}
          exerciseNames={exerciseNames}
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />
      </I18nProvider>,
    );
    // An input with suggestions is a combobox.
    return screen.getAllByRole("combobox", { name: "Nombre del ejercicio" });
  };

  it("suggests the names already used on every exercise's name", () => {
    const inputs = renderWith(["Press banca", "Remo"]);
    expect(inputs).toHaveLength(2);
    for (const input of inputs) {
      expect(suggestionsOf(input)).toEqual(["Press banca", "Remo"]);
    }
  });

  it("suggests nothing without names, as before", () => {
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
        <RoutineEditor
          routine={{
            id: "r1",
            name: "Empuje",
            createdAt: 1,
            stages: [{ exercises: [{ name: "Remo" }] }],
          }}
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />
      </I18nProvider>,
    );
    const input = screen.getByRole("textbox", { name: "Nombre del ejercicio" });
    expect(input).not.toHaveAttribute("list");
    expect(document.querySelector("datalist")).toBeNull();
  });

  it("suggests nothing with an empty list either", () => {
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
        <RoutineEditor
          routine={{
            id: "r1",
            name: "Empuje",
            createdAt: 1,
            stages: [{ exercises: [{ name: "Remo" }] }],
          }}
          exerciseNames={[]}
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.getByRole("textbox", { name: "Nombre del ejercicio" })).not.toHaveAttribute(
      "list",
    );
    expect(document.querySelector("datalist")).toBeNull();
  });
});

describe("a copy of a routine (T6, S8)", () => {
  it("starts from the copy as a new routine, saved with a new creation time and no sender", async () => {
    const onSave = vi.fn();
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
        <RoutineEditor
          routine={null}
          template={{
            name: "Empuje (copia)",
            stages: [{ exercises: [{ name: "Remo", repsMin: 8 }] }],
          }}
          onSave={onSave}
          onCancel={vi.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Nueva rutina" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nombre de la rutina" })).toHaveValue(
      "Empuje (copia)",
    );
    const before = Date.now();
    await userEvent.setup().click(screen.getByRole("button", { name: "Guardar rutina" }));
    expect(onSave).toHaveBeenCalledWith({
      name: "Empuje (copia)",
      createdAt: expect.any(Number) as number,
      stages: [{ exercises: [{ name: "Remo", repsMin: 8 }] }],
    });
    expect(onSave.mock.calls[0]![0].createdAt).toBeGreaterThanOrEqual(before);
  });
});

describe("reordering exercises and grouping them (routine groups T4, S1-S4, S8, D2, D3)", () => {
  const LEG = "\u2068";
  const RIG = "\u2069";
  const named = (name: string) => `${LEG}${name}${RIG}`;
  const routineOf = (stages: Routine["stages"], groups?: Routine["groups"]): Routine => ({
    id: "r1",
    name: "Empuje",
    createdAt: 1_000,
    stages,
    ...(groups ? { groups } : {}),
  });
  const three = [{ exercises: [{ name: "Remo" }, { name: "Press" }, { name: "Sentadilla" }] }];
  const names = () =>
    screen
      .getAllByRole("textbox", { name: "Nombre del ejercicio" })
      .map((input) => (input as HTMLInputElement).value);

  it("moves an exercise with the keyboard, keeps focus on its button and saves the new order", async () => {
    const { onSave, user } = renderSpanish(routineOf(three));
    expect(screen.getByRole("button", { name: `Subir ${named("Remo")}` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Bajar ${named("Sentadilla")}` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Bajar ${named("Remo")}` })).toBeEnabled();

    screen.getByRole("button", { name: `Bajar ${named("Remo")}` }).focus();
    await user.keyboard("{Enter}");
    expect(names()).toEqual(["Press", "Remo", "Sentadilla"]);
    expect(screen.getByRole("button", { name: `Bajar ${named("Remo")}` })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent(`${named("Remo")}, posición 2 de 3`);

    await user.keyboard(" ");
    expect(names()).toEqual(["Press", "Sentadilla", "Remo"]);
    // At the end its down button is disabled: focus stays on the exercise, on its up button.
    expect(screen.getByRole("button", { name: `Bajar ${named("Remo")}` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Subir ${named("Remo")}` })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(onSave).toHaveBeenCalledWith({
      name: "Empuje",
      createdAt: 1_000,
      stages: [{ exercises: [{ name: "Press" }, { name: "Sentadilla" }, { name: "Remo" }] }],
    });
  });

  it("names the move buttons in English, and by number an exercise without a name", () => {
    render(
      <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["en-US"]}>
        <RoutineEditor
          routine={routineOf([{ exercises: [{ name: "Row" }, { repsMin: 8 }] }])}
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.getByRole("button", { name: `Move ${named("Row")} down` })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Move Exercise 2 up" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Group with next (\u2068Row\u2069)" })).toBeEnabled();
  });

  it("creates a superset, grows it into a circuit, checks its rounds and rest and saves it", async () => {
    const { onSave, user } = renderSpanish(routineOf(three));
    expect(
      screen.queryByRole("button", { name: /^Agrupar con el siguiente \(.*Sentadilla/ }),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: `Agrupar con el siguiente (${named("Remo")})` }),
    );
    const superset = screen.getByRole("group", { name: "Superserie A" });
    expect(within(superset).getByRole("textbox", { name: "Vueltas" })).toHaveValue("3");
    expect(within(superset).getByRole("textbox", { name: "Pausa tras cada vuelta" })).toHaveValue(
      "90''",
    );
    // D2: an exercise's own rest is not used inside a group, and says so.
    for (const rest of within(superset).getAllByRole("textbox", { name: "Pausa" })) {
      expect(rest).toHaveAccessibleDescription(
        "No se usa en el grupo: se descansa al terminar cada vuelta.",
      );
    }
    const outside = screen.getAllByRole("textbox", { name: "Pausa" })[2]!;
    expect(outside).not.toHaveAccessibleDescription();
    expect(within(superset).getAllByRole("textbox", { name: "Nombre del ejercicio" })).toHaveLength(
      2,
    );

    await user.click(
      screen.getByRole("button", { name: `Agrupar con el siguiente (${named("Press")})` }),
    );
    expect(screen.queryByRole("group", { name: "Superserie A" })).toBeNull();
    const circuit = screen.getByRole("group", { name: "Circuito A" });
    expect(screen.getByRole("group", { name: "Ejercicio 3 · A3" })).toBeInTheDocument();

    const rounds = within(circuit).getByRole("textbox", { name: "Vueltas" });
    await user.clear(rounds);
    await user.type(rounds, "25");
    expect(rounds).toHaveAttribute("aria-invalid", "true");
    expect(rounds).toHaveAccessibleDescription("Escribe de 1 a 20 vueltas.");
    const save = screen.getByRole("button", { name: "Guardar cambios" });
    expect(save).toBeDisabled();
    await user.clear(rounds);
    await user.type(rounds, "4");
    expect(rounds).toHaveAttribute("aria-invalid", "false");

    const rest = within(circuit).getByRole("textbox", { name: "Pausa tras cada vuelta" });
    await user.clear(rest);
    await user.type(rest, "2:00:00");
    expect(rest).toHaveAccessibleDescription(
      "Escribe de 0 a 3600 segundos, como 90, o minutos como 1:30.",
    );
    expect(save).toBeDisabled();
    await user.clear(rest);
    await user.type(rest, "2:00");
    expect(save).toBeEnabled();

    await user.click(save);
    expect(onSave).toHaveBeenCalledWith({
      name: "Empuje",
      createdAt: 1_000,
      stages: three,
      groups: [{ stage: 0, first: 0, last: 2, rounds: 4, restSeconds: 120 }],
    });
  });

  it("ungroups, leaving the exercises where they are", async () => {
    const { onSave, user } = renderSpanish(
      routineOf(three, [{ stage: 0, first: 1, last: 2, rounds: 3, restSeconds: 60 }]),
    );
    expect(screen.getByRole("group", { name: "Superserie A" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Desagrupar (Superserie A)" }));
    expect(screen.queryByRole("group", { name: "Superserie A" })).toBeNull();
    expect(names()).toEqual(["Remo", "Press", "Sentadilla"]);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(onSave).toHaveBeenCalledWith({ name: "Empuje", createdAt: 1_000, stages: three });
  });

  it("moves an exercise out of its group at the edge, which drops a group left with one", async () => {
    const { onSave, user } = renderSpanish(
      routineOf(three, [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 60 }]),
    );
    await user.click(screen.getByRole("button", { name: `Bajar ${named("Press")}` }));
    expect(screen.queryByRole("group", { name: "Superserie A" })).toBeNull();
    expect(names()).toEqual(["Remo", "Press", "Sentadilla"]);
    expect(screen.getByRole("status")).toHaveTextContent(`${named("Press")} salió de Superserie A`);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(onSave).toHaveBeenCalledWith({ name: "Empuje", createdAt: 1_000, stages: three });
  });

  it("removing an exercise or a stage keeps the other groups valid (D3)", async () => {
    const { onSave, user } = renderSpanish(
      routineOf(
        [
          { name: "Uno", exercises: [{ name: "Remo" }, { name: "Press" }] },
          { name: "Dos", exercises: [{ name: "Curl" }, { name: "Fondos" }, { name: "Plancha" }] },
        ],
        [
          { stage: 0, first: 0, last: 1, rounds: 2, restSeconds: 30 },
          { stage: 1, first: 0, last: 2, rounds: 4, restSeconds: 90 },
        ],
      ),
    );
    await user.click(screen.getByRole("button", { name: "Quitar \u2068Uno\u2069" }));
    const stage = screen.getByRole("group", { name: "Dos" });
    within(stage).getByRole("group", { name: "Circuito A" });
    await user.click(within(stage).getByRole("button", { name: "Quitar ejercicio 2" }));
    expect(screen.getByRole("group", { name: "Superserie A" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(onSave).toHaveBeenCalledWith({
      name: "Empuje",
      createdAt: 1_000,
      stages: [{ name: "Dos", exercises: [{ name: "Curl" }, { name: "Plancha" }] }],
      groups: [{ stage: 0, first: 0, last: 1, rounds: 4, restSeconds: 90 }],
    });
  });

  it("joins two groups into one when grouping the last of one with the first of the next", async () => {
    const { onSave, user } = renderSpanish(
      routineOf(
        [{ exercises: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }] }],
        [
          { stage: 0, first: 0, last: 1, rounds: 2, restSeconds: 30 },
          { stage: 0, first: 2, last: 3, rounds: 5, restSeconds: 90 },
        ],
      ),
    );
    expect(screen.getByRole("group", { name: "Superserie B" })).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: `Agrupar con el siguiente (${named("B")})` }),
    );
    expect(screen.getByRole("group", { name: "Circuito A" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(onSave.mock.calls[0]![0].groups).toEqual([
      { stage: 0, first: 0, last: 3, rounds: 2, restSeconds: 30 },
    ]);
  });

  it("letters two groups of a stage by their place, however they are listed, as the view does (T7)", () => {
    renderSpanish(
      routineOf(
        [
          {
            exercises: [
              { name: "Press" },
              { name: "Remo" },
              { name: "Fondos" },
              { name: "Curl" },
              { name: "Dominadas" },
            ],
          },
        ],
        // Listed out of order: the later group first.
        [
          { stage: 0, first: 3, last: 4, rounds: 2, restSeconds: 60 },
          { stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 90 },
        ],
      ),
    );
    const first = screen.getByRole("group", { name: "Superserie A" });
    const second = screen.getByRole("group", { name: "Superserie B" });
    const inside = (box: HTMLElement) =>
      within(box)
        .getAllByRole("textbox", { name: "Nombre del ejercicio" })
        .map((input) => (input as HTMLInputElement).value);
    expect(inside(first)).toEqual(["Press", "Remo"]);
    expect(inside(second)).toEqual(["Curl", "Dominadas"]);
    expect(within(first).getByRole("textbox", { name: "Vueltas" })).toHaveValue("3");
    expect(within(second).getByRole("textbox", { name: "Vueltas" })).toHaveValue("2");
    expect(screen.getByRole("group", { name: "Ejercicio 2 · A2" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Ejercicio 4 · B1" })).toBeInTheDocument();
    expect(names()).toEqual(["Press", "Remo", "Fondos", "Curl", "Dominadas"]);
  });
});

describe("help with supersets (feature-help T2, T5, S2, S3, S5, D2, D3, D8)", () => {
  /** The editor's one "?", for the routine and its supersets (S5, D8). */
  const HELP = "Ayuda: Rutinas y Superseries y circuitos";
  const helpButtons = () => screen.queryAllByRole("button", { name: /^Ayuda: / });
  const TIP =
    "¿Quieres hacer ejercicios seguidos? Usa «Agrupar con el siguiente» para armar una superserie.";
  /** A store kept in memory, as localStorage keeps it between visits. */
  const memoryStore = (initial: string | null = null) => {
    let stored = initial;
    const store: HelpStore = {
      get: () => stored,
      set: (state) => {
        stored = JSON.stringify(state);
      },
    };
    return { store, stored: () => stored };
  };
  const routineOf = (stages: Routine["stages"], groups?: Routine["groups"]): Routine => ({
    id: "r1",
    name: "Empuje",
    createdAt: 1_000,
    stages,
    ...(groups ? { groups } : {}),
  });
  const editor = (routine: Routine | null, store: HelpStore) => (
    <I18nProvider store={{ get: () => null, set: vi.fn() }} browserLanguages={["es-AR"]}>
      <HelpStoreProvider store={store}>
        <RoutineEditor routine={routine} onSave={vi.fn()} onCancel={vi.fn()} />
      </HelpStoreProvider>
    </I18nProvider>
  );
  const renderWith = (routine: Routine | null, store = memoryStore().store) => {
    const view = render(editor(routine, store));
    return { ...view, user: userEvent.setup() };
  };
  const stage = (name: string) => screen.getByRole("group", { name });
  const pair = { exercises: [{ name: "Press" }, { name: "Remo" }] };
  const single = { exercises: [{ name: "Curl" }] };

  it("has one ? in its header, which opens the routines and the supersets help, and none per stage", async () => {
    const { user } = renderWith(
      routineOf([pair, single, { exercises: [{ name: "Fondos" }, { name: "Dominadas" }] }]),
    );
    expect(helpButtons()).toHaveLength(1);
    const help = screen.getByRole("button", { name: HELP });
    expect(help).toHaveTextContent("?");
    // Beside the title, before any stage.
    expect(help.parentElement).toBe(
      screen.getByRole("heading", { level: 1, name: "Editar rutina" }).parentElement,
    );
    for (const name of ["Etapa 1", "Etapa 2", "Etapa 3"]) {
      expect(within(stage(name)).queryByRole("button", { name: /^Ayuda/ })).not.toBeInTheDocument();
    }

    await user.click(help);
    const dialog = screen.getByRole("dialog", { name: "Ayuda" });
    expect(
      within(dialog)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(["Rutinas", "Superseries y circuitos"]);
    const supersets = within(dialog).getByRole("region", { name: "Superseries y circuitos" });
    expect(supersets).toHaveTextContent("Toca «Agrupar con el siguiente» en el primero");
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(help).toHaveFocus();
  });

  it("shows the tip only in the first stage with 2 or more exercises and no group", () => {
    renderWith(
      routineOf(
        [single, pair, single, { exercises: [{ name: "A" }, { name: "B" }] }, pair],
        [{ stage: 1, first: 0, last: 1, rounds: 3, restSeconds: 90 }],
      ),
    );
    const tips = screen.getAllByRole("note");
    expect(tips).toHaveLength(1);
    expect(tips[0]).toHaveTextContent(TIP);
    expect(within(stage("Etapa 4")).getByRole("note")).toBe(tips[0]);
    // Right below the first exercise, by its "Agrupar con el siguiente" and "?".
    const [first, second] = within(stage("Etapa 4")).getAllByRole("group", {
      name: /^Ejercicio \d$/,
    });
    expect(first!.compareDocumentPosition(tips[0]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(tips[0]!.compareDocumentPosition(second!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows no tip when the stages have fewer than 2 exercises or a group", () => {
    const { unmount } = renderWith(routineOf([single, single]));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    unmount();
    renderWith(
      routineOf(
        [{ exercises: [{ name: "Press" }, { name: "Remo" }, { name: "Fondos" }] }],
        [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 90 }],
      ),
    );
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("follows the stages as they change: a second exercise shows it, a group moves it on", async () => {
    const { user } = renderWith(routineOf([single, pair]));
    expect(within(stage("Etapa 2")).getByRole("note")).toBeInTheDocument();
    await user.click(within(stage("Etapa 1")).getByRole("button", { name: "Agregar ejercicio" }));
    expect(screen.getAllByRole("note")).toHaveLength(1);
    expect(within(stage("Etapa 1")).getByRole("note")).toBeInTheDocument();
    await user.click(
      within(stage("Etapa 1")).getByRole("button", {
        name: "Agrupar con el siguiente (\u2068Curl\u2069)",
      }),
    );
    expect(screen.getAllByRole("note")).toHaveLength(1);
    expect(within(stage("Etapa 2")).getByRole("note")).toBeInTheDocument();
  });

  it("goes away for good with its ×, giving the focus to the stage's Agrupar con el siguiente", async () => {
    const memory = memoryStore();
    const { user, unmount } = renderWith(routineOf([pair, pair]), memory.store);
    await user.click(within(stage("Etapa 1")).getByRole("button", { name: "Cerrar sugerencia" }));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(
      within(stage("Etapa 1")).getByRole("button", {
        name: "Agrupar con el siguiente (\u2068Press\u2069)",
      }),
    ).toHaveFocus();
    expect(JSON.parse(memory.stored() ?? "null")).toEqual({
      tips: ["supersets-editor"],
      news: [],
    });
    // Nor in the next stage, nor when the editor opens again.
    await user.click(
      within(stage("Etapa 1")).getByRole("button", {
        name: "Agrupar con el siguiente (\u2068Press\u2069)",
      }),
    );
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    unmount();
    renderWith(routineOf([pair]), memory.store);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: HELP })).toBeInTheDocument();
  });

  it("keeps the one header ? in a new routine's editor, with no tip until a stage has 2 exercises", async () => {
    const { user } = renderWith(null);
    expect(helpButtons()).toEqual([screen.getByRole("button", { name: HELP })]);
    await user.click(screen.getByRole("button", { name: "Agregar etapa" }));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Agregar ejercicio" }));
    expect(screen.getByRole("note")).toBeInTheDocument();
    expect(helpButtons()).toEqual([screen.getByRole("button", { name: HELP })]);
  });
});
