import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OtherTabsStatus } from "../../../account/application/ports";
import { App } from "../../../app/App";
import { isolate } from "../../../i18n/messages/isolate";
import { I18nProvider } from "../../../i18n/ui/I18nProvider";
import { createAppUpdater } from "../../../update/application/appUpdater";
import { UpdateProvider } from "../../../update/ui/UpdateProvider";
import { createFakeWorkoutLibrary } from "../../../workouts/infrastructure/fakeWorkoutLibrary";
import { createFakeHistoryLog } from "../../infrastructure/fakeHistoryLog";
import { createFirestoreMuscleCorrections } from "../../infrastructure/firestoreMuscleCorrections";
import { createLocalStorageMuscleCorrectionOutbox } from "../../infrastructure/muscleCorrectionOutboxStores";
import { device } from "../../infrastructure/testing/deviceFirestore";
import { useExerciseCorrections } from "./useExerciseCorrections";

/**
 * No silent loss (muscle-map D12), with the parts as they run together: the real Firestore
 * adapter, its outbox on localStorage, the hook and the whole App, over a Firestore in memory
 * that starts up late, goes offline and refuses like the real one.
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("../../infrastructure/testing/deviceFirestore")).firestoreModule,
);

const NOW = new Date(2026, 11, 10, 12).getTime();
const PUSH = {
  id: "push",
  routine: "Push",
  exercises: ["Press banca", "Malabares"].map((name) => ({ name, sets: [{ reps: 8 }] })),
  finishedAt: new Date(2026, 11, 9, 18).getTime(),
  activeMs: 1_800_000,
};
const at = (key: string) => `users/u1/exerciseMuscles/${key}`;
/** Press banca is guessed as chest, with triceps and shoulders; nobody guesses Malabares. */
const PRESS = at("press banca");
const JUGGLING = at("malabares");
const muscles = (primary: string[], secondary: string[] = []) => ({ primary, secondary });
const stored = (path: string) => {
  const data = device.stored(path);
  return data && { primary: data.primary, secondary: data.secondary };
};

/** Lets everything asked for so far happen, answers of the server included. */
const settle = () =>
  act(async () => {
    for (let round = 0; round < 8; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });
const now = async (change: () => void) => {
  act(change);
  await settle();
};

const newStore = () => {
  const outbox = createLocalStorageMuscleCorrectionOutbox("u1");
  const store = createFirestoreMuscleCorrections({} as never, "u1", {
    store: outbox.store,
    refused: outbox.refused,
    whenReady: device.whenStarted,
  });
  return { outbox, store };
};

/** Loads the app as a page of this device, with Push open. */
function openPage(language: "en" | "es" = "en") {
  localStorage.setItem("sportime.fakeHistory.u1", JSON.stringify([PUSH]));
  const { outbox, store } = newStore();
  const subscribe = vi.spyOn(store, "subscribe");
  const languages = { get: () => language, set: () => undefined };
  const timer = {
    clock: { now: () => NOW },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const workouts = createFakeWorkoutLibrary("u1");
  const history = createFakeHistoryLog("u1");
  const updater = createAppUpdater(() => undefined);
  const app = (otherTabs: OtherTabsStatus) => (
    <I18nProvider store={languages} browserLanguages={["en"]}>
      <UpdateProvider updater={updater}>
        <App
          timer={timer}
          workouts={workouts}
          history={history}
          muscleCorrections={store}
          otherTabs={otherTabs}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>
  );
  const { rerender } = render(app("idle"));
  openPush(language);
  return {
    outbox,
    store,
    subscribe,
    otherTabs: (status: OtherTabsStatus) => {
      rerender(app(status));
    },
  };
}

const tab = (name: RegExp) => {
  fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name }));
};
const openPush = (language: "en" | "es" = "en") => {
  tab(language === "en" ? /^History/ : /^Historial/);
  const open = language === "en" ? "Open" : "Abrir";
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${open} ${isolate("Push")}`) }));
};
/** Closes the page and loads it again on the same device. */
const reload = (options?: { stalled?: boolean }) => {
  cleanup();
  device.reload(options);
  return openPage();
};

const map = () => within(screen.getByRole("region", { name: "Muscles worked" }));
const step = (name: string) =>
  map().getAllByRole("button", { name })[0]!.getAttribute("data-intensity");
const review = () => {
  fireEvent.click(map().getByRole("button", { name: "Review this session's muscles" }));
};
const list = () => within(screen.getByRole("dialog", { name: "Review this session's muscles" }));
/** What the list says of where each exercise's muscles come from. */
const origins = () =>
  [...screen.getByRole("dialog").querySelectorAll('[data-part="source"]')].map(
    ({ textContent }) => textContent,
  );
const openSheet = (name: string) => {
  review();
  fireEvent.click(list().getByRole("button", { name: `Edit ${isolate(name)}'s muscles` }));
};
const sheet = () => within(screen.getByRole("dialog"));
const button = (name: string) => sheet().queryByRole("button", { name });
const mark = (muscle: string, option: string) => {
  const group = sheet().getByRole("group", { name: muscle });
  fireEvent.click(within(group).getByRole("radio", { name: option }));
};
const marked = (muscle: string) =>
  within(sheet().getByRole("group", { name: muscle }))
    .getAllByRole<HTMLInputElement>("radio")
    .find(({ checked }) => checked)?.parentElement!.textContent;
