import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createLocalStorageBodyOutbox } from "../body/infrastructure/bodyOutboxStores";
import { createFirestoreBodyLog } from "../body/infrastructure/firestoreBodyLog";
import { createLocalStorageContactOutbox } from "../contacts/infrastructure/contactOutboxStores";
import { createFirestoreContactStore } from "../contacts/infrastructure/firestoreContactStore";
import { createFirestoreHistoryLog } from "../history/infrastructure/firestoreHistoryLog";
import { createLocalStorageHistoryOutboxes } from "../history/infrastructure/historyOutboxStores";
import { device } from "../history/infrastructure/testing/deviceFirestore";
import { isolate } from "../i18n/messages/isolate";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import type { RoutineDraft } from "../routines/domain/routine";
import { createFirestoreRoutineLibrary } from "../routines/infrastructure/firestoreRoutineLibrary";
import { createLocalStorageOutboxStore } from "../shared/infrastructure/localStorageOutboxStore";
import { createLocalStorageBlockedOutbox } from "../sharing/infrastructure/blockedOutboxStores";
import { createFirestoreBlockedSenders } from "../sharing/infrastructure/firestoreBlockedSenders";
import { createAppUpdater } from "../update/application/appUpdater";
import { UpdateProvider } from "../update/ui/UpdateProvider";
import type { SavedWorkoutDraft } from "../workouts/domain/savedWorkout";
import { createFirestoreWorkoutLibrary } from "../workouts/infrastructure/firestoreWorkoutLibrary";
import { App } from "./App";

/**
 * A list whose read failed is never shown as whole because of a save (silent-data-loss S2.1, D2):
 * the whole App with the real Firestore adapters and their outboxes on localStorage, over a
 * Firestore in memory whose listeners, like the real ones, stop for good after an error. Also what
 * a removal held here, or a day refused late, shows on the screen (S2.2, S2.3), what an edit of
 * something held from an earlier visit says when refused, and which records a training shows (T2b).
 */
vi.mock(
  "firebase/firestore",
  async () => (await import("../history/infrastructure/testing/deviceFirestore")).firestoreModule,
);

const NOW = new Date(2026, 11, 10, 12).getTime();
const HOUR = 3_600_000;

/** Lets everything asked for so far happen, answers of the server included. */
const settle = () =>
  act(async () => {
    for (let round = 0; round < 10; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });
const now = async (change: () => void) => {
  act(change);
  await settle();
};

const at = (collection: string, id = "") => `users/u1/${collection}${id === "" ? "" : `/${id}`}`;

/** Loads the app as a page of this device. Until `ready`, saves stay held in the outboxes. */
function openApp({ ready = device.whenStarted }: { ready?: () => Promise<boolean> } = {}) {
  const db = {} as never;
  const outbox = <Draft,>(name: string) =>
    createLocalStorageOutboxStore<Draft>(`sportime.outbox.${name}.u1`);
  const histories = createLocalStorageHistoryOutboxes("u1");
  const bodies = createLocalStorageBodyOutbox("u1");
  const whenReady = ready;
  const stores = {
    workouts: createFirestoreWorkoutLibrary(db, "u1", {
      store: outbox<SavedWorkoutDraft>("workouts"),
      whenReady,
    }),
    history: createFirestoreHistoryLog(db, "u1", { ...histories, whenReady }),
    body: createFirestoreBodyLog(db, "u1", { ...bodies, whenReady }),
    routines: createFirestoreRoutineLibrary(db, "u1", {
      store: outbox<RoutineDraft>("routines"),
      whenReady,
    }),
    contactStore: createFirestoreContactStore(db, "u1", {
      ...createLocalStorageContactOutbox("u1"),
      whenReady,
    }),
    blocked: createFirestoreBlockedSenders(db, "u1", {
      ...createLocalStorageBlockedOutbox("u1"),
      whenReady,
    }),
  };
  const timer = {
    clock: { now: () => NOW },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  render(
    <I18nProvider store={{ get: () => "en", set: () => undefined }} browserLanguages={["en"]}>
      <UpdateProvider updater={createAppUpdater(() => undefined)}>
        <App
          timer={timer}
          {...stores}
          deleteAccount={() => Promise.resolve()}
          deletionConfirmedByRedirect={() => Promise.resolve(false)}
        />
      </UpdateProvider>
    </I18nProvider>,
  );
  return stores;
}
/** Saves stay on this device until `open`, as before Auth ends its start-up. */
function gate() {
  let open: () => void = () => undefined;
  const ready = new Promise<boolean>((resolve) => {
    open = () => {
      resolve(true);
    };
  });
  return { ready: () => ready, open };
}

const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const tab = (name: RegExp) => {
  fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name }));
};
const alerts = () => screen.queryAllByRole("alert").map(({ textContent }) => textContent);
const rows = (list?: string) =>
  within(screen.getByRole("list", list === undefined ? {} : { name: list }))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);
