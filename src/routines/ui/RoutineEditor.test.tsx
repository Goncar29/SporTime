import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";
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