const press = (name: string) => {
  fireEvent.click(sheet().getByRole("button", { name }));
};
const alerts = () => screen.queryAllByRole("alert").map(({ textContent }) => textContent);
const onDevice = () =>
  Object.keys(localStorage).filter((name) => name.startsWith("sportime.outbox.exerciseMuscles"));

const LOADING = "Reading your corrections…";
const FAILED = "Your corrections could not be read, so this exercise cannot be edited yet.";
const LIST_FAILED = "Your corrections could not be read, so this is only what the app detected.";
const UNCHECKED =
  "Not connected to the server: if you corrected this exercise on another device, saving replaces that correction.";
const CHANGED = "This exercise's correction changed while you were editing: saving replaces it.";
const DETECTED = "Use what the app detected";
const REFUSED =
  "The server refused the change. Update the app; if it keeps happening, write to us.";
const unsaved = (name: string) => `The change to ${isolate(name)}'s muscles was not saved.`;

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("an edit never starts from a guess that may hide a stored correction (D12 a)", () => {
  it("keeps what was stored when the sheet was opened before the corrections arrived", async () => {
    device.serverSets(PRESS, muscles(["calves"], ["abs"]));
    device.reload({ stalled: true });
    openPage();
    openSheet("Press banca");
    await now(() => {
      device.start();
    });
    mark("Biceps", "Secondary");
    press("Save");
    await settle();
    expect(stored(PRESS)).toEqual(muscles(["calves"], ["biceps", "abs"]));
  });

  it("waits while they load, says so, and gives the focus to the first choice once they arrive", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    device.reload({ stalled: true });
    openPage();
    openSheet("Press banca");
    await settle();
    expect(sheet().getByRole("status")).toHaveTextContent(LOADING);
    expect(sheet().queryAllByRole("radio")).toEqual([]);
    expect(button("Save")).toBeNull();
    expect(button(DETECTED)).toBeNull();
    expect(button("Back")).toHaveFocus();
    await now(() => {
      device.start();
    });
    expect(sheet().queryByText(LOADING)).toBeNull();
    expect(marked("Calves")).toBe("Primary");
    expect(marked("Chest")).toBe("No");
    expect(button("Save")).toBeInTheDocument();
    expect(
      within(sheet().getByRole("group", { name: "Chest" })).getByLabelText("No"),
    ).toHaveFocus();
  });

  it("still waits when this device only knows its own unsent corrections", async () => {
    device.reload({ stalled: true });
    const { store } = openPage();
    await now(() => {
      void store.save({ key: "malabares", primary: ["forearms"], secondary: [] });
    });
    expect(step("Forearms")).toBe("4");
    openSheet("Press banca");
    expect(sheet().getByRole("status")).toHaveTextContent(LOADING);
    expect(button("Save")).toBeNull();
  });

  it("warns, offline on a device that never synced, that saving replaces one made elsewhere", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    device.goOffline();
    openPage();
    await settle();
    openSheet("Press banca");
    // Firestore's cache answers with an empty list: known here, never confirmed.
    expect(sheet().getByText(UNCHECKED)).toBeInTheDocument();
    expect(marked("Chest")).toBe("Primary");
    expect(sheet().getByRole("button", { name: "Save" })).toHaveAccessibleDescription(UNCHECKED);
    // The server then answers: the warning goes and the sheet follows what is stored.
    await now(() => {
      device.goOnline();
    });
    expect(sheet().queryByText(UNCHECKED)).toBeNull();
    expect(marked("Calves")).toBe("Primary");
    expect(marked("Chest")).toBe("No");
  });

  it("takes the warning away when the server confirms that nothing was stored", async () => {
    device.goOffline();
    openPage();
    await settle();
    openSheet("Press banca");
    expect(sheet().getByText(UNCHECKED)).toBeInTheDocument();
    await now(() => {
      device.goOnline();
    });
    expect(sheet().queryByText(UNCHECKED)).toBeNull();
    expect(marked("Chest")).toBe("Primary");
  });

  it("offline, edits a correction this device knows without a warning, and sends it later", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    openPage();
    await settle();
    await now(() => {
      device.goOffline();
    });
    openSheet("Press banca");
    expect(sheet().queryByText(UNCHECKED)).toBeNull();
    mark("Abs", "Secondary");
    press("Save");
    await settle();
    expect(stored(PRESS)).toEqual(muscles(["calves"]));
    await now(() => {
      device.goOnline();
    });
    expect(stored(PRESS)).toEqual(muscles(["calves"], ["abs"]));
  });

  it("follows another device's change while open, keeps what was touched and says so", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    openPage();
    await settle();
    openSheet("Press banca");
    // Nothing touched: it just follows.
    await now(() => {
      device.serverSets(PRESS, muscles(["glutes"]));
    });
    expect(marked("Glutes")).toBe("Primary");
    expect(marked("Calves")).toBe("No");
    expect(sheet().queryByText(CHANGED)).toBeNull();
    mark("Abs", "Primary");
    expect(sheet().queryByText(CHANGED)).toBeNull();
    await now(() => {
      device.serverSets(PRESS, muscles(["biceps"], ["abs"]));
    });
    expect(marked("Abs")).toBe("Primary");
    expect(marked("Biceps")).toBe("Primary");
    expect(marked("Glutes")).toBe("No");
    expect(sheet().getByText(CHANGED)).toBeInTheDocument();
    press("Save");
    await settle();
    expect(stored(PRESS)).toEqual(muscles(["biceps", "abs"]));
  });

  it("does not repaint for news that change neither the corrections nor how they are known", async () => {
    const { store } = newStore();
    const seen: unknown[] = [];
    store.subscribe(
      (...told) => {
        seen.push(told);
      },
      () => undefined,
    );
    await settle();
    device.goOffline();
    await settle();
    void store.save({ key: "remo", ...muscles(["biceps"]) } as never);
    await settle();
    device.goOnline();
    await settle();
    const remo = { key: "remo", ...muscles(["biceps"]) };
    expect(seen).toEqual([
      [[], "server"],
      [[], "cache"],
      [[remo], "cache"],
      [[remo], "server"],
    ]);
    // Firestore told more: every change of what is still on its way is one of its news.
    expect(device.snapshotsTold()).toBeGreaterThan(2);
  });
});

