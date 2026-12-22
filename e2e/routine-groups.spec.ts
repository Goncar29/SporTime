import { expect, test, type Locator, type Page } from "@playwright/test";
import { openProgress, openTab } from "./helpers";

/** The fake signed-in user's routines and history (see fakeRoutineLibrary and fakeHistoryLog). */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const HISTORY_KEY = "sportime.fakeHistory.e2e-user";

/** Text the app isolates in accessible names and messages (U+2068/U+2069). */
const iso = (text: string) => `\u2068${text}\u2069`;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface StoredGroup {
  stage: number;
  first: number;
  last: number;
  rounds: number;
  restSeconds: number;
}

/**
 * Seeded for training (routine-groups S5): a superset of 2 rounds resting 60 s, a circuit of 2
 * rounds resting 30 s, and an exercise outside any group resting 45 s after each set. The grouped
 * exercises keep their own rest (120 s, 90 s), which training must not use (S4, D2).
 */
const GROUPED = {
  id: "groups",
  name: "Groups",
  createdAt: 1,
  stages: [
    {
      exercises: [
        { name: "Bench press", repsMin: 8, restSeconds: 120, weight: 60, weightUnit: "kg" },
        { name: "Row", repsMin: 10, restSeconds: 120, weight: 50, weightUnit: "kg" },
        { name: "Squat", repsMin: 5, restSeconds: 120, weight: 100, weightUnit: "kg" },
        { name: "Lunge", repsMin: 12, restSeconds: 90, weight: 20, weightUnit: "kg" },
        { name: "Plank", repsMin: 1 },
        { name: "Curl", repsMin: 12, restSeconds: 45, weight: 15, weightUnit: "kg" },
      ],
    },
  ],
  groups: [
    { stage: 0, first: 0, last: 1, rounds: 2, restSeconds: 60 },
    { stage: 0, first: 2, last: 4, rounds: 2, restSeconds: 30 },
  ] satisfies StoredGroup[],
};

/** Seeds the routines once per tab, so a reload keeps whatever the test changed since. */
async function seed(page: Page, routines: readonly object[]) {
  await page.addInitScript(
    ({ key, routines }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, JSON.stringify(routines));
        sessionStorage.setItem("seeded", "true");
      }
    },
    { key: ROUTINES_KEY, routines },
  );
}

interface StoredRoutine {
  id: string;
  name: string;
  stages: { exercises: { name?: string }[] }[];
  groups?: StoredGroup[];
}

/** What the fake store really holds, by routine name. */
const storedRoutine = (page: Page, name: string) =>
  page.evaluate(
    ({ key, name }) =>
      (JSON.parse(localStorage.getItem(key) ?? "[]") as StoredRoutine[]).find(
        (routine) => routine.name === name,
      ) ?? null,
    { key: ROUTINES_KEY, name },
  );
const storedNames = (routine: StoredRoutine | null) =>
  routine?.stages.map((stage) => stage.exercises.map(({ name }) => name));

/** No horizontal scroll on the page itself. */
async function fits(page: Page) {
  const { scroll, client } = await page.evaluate(() => {
    const root = document.scrollingElement!;
    return { scroll: root.scrollWidth, client: root.clientWidth };
  });
  expect(scroll).toBeLessThanOrEqual(client);
}

/** A routine's view, one entry per row: the group header, or the exercise and its cells. */
const viewRows = (page: Page) =>
  page
    .getByRole("table")
    .first()
    .evaluate((table) =>
      Array.from(table.querySelectorAll("tbody tr"), (row) =>
        Array.from(row.querySelectorAll("th, td"), (cell) =>
          (cell.textContent ?? "").replace(/\s+/g, " ").trim(),
        ),
      ),
    );

/** The detail's table in History: the exercise, then each set's reps and weight. */
const detailRows = (table: Locator) =>
  table.evaluate((element) =>
    Array.from(element.querySelectorAll("tbody tr"), (row) =>
      Array.from(row.querySelectorAll("td"), (cell) => {
        const items = cell.querySelectorAll("li");
        return items.length === 0
          ? (cell.textContent ?? "")
          : Array.from(items, (item) => item.textContent ?? "");
      }),
    ),
  );

