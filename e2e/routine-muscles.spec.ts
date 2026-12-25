import { expect, test, type Page } from "@playwright/test";
import { openTab } from "./helpers";

/** The fake signed-in user's stores (see fakeRoutineLibrary and fakeMuscleCorrections). */
const ROUTINES_KEY = "sportime.fakeRoutines.e2e-user";
const CORRECTIONS_KEY = "sportime.fakeExerciseMuscles.e2e-user";

const ISOLATE = (name: string) => `\u2068${name}\u2069`;
/** As long as a name can be, with nowhere to break it. */
const LONGEST = "Supercalifragilisticoespialidosoextremos";
const PUSH = {
  id: "push",
  name: "Push",
  createdAt: 1,
  stages: [{ exercises: [{ name: "Press banca" }, { name: "Malabares" }, { name: LONGEST }] }],
  groups: [{ stage: 0, first: 0, last: 1, rounds: 3, restSeconds: 90 }],
};

const TEXT = {
  en: {
    profile: "Profile",
    routines: "Routines",
    editRoutine: `Edit ${ISOLATE("Push")}`,
    exercise: (position: number) => new RegExp(`^Exercise ${position}( |$)`),
    name: "Exercise name",
    notes: "Notes",
    remove: "Remove exercise 3",
    edit: (name: string) => `Edit ${ISOLATE(name)}'s muscles`,
    sheet: (name: string) => `Muscles of “${ISOLATE(name)}”`,
    press: ["Primary: Chest", "Secondary: Shoulders, Triceps", "automatic"],
    unknown: ["not recognised"],
    corrected: ["Primary: Forearms", "yours"],
    forearms: "Forearms",
    primary: "Primary",
    save: "Save",
    saveChanges: "Save changes",
    title: "My exercises",
  },
  es: {
    profile: "Perfil",
    routines: "Rutinas",
    editRoutine: `Editar ${ISOLATE("Push")}`,
    exercise: (position: number) => new RegExp(`^Ejercicio ${position}( |$)`),
    name: "Nombre del ejercicio",
    notes: "Comentarios",
    remove: "Quitar ejercicio 3",
    edit: (name: string) => `Editar músculos de ${ISOLATE(name)}`,
    sheet: (name: string) => `Músculos de «${ISOLATE(name)}»`,
    press: ["Principal: Pecho", "Secundario: Hombros, Tríceps", "automático"],
    unknown: ["no reconocido"],
    corrected: ["Principal: Antebrazos", "tuyo"],
    forearms: "Antebrazos",
    primary: "Principal",
    save: "Guardar",
    saveChanges: "Guardar cambios",
    title: "Mis ejercicios",
  },
} as const;

const stored = (page: Page, list: string) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name) ?? "[]") as unknown[], list);

/** Neither the page nor an open dialog scrolls sideways, at the narrowest and at a common width. */
async function fits(page: Page) {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 640 });
    const overflow = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('fieldset, [role="dialog"]')].map(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    );
    expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
  }
}

for (const language of ["en", "es"] as const) {
  test.describe(`the muscles in the routine editor (muscle-map T4b, D13), ${language}`, () => {
    test.use({
      locale: language === "en" ? "en-US" : "es-AR",
      viewport: { width: 320, height: 640 },
    });
    const t = TEXT[language];

    test("follow the name typed, and are corrected with Enter in the sheet without saving the routine; it all fits 320 and 390 px", async ({
      page,
    }) => {
      await page.addInitScript(
        ([name, value]) => {
          if (sessionStorage.getItem("seeded")) return;
          localStorage.setItem(name!, value!);
          sessionStorage.setItem("seeded", "true");
        },
        [ROUTINES_KEY, JSON.stringify([PUSH])],
      );
      await page.goto("/");
      await openTab(page, t.profile);
      await page.getByRole("button", { name: t.routines, exact: true }).click();
      await page.getByRole("button", { name: t.editRoutine, exact: true }).click();
      const row = (position: number) => page.getByRole("group", { name: t.exercise(position) });
      const line = (position: number) => row(position).locator("[data-part]");
      const pencil = (position: number, name: string) =>
        row(position).getByRole("button", { name: t.edit(name), exact: true });
      await expect(line(1)).toHaveText([...t.press]);
      await expect(line(3)).toHaveText([...t.unknown]);
      await fits(page);
      // The ✎ is no smaller than the × next to it.
      const box = async (position: number, name: string) =>
        (await row(position).getByRole("button", { name, exact: true }).boundingBox())!;
      const [edit, remove] = [await box(3, t.edit(LONGEST)), await box(3, t.remove)];
      expect(edit.width).toBeGreaterThanOrEqual(remove.width);
      expect(edit.height).toBeGreaterThanOrEqual(remove.height);

      const name = row(3).getByLabel(t.name);
      await name.fill("");
      await expect(line(3)).toHaveCount(0);
      await name.pressSequentially("press banca");
      await expect(line(3)).toHaveText([...t.press]);
      await expect(name).toBeFocused();
      const notes = page.getByRole("textbox", { name: t.notes, exact: true });
      await notes.fill("Sin apuro");

      await pencil(2, "Malabares").click();
      const sheet = page.getByRole("dialog", { name: t.sheet("Malabares") });
      const forearms = sheet
        .getByRole("group", { name: t.forearms, exact: true })
        .getByRole("radio", { name: t.primary, exact: true });
      await forearms.check();
      await fits(page);
      // Enter sends the sheet's form, never the routine's.
      await forearms.press("Enter");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(line(2)).toHaveText([...t.corrected]);
      await expect(pencil(2, "Malabares")).toBeFocused();
      await expect(notes).toHaveValue("Sin apuro");
      expect(await stored(page, ROUTINES_KEY)).toEqual([PUSH]);
      expect(await stored(page, CORRECTIONS_KEY)).toEqual([
        expect.objectContaining({ primary: ["forearms"], secondary: [] }),
      ]);
      await fits(page);

      // My exercises has it too, and the routine is saved as before.
      await page.getByRole("button", { name: t.saveChanges }).click();
      expect(await stored(page, ROUTINES_KEY)).toEqual([
        {
          ...PUSH,
          notes: "Sin apuro",
          stages: [
            {
              exercises: [{ name: "Press banca" }, { name: "Malabares" }, { name: "press banca" }],
            },
          ],
        },
      ]);
      await openTab(page, t.profile);
      await page.getByRole("button", { name: t.title, exact: true }).click();
      await expect(
        page.getByRole("listitem").filter({ hasText: "Malabares" }).locator("[data-part]"),
      ).toHaveText(["Malabares", ...t.corrected]);
    });
  });
}