describe("the session's list while the corrections are not read (D12 a)", () => {
  it("says they are loading, and where the muscles come from only once they arrive", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    device.reload({ stalled: true });
    const { store } = openPage();
    // One this device holds unsent is known, but not whether the others hide one.
    await now(() => {
      void store.save({ key: "malabares", primary: ["forearms"], secondary: [] });
    });
    review();
    expect(list().getByRole("status").textContent).toBe(LOADING);
    expect(origins()).toEqual([]);
    expect(list().getByText("Press banca")).toBeInTheDocument();
    await now(() => {
      device.start();
    });
    expect(list().queryByRole("status")).toBeNull();
    expect(origins()).toEqual(["yours", "yours"]);
  });

  it("says they could not be read, and reads them again from there", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    const { subscribe } = openPage();
    await settle();
    review();
    expect(origins()).toEqual(["yours", "not recognised"]);
    expect(list().queryByRole("button", { name: "Try again" })).toBeNull();
    await now(() => {
      device.failReads();
    });
    expect(list().getByRole("alert").textContent).toBe(LIST_FAILED);
    expect(origins()).toEqual([]);
    list().getByRole("button", { name: "Try again" }).focus();
    press("Try again");
    expect(list().getByRole("status").textContent).toBe(LOADING);
    expect(origins()).toEqual([]);
    // Its button went: the focus stays in the dialog, where it starts.
    expect(button(`Edit ${isolate("Press banca")}'s muscles`)).toHaveFocus();
    await settle();
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(list().queryByRole("alert")).toBeNull();
    expect(origins()).toEqual(["yours", "not recognised"]);
  });

  it("keeps saying where they come from when only this device's copy answers", async () => {
    device.goOffline();
    openPage();
    await settle();
    review();
    expect(origins()).toEqual(["automatic", "not recognised"]);
    expect(list().queryByRole("status")).toBeNull();
  });
});