test.describe("en español", () => {
  test.use({ locale: "es-AR" });

  /** An exercise of the editor, by its position, grouped (like "Ejercicio 1 · A1") or not. */
  const exercise = (page: Page, position: number) =>
    page.getByRole("group", { name: new RegExp(`^Ejercicio ${position}(?: · [A-Z]\\d+)?$`) });
  const box = (page: Page, title: string) => page.getByRole("group", { name: title, exact: true });
  const names = (page: Page) =>
    page
      .getByLabel("Nombre del ejercicio", { exact: true })
      .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
  /** What the editor said last to screen readers. */
  const announced = (page: Page, text: string) =>
    expect(
      page.getByRole("status").filter({ hasText: new RegExp(`^${escaped(text)}$`) }),
    ).toHaveCount(1);

  async function openRoutines(page: Page) {
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Iniciar/ })).toBeVisible();
    await openTab(page, "Perfil");
    await page.getByRole("button", { name: "Rutinas", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Rutinas" })).toBeVisible();
  }

  async function fillExercise(
    page: Page,
    position: number,
    values: { name: string; reps: string; rest?: string; weight?: string },
  ) {
    const row = exercise(page, position);
    await row.getByLabel("Nombre del ejercicio", { exact: true }).fill(values.name);
    await row.getByRole("textbox", { name: "Repeticiones", exact: true }).fill(values.reps);
    if (values.rest)
      await row.getByRole("textbox", { name: "Pausa", exact: true }).fill(values.rest);
    if (values.weight) {
      await row.getByRole("textbox", { name: "Peso", exact: true }).fill(values.weight);
    }
  }

  test("builds a superset and a circuit by reordering and grouping, shows them as A1/A2 with rounds and rest, edits and duplicates them (S1-S4, S8)", async ({
    page,
  }) => {
    await seed(page, []);
    await openRoutines(page);
    await page.getByRole("button", { name: "Nueva rutina" }).click();
    await page.getByRole("textbox", { name: "Nombre de la rutina" }).fill("Fuerza");
    await page.getByRole("button", { name: "Agregar etapa" }).click();
    const typed = [
      { name: "Press banca", reps: "8", rest: "120", weight: "60" },
      { name: "Sentadilla", reps: "5", rest: "120", weight: "100" },
      { name: "Remo", reps: "10", rest: "120", weight: "50" },
      { name: "Zancada", reps: "12", rest: "90", weight: "20" },
      { name: "Curl", reps: "12", rest: "45", weight: "15" },
      { name: "Plancha", reps: "1" },
    ];
    for (const [index, values] of typed.entries()) {
      if (index > 0) await page.getByRole("button", { name: "Agregar ejercicio" }).click();
      await fillExercise(page, index + 1, values);
    }

    // Help (feature-help D3, S5, D8): a stage with exercises and no group shows the supersets tip,
    // and the editor's one "?", in its header, opens the routines and the supersets help.
    const tip = page.getByRole("note").filter({ hasText: "Agrupar con el siguiente" });
    await expect(tip).toContainText("Usa «Agrupar con el siguiente» para armar una superserie.");
    await expect(page.getByRole("button", { name: /^Ayuda: / })).toHaveCount(1);
    const help = page.getByRole("button", { name: "Ayuda: Rutinas y Superseries y circuitos" });
    await help.click();
    const helpDialog = page.getByRole("dialog", { name: "Ayuda" });
    await expect(helpDialog.getByRole("heading", { level: 3 })).toHaveText([
      "Rutinas",
      "Superseries y circuitos",
    ]);
    await expect(helpDialog.getByRole("region", { name: "Superseries y circuitos" })).toContainText(
      "Para deshacerlo, toca «Desagrupar».",
    );
    await page.keyboard.press("Escape");
    await expect(helpDialog).toHaveCount(0);
    await expect(help).toBeFocused();
    await tip.getByRole("button", { name: "Cerrar sugerencia" }).click();
    await expect(page.getByRole("note")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: `Agrupar con el siguiente (${iso("Press banca")})` }),
    ).toBeFocused();

    // Reordering (S8), from the keyboard: Remo up to second place, the focus stays on its button.
    const upRemo = page.getByRole("button", { name: `Subir ${iso("Remo")}`, exact: true });
    await upRemo.focus();
    await page.keyboard.press("Enter");
    await announced(page, `${iso("Remo")}, posición 2 de 6`);
    await expect(upRemo).toBeFocused();
    // Curl down to the end: its Down is disabled there, so the focus moves to its Up.
    await page.getByRole("button", { name: `Bajar ${iso("Curl")}`, exact: true }).click();
    await announced(page, `${iso("Curl")}, posición 6 de 6`);
    await expect(page.getByRole("button", { name: `Bajar ${iso("Curl")}` })).toBeDisabled();
    await expect(page.getByRole("button", { name: `Subir ${iso("Curl")}` })).toBeFocused();
    await expect(page.getByRole("button", { name: `Subir ${iso("Press banca")}` })).toBeDisabled();
    expect(await names(page)).toEqual([
      "Press banca",
      "Remo",
      "Sentadilla",
      "Zancada",
      "Plancha",
      "Curl",
    ]);

    // A superset (S1, S2): two exercises; new groups start at 3 rounds and 90'' (S3, S4).
    await page
      .getByRole("button", { name: `Agrupar con el siguiente (${iso("Press banca")})` })
      .click();
    const supersetA = box(page, "Superserie A");
    await expect(supersetA.getByRole("textbox", { name: "Vueltas" })).toBeFocused();
    await expect(supersetA.getByRole("textbox", { name: "Vueltas" })).toHaveValue("3");
    await expect(supersetA.getByRole("textbox", { name: "Pausa tras cada vuelta" })).toHaveValue(
      "90''",
    );
    await expect(exercise(page, 1)).toHaveAccessibleName("Ejercicio 1 · A1");
    await expect(exercise(page, 2)).toHaveAccessibleName("Ejercicio 2 · A2");
    await supersetA.getByRole("textbox", { name: "Pausa tras cada vuelta" }).fill("60");

    // A circuit: grouped with the next twice, a superset that grows to three.
    await page
      .getByRole("button", { name: `Agrupar con el siguiente (${iso("Sentadilla")})` })
      .click();
    await expect(box(page, "Superserie B")).toBeVisible();
    await page
      .getByRole("button", { name: `Agrupar con el siguiente (${iso("Zancada")})` })
      .click();
    await expect(box(page, "Superserie B")).toHaveCount(0);
    const circuitB = box(page, "Circuito B");
    await expect(exercise(page, 5)).toHaveAccessibleName("Ejercicio 5 · B3");
    await expect(exercise(page, 6)).toHaveAccessibleName("Ejercicio 6");
    // Inside a group the exercise's own rest is kept, and said not to be used (S4, D2).
    await expect(
      page.getByText("No se usa en el grupo: se descansa al terminar cada vuelta."),
    ).toHaveCount(5);

    // Invalid rounds and rest are shown on the field and block Save (S3, S4, D2).
    const rounds = circuitB.getByRole("textbox", { name: "Vueltas" });
    const rest = circuitB.getByRole("textbox", { name: "Pausa tras cada vuelta" });
    const save = page.getByRole("button", { name: "Guardar rutina" });
    for (const wrong of ["0", "21", "dos"]) {
      await rounds.fill(wrong);
      await expect(circuitB.getByText("Escribe de 1 a 20 vueltas.")).toBeVisible();
      await expect(rounds).toHaveAttribute("aria-invalid", "true");
      await expect(save).toBeDisabled();
    }
    await rounds.fill("2");
    await expect(rounds).toHaveAttribute("aria-invalid", "false");
    for (const wrong of ["3601", ""]) {
      await rest.fill(wrong);
      await expect(
        circuitB.getByText("Escribe de 0 a 3600 segundos, como 90, o minutos como 1:30."),
      ).toBeVisible();
      await expect(rest).toHaveAttribute("aria-invalid", "true");
      await expect(save).toBeDisabled();
    }
    await rest.fill("30");
    await expect(save).toBeEnabled();
    expect(await storedRoutine(page, "Fuerza")).toBeNull();
    await save.click();
    await expect(page.getByRole("heading", { level: 1, name: "Rutinas" })).toBeVisible();

    // Stored: the exercises in their new order, the groups by position (D1).
    const saved = await storedRoutine(page, "Fuerza");
    expect(storedNames(saved)).toEqual([
      ["Press banca", "Remo", "Sentadilla", "Zancada", "Plancha", "Curl"],
    ]);
    expect(saved?.groups).toEqual([
      { stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 60 },
      { stage: 0, first: 2, last: 4, rounds: 2, restSeconds: 30 },
    ]);

    // The view: A1/A2 under each group's rounds and rest; a grouped exercise's rest is not used.
    await page.getByRole("button", { name: new RegExp(`^${iso("Fuerza")} `) }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Fuerza" })).toBeVisible();
    expect(await viewRows(page)).toEqual([
      ["Superserie A: 3 vueltas, pausa de 60'' tras cada vuelta"],
      ["A1 Press banca", "8", "—", "60 kg"],
      ["A2 Remo", "10", "—", "50 kg"],
      ["Circuito B: 2 vueltas, pausa de 30'' tras cada vuelta"],
      ["B1 Sentadilla", "5", "—", "100 kg"],
      ["B2 Zancada", "12", "—", "20 kg"],
      ["B3 Plancha", "1", "—", "—"],
      ["Curl", "12", "45''", "15 kg"],
    ]);
    // A grouped routine's view explains supersets with its "?" too (D2).
    await expect(
      page.getByRole("button", { name: "Ayuda: Superseries y circuitos" }),
    ).toBeVisible();

    // Edit: an exercise moved out of the circuit, which becomes a superset, then ungrouped.
    await page.getByRole("button", { name: `Editar ${iso("Fuerza")}`, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Editar rutina" })).toBeVisible();
    await expect(box(page, "Circuito B").getByRole("textbox", { name: "Vueltas" })).toHaveValue(
      "2",
    );
    await page.getByRole("button", { name: `Bajar ${iso("Plancha")}`, exact: true }).click();
    await announced(page, `${iso("Plancha")} salió de Circuito B`);
    await expect(box(page, "Circuito B")).toHaveCount(0);
    await expect(box(page, "Superserie B")).toBeVisible();
    await expect(exercise(page, 5)).toHaveAccessibleName("Ejercicio 5");
    await page.getByRole("button", { name: "Desagrupar (Superserie B)" }).click();
    await expect(box(page, "Superserie B")).toHaveCount(0);
    const joinSquat = page.getByRole("button", {
      name: `Agrupar con el siguiente (${iso("Sentadilla")})`,
    });
    await expect(joinSquat).toBeFocused();
    await expect(exercise(page, 3)).toHaveAccessibleName("Ejercicio 3");

    // An exercise moved into the superset joins it: a circuit of three.
    await page.getByRole("button", { name: `Subir ${iso("Sentadilla")}`, exact: true }).click();
    await announced(page, `${iso("Sentadilla")} entró en Circuito A`);
    const circuitA = box(page, "Circuito A");
    await expect(exercise(page, 3)).toHaveAccessibleName("Ejercicio 3 · A3");
    expect(await names(page)).toEqual([
      "Press banca",
      "Remo",
      "Sentadilla",
      "Zancada",
      "Plancha",
      "Curl",
    ]);

    // Invalid again: Save changes stays off and nothing is written.
    const saveChanges = page.getByRole("button", { name: "Guardar cambios" });
    await circuitA.getByRole("textbox", { name: "Vueltas" }).fill("");
    await expect(circuitA.getByText("Escribe de 1 a 20 vueltas.")).toBeVisible();
    await expect(saveChanges).toBeDisabled();
    await circuitA.getByRole("textbox", { name: "Vueltas" }).fill("4");
    await circuitA.getByRole("textbox", { name: "Pausa tras cada vuelta" }).fill("1:30");
    await circuitA.getByRole("textbox", { name: "Vueltas" }).focus();
    await expect(circuitA.getByRole("textbox", { name: "Pausa tras cada vuelta" })).toHaveValue(
      "90''",
    );
    expect(await storedRoutine(page, "Fuerza")).toEqual(saved);
    await saveChanges.click();
    await expect(page.getByRole("heading", { level: 1, name: "Fuerza" })).toBeVisible();
    await expect
      .poll(async () => (await storedRoutine(page, "Fuerza"))?.groups)
      .toEqual([{ stage: 0, first: 0, last: 2, rounds: 4, restSeconds: 90 }]);
    expect(await viewRows(page)).toEqual([
      ["Circuito A: 4 vueltas, pausa de 90'' tras cada vuelta"],
      ["A1 Press banca", "8", "—", "60 kg"],
      ["A2 Remo", "10", "—", "50 kg"],
      ["A3 Sentadilla", "5", "—", "100 kg"],
      ["Zancada", "12", "90''", "20 kg"],
      ["Plancha", "1", "—", "—"],
      ["Curl", "12", "45''", "15 kg"],
    ]);

    // Duplicate keeps the group (L8): its rounds and rest, saved with the copy.
    await page.getByRole("button", { name: `Duplicar ${iso("Fuerza")}`, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Nueva rutina" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Nombre de la rutina" })).toHaveValue(
      "Fuerza (copia)",
    );
    await expect(box(page, "Circuito A").getByRole("textbox", { name: "Vueltas" })).toHaveValue(
      "4",
    );
    await page.getByRole("button", { name: "Guardar rutina" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Rutinas" })).toBeVisible();
    const copy = await storedRoutine(page, "Fuerza (copia)");
    expect(copy?.groups).toEqual([{ stage: 0, first: 0, last: 2, rounds: 4, restSeconds: 90 }]);
    expect(storedNames(copy)).toEqual(storedNames(await storedRoutine(page, "Fuerza")));
    await page.getByRole("button", { name: new RegExp(`^${iso("Fuerza \\(copia\\)")} `) }).click();
    await expect(
      page.getByText("Circuito A: 4 vueltas, pausa de 90'' tras cada vuelta", { exact: true }),
    ).toBeVisible();
  });

  /** Every control stays inside the 320 px screen. */
  async function inside(controls: Locator[]) {
    for (const control of controls) {
      const area = (await control.boundingBox())!;
      expect(area.x).toBeGreaterThanOrEqual(0);
      expect(area.x + area.width).toBeLessThanOrEqual(320);
    }
  }

  test("the view of a grouped routine and training a group fit in 320 px (S1-S5)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await seed(page, [GROUPED]);
    await openRoutines(page);
    await page.getByRole("button", { name: new RegExp(`^${iso("Groups")} `) }).click();
    await expect(
      page.getByText("Superserie A: 2 vueltas, pausa de 60'' tras cada vuelta", { exact: true }),
    ).toBeVisible();
    await fits(page);
    await inside([page.getByRole("button", { name: "Ayuda: Superseries y circuitos" })]);

    await page.getByRole("button", { name: `Entrenar ${iso("Groups")}` }).click();
    await expect(page.getByRole("heading", { level: 2, name: "A1 Bench press" })).toBeVisible();
    await expect(page.getByText("Superserie A · vuelta 1 de 2", { exact: true })).toBeVisible();
    await fits(page);
    await page.getByRole("button", { name: "Serie hecha" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "A2 Row" })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveCount(0);
    await page.getByRole("button", { name: "Serie hecha" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await fits(page);
    await inside([
      page.getByRole("timer"),
      page.getByRole("button", { name: "Saltar descanso" }),
      page.getByRole("button", { name: "Serie hecha" }),
    ]);
  });

  test("the editor with groups and their errors fits in 320 px (S1-S4, S8)", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await seed(page, [GROUPED]);
    await openRoutines(page);
    await page.getByRole("button", { name: `Editar ${iso("Groups")}`, exact: true }).click();
    const circuit = box(page, "Circuito B");
    await expect(circuit).toBeVisible();
    await fits(page);
    await circuit.getByRole("textbox", { name: "Vueltas" }).fill("0");
    await expect(circuit.getByText("Escribe de 1 a 20 vueltas.")).toBeVisible();
    await fits(page);
    await inside([
      circuit.getByRole("textbox", { name: "Vueltas" }),
      circuit.getByRole("textbox", { name: "Pausa tras cada vuelta" }),
      page.getByRole("button", { name: "Desagrupar (Circuito B)" }),
      page.getByRole("button", { name: `Agrupar con el siguiente (${iso("Plank")})` }),
      page.getByRole("button", { name: `Bajar ${iso("Plank")}` }),
      page.getByRole("button", { name: "Ayuda: Rutinas y Superseries y circuitos" }),
    ]);
    // One "?" in the editor, in its header, and none by the stages' "Agrupar con el siguiente".
    await expect(page.getByRole("button", { name: /^Ayuda: / })).toHaveCount(1);
  });
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  const heading = (page: Page, name: string) =>
    page.getByRole("heading", { level: 2, name, exact: true });
  const round = (page: Page, text: string) => page.getByText(text, { exact: true });
  const setDone = (page: Page) => page.getByRole("button", { name: "Set done" });
  /** The current exercise's sets done, one entry per set. */
  const setsDone = (page: Page) =>
    page.getByRole("list", { name: "Sets done" }).getByRole("listitem");
  /** A rest of `seconds` just started: its clock shows it, or a second or two less. */
  async function restStarted(page: Page, seconds: number) {
    const clock = (left: number) =>
      `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
    await expect(page.getByRole("timer")).toHaveText(
      new RegExp(`^(${clock(seconds)}|${clock(seconds - 1)}|${clock(seconds - 2)})$`),
    );
    await page.getByRole("button", { name: "Skip rest" }).click();
    await expect(page.getByRole("timer")).toHaveCount(0);
  }
  /** A set done inside a round: the next exercise of the group follows with no rest. */
  async function noRest(page: Page) {
    await expect(page.getByRole("timer")).toHaveCount(0);
  }

  test("trains a superset and a circuit round by round, resting after each round, and History keeps every set flat (S4, S5, S7, D4, D5)", async ({
    page,
  }) => {
    await seed(page, [GROUPED]);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Start/ })).toBeVisible();
    await openTab(page, "Profile");
    await page.getByRole("button", { name: "Routines", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(`^${iso("Groups")} `) }).click();
    await page.getByRole("button", { name: `Train ${iso("Groups")}` }).click();

    // Superset A, round 1: the group's rest is shown, not the exercise's own 120''.
    await expect(heading(page, "A1 Bench press")).toBeVisible();
    await expect(round(page, "Superset A · round 1 of 2")).toBeVisible();
    await expect(page.getByText("Exercise 1 of 6", { exact: true })).toBeVisible();
    await expect(page.getByRole("term")).toContainText(["Rest after each round"]);
    await expect(page.getByRole("definition")).toContainText(["60''"]);
    await expect(page.getByRole("definition").filter({ hasText: "120''" })).toHaveCount(0);

    await setDone(page).click();
    await expect(heading(page, "A2 Row")).toBeVisible();
    await expect(round(page, "Superset A · round 1 of 2")).toBeVisible();
    await noRest(page);
    // The round closes: the group's rest, and back to A1 for round 2.
    await setDone(page).click();
    await expect(heading(page, "A1 Bench press")).toBeVisible();
    await expect(round(page, "Superset A · round 2 of 2")).toBeVisible();
    await expect(setsDone(page)).toHaveText(["Set 1: 8 × 60 kg"]);
    await restStarted(page, 60);
    await setDone(page).click();
    await expect(heading(page, "A2 Row")).toBeVisible();
    await expect(round(page, "Superset A · round 2 of 2")).toBeVisible();
    await noRest(page);
    // The last round closes: its rest, and on past the group.
    await setDone(page).click();
    await expect(heading(page, "B1 Squat")).toBeVisible();
    await expect(round(page, "Circuit B · round 1 of 2")).toBeVisible();
    await restStarted(page, 60);

    // Circuit B: B1 → B2 → B3 with no rest, 30'' after each round.
    for (const roundNumber of [1, 2]) {
      await expect(round(page, `Circuit B · round ${roundNumber} of 2`)).toBeVisible();
      await setDone(page).click();
      await expect(heading(page, "B2 Lunge")).toBeVisible();
      await noRest(page);
      await setDone(page).click();
      await expect(heading(page, "B3 Plank")).toBeVisible();
      await noRest(page);
      await setDone(page).click();
      await expect(heading(page, roundNumber === 1 ? "B1 Squat" : "Curl")).toBeVisible();
      await restStarted(page, 30);
    }

    // Outside any group, nothing moves and its own rest follows every set, as before.
    await expect(page.getByText(/ · round /)).toHaveCount(0);
    await expect(page.getByRole("definition")).toContainText(["45''"]);
    await setDone(page).click();
    await expect(heading(page, "Curl")).toBeVisible();
    await restStarted(page, 45);
    await setDone(page).click();
    await expect(heading(page, "Curl")).toBeVisible();
    await expect(setsDone(page)).toHaveText(["Set 1: 12 × 15 kg", "Set 2: 12 × 15 kg"]);
    await restStarted(page, 45);

    // Manual moves still work: back into the group, where each exercise has both rounds.
    await page.getByRole("button", { name: "Previous exercise" }).click();
    await expect(heading(page, "B3 Plank")).toBeVisible();
    await expect(setsDone(page)).toHaveText(["Set 1: 1", "Set 2: 1"]);

    await page.getByRole("button", { name: "Finish" }).click();
    await page
      .getByRole("alertdialog", { name: "Finish this training?" })
      .getByRole("button", { name: "Finish" })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "History" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Groups" })).toContainText(
      "6 exercises · 12 sets",
    );

    // Stored flat, exercise by exercise with all its sets: no groups in the session (S7, D5).
    const session = await page.evaluate(
      (key) => (JSON.parse(localStorage.getItem(key) ?? "[]") as object[])[0],
      HISTORY_KEY,
    );
    const sets = (reps: number, weight?: number) =>
      Array.from({ length: 2 }, () =>
        weight === undefined ? { reps } : { reps, weight, weightUnit: "kg" },
      );
    expect(session).toMatchObject({
      routine: "Groups",
      exercises: [
        { name: "Bench press", sets: sets(8, 60) },
        { name: "Row", sets: sets(10, 50) },
        { name: "Squat", sets: sets(5, 100) },
        { name: "Lunge", sets: sets(12, 20) },
        { name: "Plank", sets: sets(1) },
        { name: "Curl", sets: sets(12, 15) },
      ],
    });
    expect(Object.keys(session ?? {}).sort()).toEqual(
      ["activeMs", "exercises", "finishedAt", "id", "routine"].sort(),
    );

    // The session detail: one row per exercise, as for any routine.
    await page.getByRole("button", { name: new RegExp(`^Open ${iso("Groups")}, `) }).click();
    expect(await detailRows(page.getByRole("table", { name: "Exercises" }))).toEqual([
      ["Bench press", ["8", "8"], ["60 kg", "60 kg"]],
      ["Row", ["10", "10"], ["50 kg", "50 kg"]],
      ["Squat", ["5", "5"], ["100 kg", "100 kg"]],
      ["Lunge", ["12", "12"], ["20 kg", "20 kg"]],
      ["Plank", ["1", "1"], ["—", "—"]],
      ["Curl", ["12", "12"], ["15 kg", "15 kg"]],
    ]);
    await page.getByRole("button", { name: "Back", exact: true }).click();

    // Records are each exercise's, as always.
    await openProgress(page);
    const records = page.getByRole("region", { name: "Personal records" });
    for (const [name, heaviest] of [
      ["Bench press", "60 kg"],
      ["Row", "50 kg"],
      ["Squat", "100 kg"],
      ["Lunge", "20 kg"],
      ["Curl", "15 kg"],
    ]) {
      await expect(
        records.getByRole("listitem").filter({ hasText: new RegExp(`^${name}`) }),
      ).toContainText(`Heaviest: ${heaviest}`);
    }
  });
});