const type = (label: string, value: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
};

const REFUSED =
  "The server refused the change. Update the app; if it keeps happening, write to us.";

const person = (uid: string, name: string) => ({
  uid,
  name,
  photo: "",
  email: `${uid}@example.com`,
});
const openContacts = () => {
  tab(/^Profile/);
  press(/^Contacts\b/);
};
const addContact = (email: string) => {
  type("Contact's email", email);
  press("Add");
};
const openBody = () => {
  tab(/^Profile/);
  press("My body");
};
const saveWeight = (weight: string) => {
  type("Weight (kg)", weight);
  press("Save");
};
/** What the entries of My body say; null when there is no list. */
const days = () =>
  screen.queryByRole("list", { name: "Entries" }) === null
    ? null
    : rows("Entries").map((text) => text?.replace(/EditDelete$/, ""));
const session = (routine: string, hoursAgo: number, weight = 50) => ({
  routine,
  exercises: `Bench press\t8x${String(weight)}kg`,
  finishedAt: NOW - hoursAgo * HOUR,
  activeMs: 1_800_000,
});
const sessions = () =>
  screen
    .queryAllByRole("button", { name: /^Open / })
    .map((button) => /\u2068(.*)\u2069/.exec(button.getAttribute("aria-label") ?? "")?.[1]);