describe("a failed read (D12 b)", () => {
  it("cannot be edited over, and can be tried again from the sheet", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    const { subscribe } = openPage();
    await settle();
    openSheet("Press banca");
    mark("Abs", "Secondary");
    await now(() => {
      device.failReads();
    });
    expect(sheet().getByRole("alert")).toHaveTextContent(FAILED);
    expect(sheet().queryAllByRole("radio")).toEqual([]);
    expect(button("Save")).toBeNull();
    expect(button("Try again")).toHaveFocus();
    press("Try again");
    expect(sheet().getByRole("status")).toHaveTextContent(LOADING);
    expect(button("Back")).toHaveFocus();
    await settle();
    expect(subscribe).toHaveBeenCalledTimes(2);
    // What was touched before the failure is still there, over what is stored.
    expect(marked("Calves")).toBe("Primary");
    expect(marked("Abs")).toBe("Secondary");
    press("Save");
    await settle();
    expect(stored(PRESS)).toEqual(muscles(["calves"], ["abs"]));
  });

  it("stays failed when a change made here finishes, and opening History reads again", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    const { subscribe } = openPage();
    await settle();
    await now(() => {
      device.goOffline();
    });
    openSheet("Malabares");
    mark("Forearms", "Primary");
    press("Save");
    act(() => {
      device.failReads();
    });
    // The outbox tells what it holds again as the save leaves it: not an answer to the read.
    await now(() => {
      device.goOnline();
    });
    press("Close");
    tab(/^Profile/);
    openPush();
    await settle();
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(step("Calves")).toBe("4");
    expect(step("Forearms")).toBe("4");
  });

  it("reads again after a save, which is never taken for an answer", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    const { store } = newStore();
    const subscribe = vi.spyOn(store, "subscribe");
    const { result } = renderHook(() => useExerciseCorrections(store, { shown: true }));
    await settle();
    await now(() => {
      device.failReads();
    });
    expect(result.current).toMatchObject({ state: "failed", list: [] });
    act(() => {
      result.current!.save("Malabares", { primary: ["forearms"], secondary: [] });
    });
    expect(result.current!.state).toBe("loading");
    await settle();
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(result.current!.state).toBe("confirmed");
    expect(result.current!.list.map(({ key }) => key)).toEqual(["malabares", "press banca"]);
  });

  it("stays failed while the outbox still tells what it holds", async () => {
    const { store } = newStore();
    const { result } = renderHook(() => useExerciseCorrections(store, { shown: true }));
    await settle();
    await now(() => {
      device.failReads();
    });
    // Another part of the app saves: the store tells its listeners, the failed one included.
    await now(() => {
      void store.save({ key: "remo", primary: ["biceps"], secondary: [] });
    });
    expect(result.current).toMatchObject({ state: "failed", list: [] });
  });
});

