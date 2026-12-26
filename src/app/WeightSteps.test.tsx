import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OtherTabsStatus } from "../account/application/ports";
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
import type { TrainingInProgressStore } from "../training/application/ports";
import { createLocalStorageTrainingInProgress } from "../training/infrastructure/localStorageTrainingInProgress";
import { createAppUpdater } from "../update/application/appUpdater";
import { UpdateProvider } from "../update/ui/UpdateProvider";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { App } from "./App";

/** The one subscription of the App to the weight steps (next-weight D8, D11). */

const languages = { get: () => "en" as const, set: () => undefined };

function openApp(weightSteps: WeightSteps, trainingInProgress?: TrainingInProgressStore) {
  const timer = {
    clock: { now: () => Date.UTC(2026, 11, 10) },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const tree = (otherTabs?: OtherTabsStatus) => (
    <I18nProvider store={languages} browserLanguages={["en"]}>
      <UpdateProvider updater={createAppUpdater(() => undefined)}>
        <App
          timer={timer}
          workouts={createFakeWorkoutLibrary("u1")}
          history={createFakeHistoryLog("u1")}
          muscleCorrections={createFakeMuscleCorrections("u1")}
          weightSteps={weightSteps}
          routines={createFakeRoutineLibrary("u1")}
          trainingInProgress={trainingInProgress}
          otherTabs={otherTabs}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>
  );
  const { rerender } = render(tree());
  return {
    /** Another tab starts ending the account's session. */
    tellOtherTabs: (status: OtherTabsStatus) => {
      rerender(tree(status));
    },
  };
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

describe("the next weight in training (next-weight S5, D5, D8)", () => {
  const openTraining = () => {
    tab(/^Profile/);
    press(/^Routines/);
    fireEvent.click(
      within(screen.getByRole("list", { name: "Routines" })).getByText(isolate("Push")),
    );
    press("Train \u2068Push\u2069");
  };
  const weight = () => screen.getByRole("textbox", { name: "Weight" });

  beforeEach(async () => {
    await createFakeHistoryLog("u1").add({
      routine: "Other",
      exercises: [{ name: "PRESS  banca", sets: [{ reps: 8, weight: 60, weightUnit: "kg" }] }],
      finishedAt: 1,
      activeMs: 1,
    });
  });

  it("uses the step kept in the account, and follows one changed elsewhere", async () => {
    const store = createFakeWeightSteps("u1");
    await store.save({ key: "press banca", step: 1, unit: "kg" });
    openApp(store);
    openTraining();
    expect(screen.getByText("Your weight step: 1 kg")).toBeInTheDocument();
    await act(() => store.save({ key: "press banca", step: 5, unit: "kg" }));
    press("Use 8 × 65 kg");
    expect(weight()).toHaveValue("65");
  });

  it("trains with the default, saying so, when the steps cannot be read", () => {
    localStorage.setItem(fakeWeightStepsReadKey("u1"), "failed");
    openApp(createFakeWeightSteps("u1"));
    openTraining();
    expect(
      screen.getByText("Weight step: 2.5 kg (default). We couldn't read yours yet."),
    ).toBeInTheDocument();
    press("Use 8 × 62.5 kg");
    press("Set done");
    expect(screen.getByRole("list", { name: "Sets done" })).toHaveTextContent("8 × 62.5 kg");
  });

  it("keeps nothing of what was applied: resumed after a reload, it is suggested again", async () => {
    const kept = createLocalStorageTrainingInProgress("u1");
    openApp(createFakeWeightSteps("u1"), kept);
    openTraining();
    const before = Object.entries(localStorage);
    press("Use 8 × 62.5 kg");
    expect(Object.entries(localStorage)).toEqual(before);

    cleanup();
    openApp(createFakeWeightSteps("u1"), createLocalStorageTrainingInProgress("u1"));
    press("Resume");
    expect(weight()).toHaveValue("60");
    expect(screen.getByRole("button", { name: "Use 8 × 62.5 kg" })).toBeInTheDocument();
  });

  it.each(["signingOut", "deletingAccount"] as const)(
    "cannot be used while another tab is %s, and what was applied stays",
    (status) => {
      const { tellOtherTabs } = openApp(createFakeWeightSteps("u1"));
      openTraining();
      const use = screen.getByRole("button", { name: "Use 8 × 62.5 kg" });
      expect(use.closest("[inert]")).toBeNull();
      tellOtherTabs(status);
      expect(use.closest("[inert]")).not.toBeNull();
      tellOtherTabs("idle");
      fireEvent.click(use);
      tellOtherTabs(status);
      expect(weight()).toHaveValue("62.5");
      expect(weight().closest("[inert]")).not.toBeNull();
    },
  );
});