beforeEach(() => {
  localStorage.clear();
  device.reset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** When the read fails: once the list was there, or while it still loads. */
const MOMENTS = ["after the list was shown", "before the list ever answered"] as const;
type Moment = (typeof MOMENTS)[number];

/** Opens a screen and has the read of its collection fail then. */
async function openFailed(moment: Moment, collection: string, open: () => void) {
  const early = moment === "before the list ever answered";
  if (early) device.reload({ stalled: true });
  openApp();
  open();
  await settle();
  await now(() => {
    device.failReads({ only: at(collection) });
    if (early) device.start();
  });
}

describe("contacts", () => {
  const FAILED = "We couldn't load your contacts.";
  const CONTACTS = at("contacts");
  beforeEach(() => {
    device.serverSets(at("contacts", "ann"), person("ann", "Ann"));
    device.serverSets(at("contacts", "bob"), person("bob", "Bob"));
    device.serverSets("directory/cleo@example.com", person("cleo", "Cleo"));
  });
  const names = () =>
    within(screen.getByRole("list", { name: "Contacts" }))
      .getAllByRole("button", { name: /^Remove / })
      .map((button) => /\u2068(.*)\u2069/.exec(button.getAttribute("aria-label") ?? "")?.[1]);

  it.each(MOMENTS)("adding one after a read that failed %s shows them all", async (moment) => {
    await openFailed(moment, "contacts", openContacts);
    expect(alerts()).toEqual([FAILED]);
    const before = device.reads(CONTACTS);
    await now(() => {
      addContact("cleo@example.com");
    });
    expect(device.stored(at("contacts", "cleo"))).toBeDefined();
    expect(alerts()).toEqual([]);
    expect(names()).toEqual(["Ann", "Bob", "Cleo"]);
    expect(screen.getByText("3 of 50 contacts")).toBeInTheDocument();
    // The add reads them once itself, to refuse a repeated one; the list reads them once more.
    expect(device.reads(CONTACTS)).toBe(before + 2);
    // It is live again: another device's change shows.
    await now(() => {
      device.serverSets(at("contacts", "ann"), null);
    });
    expect(names()).toEqual(["Bob", "Cleo"]);
  });

  it("keeps saying they could not be read once one held here is sent, until opened again", async () => {
    const { ready, open } = gate();
    openApp({ ready });
    openContacts();
    await settle();
    await now(() => {
      addContact("cleo@example.com");
    });
    await now(() => {
      device.failReads({ only: CONTACTS, andLater: true });
    });
    expect(alerts()).toEqual([FAILED]);
    expect(names()).toEqual(["Ann", "Bob", "Cleo"]);
    // Opened again, it is loading: the one held is not the list, and is said with the failure.
    press("Back");
    press(/^Contacts\b/);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Contacts" })).not.toBeInTheDocument();
    await settle();
    expect(alerts()).toEqual([FAILED]);
    expect(names()).toEqual(["Cleo"]);
    await now(open);
    expect(device.stored(at("contacts", "cleo"))).toBeDefined();
    expect(alerts()).toEqual([FAILED]);
    device.allowReads();
    press("Back");
    press(/^Contacts\b/);
    await settle();
    expect(alerts()).toEqual([]);
    expect(names()).toEqual(["Ann", "Bob", "Cleo"]);
  });
});

describe("adding a contact after a failed read", () => {
  it("still refuses one already saved, whatever is held here", async () => {
    for (const uid of ["ann", "bob"]) {
      device.serverSets(at("contacts", uid), person(uid, uid));
    }
    device.serverSets("directory/bob@example.com", person("bob", "bob"));
    device.serverSets("directory/cleo@example.com", person("cleo", "Cleo"));
    // Nothing leaves this device, and a save does not wait for it either.
    openApp({ ready: () => Promise.resolve(false) });
    openContacts();
    await settle();
    await now(() => {
      addContact("cleo@example.com");
    });
    await now(() => {
      device.failReads({ only: at("contacts") });
    });
    // Cleo is held here, which is all that is known before the contacts are read again.
    await now(() => {
      addContact("bob@example.com");
    });
    expect(alerts()).toContain("That person is already in your contacts.");
  });
});

describe("blocked people", () => {
  beforeEach(() => {
    device.serverSets(at("blocked", "ann"), { name: "Ann", email: "ann@example.com" });
    device.serverSets(at("routines", "sent"), {
      name: "Legs",
      stages: [{ exercises: "" }],
      createdAt: NOW - HOUR,
      receivedFrom: { uid: "bob", name: "Bob", email: "bob@example.com" },
    });
  });
  const openRoutines = () => {
    tab(/^Profile/);
    press(/^Routines/);
  };

  it.each(MOMENTS)("blocking one after a read that failed %s shows them all", async (moment) => {
    await openFailed(moment, "blocked", openRoutines);
    fireEvent.click(
      within(screen.getByRole("list", { name: "Routines" })).getByText(isolate("Legs")),
    );
    const before = device.reads(at("blocked"));
    press(/^Block /);
    await now(() => {
      press("Block");
    });
    expect(device.stored(at("blocked", "bob"))).toBeDefined();
    expect(screen.getByText(/^You blocked .*Bob/)).toBeInTheDocument();
    expect(device.reads(at("blocked"))).toBe(before + 1);
    openContacts();
    press("Blocked");
    // What the block left, with no other read asked for by opening it.
    expect(alerts()).toEqual([]);
    expect(rows("Blocked")).toEqual([
      expect.stringContaining("Ann"),
      expect.stringContaining("Bob"),
    ]);
    expect(device.reads(at("blocked"))).toBe(before + 1);
  });
});

describe("a block held here while no read answers", () => {
  it("counts, and is never shown as everyone blocked", async () => {
    device.serverSets(at("blocked", "ann"), { name: "Ann", email: "ann@example.com" });
    const { ready } = gate();
    const { blocked } = openApp({ ready });
    await settle();
    await now(() => {
      device.failReads({ only: at("blocked"), andLater: true });
      void blocked.block({ uid: "bob", name: "Bob", email: "bob@example.com" });
    });
    openContacts();
    // Opening the list reads it again, as after any failure.
    press("Blocked");
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Blocked" })).not.toBeInTheDocument();
    await settle();
    expect(alerts()).toEqual(["We couldn't load who you blocked."]);
    expect(rows("Blocked")).toEqual([expect.stringContaining("Bob")]);
  });
});

describe("my body", () => {
  const LOG = at("bodyLog");
  const DENIED = REFUSED;
  const OLD = ["Dec 9, 2026Weight 81 kg", "Dec 8, 2026Weight 82 kg"];
  const NEW = "Dec 10, 2026Weight 80 kg";
  beforeEach(() => {
    device.serverSets(at("bodyLog", "2026-12-08"), { date: "2026-12-08", weightG: 82_000 });
    device.serverSets(at("bodyLog", "2026-12-09"), { date: "2026-12-09", weightG: 81_000 });
  });

  it.each(MOMENTS)("saving a day after a read that failed %s shows them all", async (moment) => {
    await openFailed(moment, "bodyLog", openBody);
    expect(alerts()).toEqual([DENIED]);
    const before = device.reads(LOG);
    await now(() => {
      saveWeight("80");
    });
    expect(device.stored(at("bodyLog", "2026-12-10"))).toBeDefined();
    expect(alerts()).toEqual([]);
    expect(days()).toEqual([NEW, ...OLD]);
    expect(device.reads(LOG)).toBe(before + 1);
  });

  it("shows a day held here with those it had, and that the rest could not be read, while no read answers", async () => {
    const { ready, open } = gate();
    openApp({ ready });
    openBody();
    await settle();
    await now(() => {
      device.failReads({ only: LOG, andLater: true });
    });
    await now(() => {
      saveWeight("80");
    });
    expect(alerts()).toEqual([DENIED]);
    expect(days()).toEqual([NEW, ...OLD]);
    // Sent, it is no longer held, and still no read answers.
    await now(open);
    expect(device.stored(at("bodyLog", "2026-12-10"))).toBeDefined();
    expect(alerts()).toEqual([DENIED]);
    device.allowReads();
    press("Try again");
    await settle();
    expect(alerts()).toEqual([]);
    expect(days()).toEqual([NEW, ...OLD]);
  });

  it("never shows a day held here as the whole list, loading or failed", async () => {
    const { ready, open } = gate();
    device.reload({ stalled: true });
    openApp({ ready });
    openBody();
    await now(() => {
      device.failReads({ only: LOG, andLater: true });
    });
    await now(() => {
      device.start();
    });
    await now(() => {
      saveWeight("80");
    });
    expect(alerts()).toEqual([DENIED]);
    expect(days()).toEqual([NEW]);
    // Read again: the day held is no answer, so the list is loading until one comes.
    press("Try again");
    expect(alerts()).toEqual([]);
    expect(days()).toBeNull();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    await settle();
    expect(alerts()).toEqual([DENIED]);
    expect(days()).toEqual([NEW]);
    // Once sent it is not held either: the list is unknown, not empty.
    await now(open);
    expect(alerts()).toEqual([DENIED]);
    expect(days()).toBeNull();
    expect(screen.queryByText(/^No entries yet/)).not.toBeInTheDocument();
  });
});

describe("history", () => {
  const HISTORY = at("history");
  beforeEach(() => {
    device.serverSets(at("history", "push"), session("Push", 24));
    device.serverSets(at("history", "legs"), session("Legs", 48));
  });
  const openHistory = () => {
    tab(/^History/);
  };

  it("deleting one after a read that failed shows what is left", async () => {
    await openFailed("after the list was shown", "history", openHistory);
    expect(alerts()).toEqual([REFUSED]);
    expect(sessions()).toEqual(["Push", "Legs"]);
    const before = device.reads(HISTORY);
    fireEvent.click(screen.getAllByRole("button", { name: /^Delete session of/ })[0]!);
    await now(() => {
      press("Delete");
    });
    expect(device.stored(at("history", "push"))).toBeUndefined();
    expect(alerts()).toEqual([]);
    expect(sessions()).toEqual(["Legs"]);
    expect(device.reads(HISTORY)).toBe(before + 1);
  });

  it("editing one after a read that failed shows the edit", async () => {
    await openFailed("after the list was shown", "history", openHistory);
    const before = device.reads(HISTORY);
    press(/^Open .*Push/);
    press("Edit");
    fireEvent.change(screen.getAllByRole("textbox", { name: "Weight" })[0]!, {
      target: { value: "60" },
    });
    press("Save changes");
    await now(() => {
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Save changes" }),
      );
    });
    expect(device.stored(at("history", "push"))).toMatchObject({
      exercises: "Bench press\t8x60kg",
    });
    expect(screen.getByRole("status")).toHaveTextContent("Changes saved.");
    expect(screen.getByRole("table", { name: "Exercises" })).toHaveTextContent("60 kg");
    press("Back");
    expect(alerts()).toEqual([]);
    expect(sessions()).toEqual(["Push", "Legs"]);
    expect(device.reads(HISTORY)).toBe(before + 1);
  });

  /** Finishes a stopwatch and opens History; the session is held here until sent. */
  const finishStopwatch = () => {
    tab(/^Timer/);
    press(/^Stopwatch/);
    press(/^Start/);
    press("Finish");
    press("New workout");
    openHistory();
  };

  it.each(MOMENTS)(
    "a session sent after a read that failed %s is shown with all",
    async (moment) => {
      const { ready, open } = gate();
      if (moment === "before the list ever answered") device.reload({ stalled: true });
      openApp({ ready });
      finishStopwatch();
      await settle();
      const all = screen.getAllByRole("button", { name: /^Open / }).length;
      expect(all).toBe(moment === "before the list ever answered" ? 1 : 3);
      await now(() => {
        device.failReads({ only: HISTORY });
        device.start();
      });
      expect(alerts()).toEqual([REFUSED]);
      expect(screen.getAllByRole("button", { name: /^Open / })).toHaveLength(all);
      await now(open);
      expect(alerts()).toEqual([]);
      expect(screen.getAllByRole("button", { name: /^Open / })).toHaveLength(3);
    },
  );

  it("keeps saying it could not be read once a session held here is sent, while no read answers", async () => {
    const { ready, open } = gate();
    openApp({ ready });
    finishStopwatch();
    await settle();
    await now(() => {
      device.failReads({ only: HISTORY, andLater: true });
    });
    expect(screen.getAllByRole("button", { name: /^Open / })).toHaveLength(3);
    await now(open);
    expect(alerts()).toEqual([REFUSED]);
    expect(sessions()).toEqual(["Push", "Legs"]);
  });
});

describe("saved workouts and routines, read a page at a time", () => {
  const config = {
    mode: "tabata",
    prepareSeconds: 10,
    workSeconds: 20,
    restSeconds: 10,
    rounds: 8,
    sets: 1,
    setRestSeconds: 0,
  };
  beforeEach(() => {
    for (const [index, name] of ["Old", "Older"].entries()) {
      const createdAt = NOW - (index + 1) * HOUR;
      device.serverSets(at("workouts", name), { name, config, createdAt });
      device.serverSets(at("routines", name), { name, stages: [{ exercises: "" }], createdAt });
    }
  });

  it.each(MOMENTS)(
    "saving a workout after a read that failed %s shows them all",
    async (moment) => {
      await openFailed(moment, "workouts", () => {
        tab(/^Timer/);
      });
      expect(alerts()).toEqual([REFUSED]);
      const before = device.reads(at("workouts"));
      type("Workout name", "New");
      await now(() => {
        press("Save");
      });
      expect(alerts()).toEqual([]);
      tab(/^Saved/);
      expect(alerts()).toEqual([]);
      expect(rows().map((text) => text?.replace(/Tabata.*$/, ""))).toEqual(["New", "Old", "Older"]);
      expect(device.reads(at("workouts"))).toBe(before + 1);
    },
  );

  it("keeps saying the workouts could not be read while no read answers", async () => {
    await openFailed("before the list ever answered", "workouts", () => {
      tab(/^Timer/);
    });
    device.failReads({ only: at("workouts"), andLater: true });
    type("Workout name", "New");
    await now(() => {
      press("Save");
    });
    expect(device.taken()).toHaveLength(1);
    expect(alerts()).toEqual([REFUSED]);
  });

  it.each(MOMENTS)(
    "saving a routine after a read that failed %s shows them all",
    async (moment) => {
      await openFailed(moment, "routines", () => {
        tab(/^Profile/);
        press(/^Routines/);
      });
      expect(alerts()).toEqual([REFUSED]);
      const before = device.reads(at("routines"));
      press("New routine");
      type("Routine name", "New");
      await now(() => {
        press("Save routine");
      });
      expect(alerts()).toEqual([]);
      expect(rows("Routines").map((text) => /\u2068(.*)\u2069/.exec(text ?? "")?.[1])).toEqual([
        "New",
        "Old",
        "Older",
      ]);
      expect(device.reads(at("routines"))).toBe(before + 1);
    },
  );
});

describe("the app closed while its start-up stalls", () => {
  /** Closes the app and opens it again on a screen. */
  const reopen = async (open: () => void, options?: { stalled?: boolean }) => {
    cleanup();
    device.reload(options);
    openApp();
    open();
    await settle();
  };

  it("does not bring back a day of My body deleted meanwhile", async () => {
    device.serverSets(at("bodyLog", "2026-12-09"), { date: "2026-12-09", weightG: 81_000 });
    device.serverSets(at("bodyLog", "2026-12-10"), { date: "2026-12-10", weightG: 82_000 });
    await reopen(openBody, { stalled: true });
    await now(() => {
      saveWeight("80");
    });
    expect(days()).toEqual(["Dec 10, 2026Weight 80 kg"]);
    press(/^Delete/);
    await now(() => {
      press("Delete");
    });
    expect(days()).toBeNull();
    await reopen(openBody);
    expect(days()).toEqual(["Dec 9, 2026Weight 81 kg"]);
    expect(device.stored(at("bodyLog", "2026-12-10"))).toBeUndefined();
    expect(alerts()).toEqual([]);
  });

  it("does not bring back someone unblocked or a contact removed meanwhile", async () => {
    device.serverSets(at("contacts", "ann"), person("ann", "Ann"));
    device.serverSets(at("contacts", "bob"), person("bob", "Bob"));
    device.serverSets(at("blocked", "bob"), { name: "Bob", email: "bob@example.com" });
    // Left held by an earlier visit, which is what can be seen and removed before Firestore starts.
    device.reload({ stalled: true });
    createLocalStorageContactOutbox("u1").store.put?.({ id: "bob", draft: person("bob", "Bob") });
    createLocalStorageBlockedOutbox("u1").store.put?.({
      id: "bob",
      draft: { uid: "bob", name: "Bob", email: "bob@example.com" },
    });
    openApp();
    openContacts();
    press(/^Remove .*Bob/);
    await now(() => {
      press("Remove");
    });
    press("Blocked");
    await now(() => {
      press(/^Unblock .*Bob/);
    });
    expect(screen.getByText(/^You haven.t blocked anyone/)).toBeInTheDocument();
    await reopen(openContacts);
    expect(rows("Contacts")).toEqual([expect.stringContaining("Ann")]);
    press("Blocked");
    expect(screen.getByText(/^You haven.t blocked anyone/)).toBeInTheDocument();
    expect(device.stored(at("contacts", "bob"))).toBeUndefined();
    expect(device.stored(at("blocked", "bob"))).toBeUndefined();
  });

  it("tells a day the server refused late once, until dismissed", async () => {
    const NOTICE = "We couldn't save the entry for Dec 10, 2026; enter it again.";
    await reopen(openBody, { stalled: true });
    await now(() => {
      saveWeight("80");
    });
    device.goOffline();
    await reopen(openBody);
    expect(days()).toEqual(["Dec 10, 2026Weight 80 kg"]);
    expect(alerts()).toEqual([]);
    device.refuse(() => true);
    await now(() => {
      device.goOnline();
    });
    expect(alerts()).toEqual([NOTICE]);
    expect(days()).toBeNull();
    await reopen(openBody);
    expect(alerts()).toEqual([NOTICE]);
    press(/^Dismiss/);
    expect(alerts()).toEqual([]);
    await reopen(openBody);
    expect(alerts()).toEqual([]);
  });
});

describe("an edit of what an earlier visit left held here, refused by the server (T2b)", () => {
  const config = {
    mode: "tabata",
    prepareSeconds: 10,
    workSeconds: 20,
    restSeconds: 10,
    rounds: 8,
    sets: 1,
    setRestSeconds: 0,
  };
  const leaveHeld = (name: string, draft: object) => {
    createLocalStorageOutboxStore(`sportime.outbox.${name}.u1`).put?.({ id: "held", draft });
  };
  /** Opens the app before the account is ready; the edit is refused once it is. */
  const refusedEdit = async (edit: () => void) => {
    const { ready, open } = gate();
    openApp({ ready });
    await settle();
    edit();
    await settle();
    // Pending looks as before: no message, and the edit listed.
    expect(alerts()).toEqual([]);
    device.refuse(() => true);
    await now(open);
    expect(device.taken()).toEqual([]);
  };

  it("is told for a workout, and what was edited comes back", async () => {
    leaveHeld("workouts", { name: "Legs", config, createdAt: NOW - HOUR });
    await refusedEdit(() => {
      tab(/^Saved/);
      press("Edit Legs");
      type("Workout name", "Arms");
      press("Save changes");
    });
    expect(alerts()).toEqual([REFUSED]);
    expect(screen.getByRole("textbox", { name: "Workout name" })).toHaveValue("Arms");
  });

  it("is told for a routine", async () => {
    leaveHeld("routines", { name: "Legs", stages: [{ exercises: [] }], createdAt: NOW - HOUR });
    await refusedEdit(() => {
      tab(/^Profile/);
      press(/^Routines/);
      press(/^Edit .*Legs/);
      type("Routine name", "Arms");
      press("Save changes");
    });
    expect(alerts()).toEqual([REFUSED]);
  });

  it("is told for a session, and what was edited comes back", async () => {
    leaveHeld("routineSessions", {
      routine: "Legs",
      exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 50, weightUnit: "kg" }] }],
      finishedAt: NOW - HOUR,
      activeMs: 1_800_000,
    });
    await refusedEdit(() => {
      tab(/^History/);
      press(/^Open .*Legs/);
      press("Edit");
      type("Weight", "60");
      press("Save changes");
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Save changes" }),
      );
    });
    expect(alerts()).toEqual([REFUSED]);
    expect(screen.getByRole("textbox", { name: "Weight" })).toHaveValue("60");
  });
});