describe("going back to the app's guess is durable (D12 c)", () => {
  it("survives a reload during a stalled start-up, hides the correction meanwhile, and is sent", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    openPage();
    await settle();
    // The next page's start-up stalls, so what it asks of Firestore is only in its memory.
    const { store } = reload({ stalled: true });
    await now(() => {
      void store.save({ key: "press banca", primary: ["glutes"], secondary: [] });
    });
    expect(step("Glutes")).toBe("4");
    await now(() => {
      void store.remove("press banca");
    });
    expect(step("Glutes")).toBe("0");
    expect(step("Chest")).toBe("4");
    reload({ stalled: true });
    await settle();
    expect(device.taken()).toEqual([]);
    await now(() => {
      device.start();
    });
    expect(device.taken()).toEqual([`-${PRESS}`]);
    expect(device.stored(PRESS)).toBeUndefined();
    expect(step("Chest")).toBe("4");
    expect(step("Calves")).toBe("0");
    expect(onDevice()).toEqual([]);
  });

  it("hides the correction this device knows until the removal is sent, over a reload offline", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    openPage();
    await settle();
    await now(() => {
      device.goOffline();
    });
    openSheet("Press banca");
    press(DETECTED);
    press("Close");
    await settle();
    expect(step("Chest")).toBe("4");
    reload();
    await settle();
    expect(step("Chest")).toBe("4");
    expect(step("Calves")).toBe("0");
    expect(stored(PRESS)).toEqual(muscles(["calves"]));
    await now(() => {
      device.goOnline();
    });
    expect(device.stored(PRESS)).toBeUndefined();
  });

  it("says so when the server refuses it, and shows the correction again", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    openPage();
    await settle();
    device.refuse(() => true);
    openSheet("Press banca");
    press(DETECTED);
    press("Close");
    await settle();
    expect(alerts()).toEqual([`${unsaved("Press banca")} ${REFUSED}`]);
    expect(step("Calves")).toBe("4");
    expect(step("Chest")).toBe("0");
  });
});

