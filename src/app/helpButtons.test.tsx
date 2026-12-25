import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFakeBodyLog } from "../body/infrastructure/fakeBodyLog";
import { createFakeContactStore } from "../contacts/infrastructure/fakeContactStore";
import { createFakeDirectoryListing } from "../directory/infrastructure/fakeDirectoryListing";
import type { HelpTopic } from "../help/domain/helpTopic";
import { createHistoryDraft } from "../history/domain/historyEntry";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import { createFakeMuscleCorrections } from "../history/infrastructure/fakeMuscleCorrections";
import { MESSAGES } from "../i18n/messages";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { createAppUpdater } from "../update/application/appUpdater";
import { UpdateProvider } from "../update/ui/UpdateProvider";
import { defaultConfig } from "../workouts/domain/workout";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { App } from "./App";

const me = { id: "me", name: "Carla", email: "carla@example.com", photoUrl: null };
const { help } = MESSAGES.es;

/** The app in Spanish, with every section offered and one routine and one session kept. */
async function setup() {
  const routines = createFakeRoutineLibrary("help");
  await routines.save({
    name: "Empuje",
    createdAt: 1,
    stages: [{ exercises: [{ name: "Press banca", repsMin: 8, restSeconds: 90 }] }],
  });
  const history = createFakeHistoryLog("help");
  await history.add(
    createHistoryDraft({
      config: defaultConfig("tabata"),
      activeElapsedMs: 240_000,
      markCount: 0,
      now: Date.now(),
    }),
  );
  const timer = {
    clock: { now: () => Date.now() },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    plateStore: { get: () => null, set: vi.fn() },
    bodyUnitsStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  render(
    <I18nProvider store={{ get: () => "es", set: vi.fn() }} browserLanguages={["es"]}>
      <UpdateProvider updater={createAppUpdater(() => undefined)}>
        <App
          timer={timer}
          workouts={createFakeWorkoutLibrary("help")}
          history={history}
          body={createFakeBodyLog("help")}
          routines={routines}
          muscleCorrections={createFakeMuscleCorrections("help")}
          directory={createFakeDirectoryListing(me)}
          contactStore={createFakeContactStore(me.id)}
          ownEmail={me.email}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>,
  );
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const helpButtons = () => screen.queryAllByRole("button", { name: /^Ayuda: / });

/** The screen's one "?" is named after its topic and opens that topic's help, which closes. */
function expectHelpFor(topic: HelpTopic) {
  const { title, summary } = help.topics[topic];
  expect(helpButtons()).toHaveLength(1);
  const button = screen.getByRole("button", { name: `Ayuda: ${title}` });
  fireEvent.click(button);
  const dialog = screen.getByRole("dialog", { name: title });
  expect(dialog).toHaveAccessibleDescription(summary);
  fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(button).toHaveFocus();
}

describe("a help button on each feature's screen (feature-help T4, S4, D2)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("Timer: timers, and none while a workout runs", async () => {
    await setup();
    expectHelpFor("timers");
    click(/^Iniciar/);
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(helpButtons()).toHaveLength(0);
  });

  it("Guardados: saved workouts", async () => {
    await setup();
    click("Guardados");
    expectHelpFor("savedWorkouts");
  });

  it("Historial: history and calendar on Sesiones and Calendario, progress on Progreso", async () => {
    await setup();
    click("Historial");
    expectHelpFor("history");
    click("Calendario");
    expectHelpFor("history");
    click("Progreso");
    expectHelpFor("progress");
  });

  it("Perfil: your data, and no help for the language", async () => {
    await setup();
    click("Perfil");
    expectHelpFor("data");
    expect(
      screen.queryByRole("button", { name: `Ayuda: ${help.topics.language.title}` }),
    ).not.toBeInTheDocument();
  });

  it("Configuración: sound and voice", async () => {
    await setup();
    click("Perfil");
    click("Configuración");
    expectHelpFor("sound");
  });

  it("Rutinas: routines; the routine editor: one ? for routines and supersets (T5, S5, D8)", async () => {
    await setup();
    click("Perfil");
    click("Rutinas");
    expectHelpFor("routines");
    click("Nueva rutina");
    expect(helpButtons()).toHaveLength(1);
    const button = screen.getByRole("button", {
      name: `Ayuda: ${help.topics.routines.title} y ${help.topics.supersets.title}`,
    });
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "Ayuda" });
    expect(
      within(dialog)
        .getAllByRole("region")
        .map((region) => region.textContent),
    ).toEqual([
      expect.stringContaining(help.topics.routines.summary),
      expect.stringContaining(help.topics.supersets.summary),
    ]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(button).toHaveFocus();
  });

  it("training a routine: training, in its header", async () => {
    await setup();
    click("Perfil");
    click("Rutinas");
    click(/^\u2068Empuje\u2069 /);
    click("Entrenar \u2068Empuje\u2069");
    expect(screen.getByRole("heading", { level: 1, name: "Empuje" })).toBeInTheDocument();
    expectHelpFor("training");
    // In the header, away from Serie hecha and the rest's countdown.
    expect(helpButtons()[0]!.closest("header")).not.toBeNull();
  });

  it("Calculadora de discos: plates", async () => {
    await setup();
    click("Perfil");
    click("Calculadora de discos");
    expectHelpFor("plates");
  });

  it("Mi cuerpo: my body", async () => {
    await setup();
    click("Perfil");
    click("Mi cuerpo");
    expectHelpFor("body");
  });

  it("Mis ejercicios: my exercises", async () => {
    await setup();
    click("Perfil");
    click("Mis ejercicios");
    await act(() => Promise.resolve());
    expectHelpFor("myExercises");
  });

  it("Contactos and Mi QR de contacto: contacts and sharing", async () => {
    await setup();
    click("Perfil");
    click(/^Contactos/);
    expectHelpFor("contacts");
    click("Volver");
    click("Mi QR de contacto");
    await screen.findByRole("heading", { level: 1, name: "Mi QR de contacto" });
    await act(() => Promise.resolve());
    expectHelpFor("contacts");
  });
});
