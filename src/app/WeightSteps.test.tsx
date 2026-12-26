import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { WeightSteps } from "../history/application/ports";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import { createFakeMuscleCorrections } from "../history/infrastructure/fakeMuscleCorrections";
import {
  createFakeWeightSteps,
  fakeWeightStepsReadKey,
} from "../history/infrastructure/fakeWeightSteps";
import { isolate } from "../i18n/messages/isolate";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { createAppUpdater } from "../update/application/appUpdater";
import { UpdateProvider } from "../update/ui/UpdateProvider";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { App } from "./App";

/** The one subscription of the App to the weight steps (next-weight D8, D11). */

const languages = { get: () => "en" as const, set: () => undefined };

function openApp(weightSteps: WeightSteps) {
  const timer = {
    clock: { now: () => Date.UTC(2026, 11, 10) },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  render(
    <I18nProvider store={languages} browserLanguages={["en"]}>
      <UpdateProvider updater={createAppUpdater(() => undefined)}>
        <App
          timer={timer}
          workouts={createFakeWorkoutLibrary("u1")}
          history={createFakeHistoryLog("u1")}
          muscleCorrections={createFakeMuscleCorrections("u1")}
          weightSteps={weightSteps}
          routines={createFakeRoutineLibrary("u1")}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>,
  );
}
const tab = (name: RegExp) => {
  fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name }));
};
const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};

beforeEach(async () => {
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await createFakeRoutineLibrary("u1").save({
    name: "Push",
    stages: [{ exercises: [{ name: "Press banca", repsMin: 8 }] }],
    createdAt: 1,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("reads the steps once, and again after a failed read when training or My exercises opens", async () => {
  const store = createFakeWeightSteps("u1");
  const subscribe = vi.spyOn(store, "subscribe");
  const failRead = () => {
    act(() => {
      localStorage.setItem(fakeWeightStepsReadKey("u1"), "failed");
      window.dispatchEvent(new StorageEvent("storage", { key: fakeWeightStepsReadKey("u1") }));
      localStorage.removeItem(fakeWeightStepsReadKey("u1"));
    });
  };
  openApp(store);
  expect(subscribe).toHaveBeenCalledTimes(1);
  tab(/^Profile/);
  press("My exercises");
  await screen.findByText("Press banca");
  // One subscription for the whole App: a screen that opens starts none while it can be read.
  expect(subscribe).toHaveBeenCalledTimes(1);

  tab(/^Timer/);
  failRead();
  expect(subscribe).toHaveBeenCalledTimes(1);
  tab(/^Profile/);
  press("My exercises");
  expect(subscribe).toHaveBeenCalledTimes(2);

  tab(/^Profile/);
  failRead();
  press(/^Routines/);
  fireEvent.click(
    within(screen.getByRole("list", { name: "Routines" })).getByText(isolate("Push")),
  );
  expect(subscribe).toHaveBeenCalledTimes(2);
  press("Train \u2068Push\u2069");
  expect(subscribe).toHaveBeenCalledTimes(3);
});