describe("a refusal the user has not dismissed is kept on the device (D12 e)", () => {
  it("is told again after a reload, until dismissed", async () => {
    device.refuse((path) => path === JUGGLING);
    openPage();
    await settle();
    openSheet("Malabares");
    mark("Forearms", "Primary");
    press("Save");
    press("Close");
    await settle();
    expect(alerts()).toEqual([`${unsaved("Malabares")} ${REFUSED}`]);
    reload();
    await settle();
    expect(alerts()).toEqual([unsaved("Malabares")]);
    fireEvent.click(
      map().getByRole("button", { name: `Dismiss the notice for ${isolate("Malabares")}` }),
    );
    expect(alerts()).toEqual([]);
    reload();
    await settle();
    expect(alerts()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });

  it("goes when the user takes the app's guess back over the correction stored", async () => {
    device.serverSets(PRESS, muscles(["calves"]));
    device.refuse(() => true);
    openPage();
    await settle();
    openSheet("Press banca");
    mark("Abs", "Secondary");
    press("Save");
    press("Close");
    await settle();
    expect(alerts()).toEqual([`${unsaved("Press banca")} ${REFUSED}`]);
    reload();
    await settle();
    expect(alerts()).toEqual([unsaved("Press banca")]);
    device.refuse(() => false);
    openSheet("Press banca");
    press(DETECTED);
    press("Close");
    expect(alerts()).toEqual([]);
    await settle();
    expect(alerts()).toEqual([]);
    expect(device.stored(PRESS)).toBeUndefined();
    reload();
    await settle();
    expect(alerts()).toEqual([]);
    expect(onDevice()).toEqual([]);
  });
});

describe("while another tab ends the session (D12 f)", () => {
  it.each(["sheet", "list"])(
    "the %s cannot be used, and is as it was if it does not end",
    async (what) => {
      const { otherTabs, store } = openPage();
      const save = vi.spyOn(store, "save");
      await settle();
      if (what === "sheet") {
        openSheet("Malabares");
        mark("Forearms", "Primary");
        sheet().getByRole("button", { name: "Save" }).focus();
      } else {
        review();
      }
      const dialog = screen.getByRole("dialog");
      const focused = document.activeElement;
      expect(dialog.closest("[inert]")).toBeNull();
      otherTabs("signingOut");
      expect(dialog.closest("[inert]")).not.toBeNull();
      // Escape is heard by the whole page.
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(dialog).toBeInTheDocument();
      // What a browser does to the focus inside an inert part.
      (document.activeElement as HTMLElement | null)?.blur();
      otherTabs("idle");
      expect(dialog.closest("[inert]")).toBeNull();
      expect(focused).toHaveFocus();
      if (what === "sheet") expect(marked("Forearms")).toBe("Primary");
      expect(save).not.toHaveBeenCalled();
    },
  );

  it.each<[string, () => void, () => HTMLElement]>([
    [
      "loading, then ready",
      () => {
        device.start();
      },
      () => within(sheet().getByRole("group", { name: "Chest" })).getByLabelText("No"),
    ],
    [
      "ready, then failed",
      () => {
        device.failReads();
      },
      () => sheet().getByRole("button", { name: "Try again" }),
    ],
  ])(
    "gives the focus back inside the sheet when what had it was replaced: %s",
    async (what, change, target) => {
      device.serverSets(PRESS, muscles(["calves"]));
      if (what.startsWith("loading")) device.reload({ stalled: true });
      const { otherTabs } = openPage();
      await settle();
      openSheet("Press banca");
      const focused = sheet().getByRole("button", { name: "Back" });
      focused.focus();
      otherTabs("signingOut");
      focused.blur();
      await now(change);
      expect(focused).not.toBeInTheDocument();
      // The browser refuses the focus inside an inert part, which this one does not.
      (document.activeElement as HTMLElement | null)?.blur();
      otherTabs("idle");
      expect(target()).toHaveFocus();
    },
  );
});

it("says the new notices in Spanish", async () => {
  device.serverSets(PRESS, muscles(["calves"]));
  device.reload({ stalled: true });
  openPage("es");
  fireEvent.click(screen.getByRole("button", { name: "Revisar músculos de esta sesión" }));
  press(`Editar músculos de ${isolate("Press banca")}`);
  expect(sheet().getByRole("status")).toHaveTextContent("Leyendo tus correcciones…");
  device.goOffline();
  await now(() => {
    device.start();
  });
  expect(
    sheet().getByText(
      "Sin conexión con el servidor: si corregiste este ejercicio en otro dispositivo, al guardar reemplazas esa corrección.",
    ),
  ).toBeInTheDocument();
  mark("Pecho", "No");
  await now(() => {
    device.goOnline();
  });
  expect(
    sheet().getByText(
      "La corrección de este ejercicio cambió mientras editabas: al guardar, la reemplazas.",
    ),
  ).toBeInTheDocument();
  await now(() => {
    device.failReads();
  });
  expect(sheet().getByRole("alert")).toHaveTextContent(
    "No se pudieron leer tus correcciones, así que aún no puedes editar este ejercicio.",
  );
  expect(sheet().getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  press("Volver");
  expect(sheet().getByRole("alert").textContent).toBe(
    "No se pudieron leer tus correcciones, así que esto es solo lo detectado por la app.",
  );
  press("Reintentar");
  expect(sheet().getByRole("status").textContent).toBe("Leyendo tus correcciones…");
});