describe("the records of a training (T2b)", () => {
  beforeEach(() => {
    // The best is on the server; what an earlier visit left here is less.
    device.serverSets(at("history", "best"), session("Push", 48, 100));
    createLocalStorageOutboxStore("sportime.outbox.routineSessions.u1").put?.({
      id: "held",
      draft: {
        routine: "Push",
        exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 50, weightUnit: "kg" }] }],
        finishedAt: NOW - HOUR,
        activeMs: 1_800_000,
      },
    });
    createLocalStorageOutboxStore("sportime.outbox.routines.u1").put?.({
      id: "push",
      draft: {
        name: "Push",
        stages: [{ exercises: [{ name: "Bench press" }] }],
        createdAt: NOW - HOUR,
      },
    });
  });
  const train = () => {
    tab(/^Profile/);
    press(/^Routines/);
    fireEvent.click(
      within(screen.getByRole("list", { name: "Routines" })).getByText(isolate("Push")),
    );
    press(/^Train /);
  };
  const doSet = (weight: string) => {
    type("Reps", "8");
    type("Weight", weight);
    press("Set done");
  };
  const record = () => screen.queryByText(/^Record:/)?.textContent ?? null;
  const celebrated = () => screen.queryByText(/^New record!/)?.textContent ?? null;

  it("are neither shown nor celebrated from what is held here, until the history answers", async () => {
    device.reload({ stalled: true });
    openApp({ ready: gate().ready });
    train();
    await settle();
    // What was done last time is still suggested.
    expect(screen.getByText("Last time: 8 × 50 kg")).toBeInTheDocument();
    expect(record()).toBeNull();
    doSet("60");
    expect(celebrated()).toBeNull();
    expect(record()).toBeNull();
    await now(() => {
      device.start();
    });
    expect(record()).toMatch(/^Record: 100 kg/);
    doSet("70");
    expect(celebrated()).toBeNull();
    doSet("110");
    expect(celebrated()).toMatch(/^New record! Heaviest: 110 kg/);
  });

  it("are neither shown nor celebrated once the read failed", async () => {
    device.reload({ stalled: true });
    openApp({ ready: gate().ready });
    train();
    await now(() => {
      device.failReads({ only: at("history"), andLater: true });
      device.start();
    });
    expect(record()).toBeNull();
    doSet("60");
    expect(celebrated()).toBeNull();
    expect(record()).toBeNull();
  });
});
