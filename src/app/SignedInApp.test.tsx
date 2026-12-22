import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { deleteAccount as deleteAccountOf } from "../account/application/deleteAccount";
import type { OtherTabsStatus } from "../account/application/ports";
import type { SignOutOptions, SignOutResult } from "../account/application/signOut";
import type { AuthGateway } from "../auth/application/ports";
import { AuthFailure, type User } from "../auth/domain/user";
import { AccountMenu } from "../auth/ui/AccountMenu";
import { AuthGate } from "../auth/ui/AuthGate";
import type { DirectoryListing } from "../directory/application/ports";
import { createFakeDirectoryListing } from "../directory/infrastructure/fakeDirectoryListing";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeContactStore } from "../contacts/infrastructure/fakeContactStore";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { createLocalStorageSeenRoutines } from "../routines/infrastructure/localStorageSeenRoutines";
import { createFakeBlockedSenders } from "../sharing/infrastructure/fakeBlockedSenders";
import type { InboxReceiving, RoutineSharing } from "../sharing/application/ports";
import {
  createFakeRoutineSharing,
  fakeInboxOf,
} from "../sharing/infrastructure/fakeRoutineSharing";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import { SignedInApp } from "./SignedInApp";

const person = (id: string): User => ({ id, name: id, email: `${id}@example.com`, photoUrl: null });

type SignOut = (options?: SignOutOptions) => Promise<SignOutResult>;

interface Options {
  language?: "en" | "es";
  /** The account's sign-out. By default it signs out with the provider, like a real one. */
  signOut?: SignOut;
  /** What the account's other open tabs are doing; none by default, as in the e2e build. */
  otherTabs?: ReturnType<typeof createOtherTabsStatus>;
  /** The account's deletion; by default it removes the account, which signs it out. */
  deleteAccount?: () => Promise<void>;
  /** The directory listing for a signed-in user; none by default. */
  directoryFor?: (user: User) => DirectoryListing;
  /** Sending routines to contacts as a signed-in user; none by default. */
  sharingFor?: (user: User) => RoutineSharing;
  /** Receiving an account's inbox; none by default. */
  receivingFor?: (userId: string) => InboxReceiving;
  /** Whether each account keeps seen routines and a blocked list; neither by default. */
  withNotice?: boolean;
}

/** The other tabs' status as the account's stores report it, changed by the test. */
function createOtherTabsStatus() {
  let current: OtherTabsStatus = "idle";
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(next: OtherTabsStatus) {
      act(() => {
        current = next;
        listeners.forEach((listener) => {
          listener();
        });
      });
    },
  };
}

function setup({
  language = "en",
  signOut,
  otherTabs,
  deleteAccount,
  directoryFor,
  sharingFor,
  receivingFor,
  withNotice = false,
}: Options = {}) {
  let report: (user: User | null) => void = () => undefined;
  const gateway = {
    subscribe(listener: (user: User | null) => void) {
      report = listener;
      listener(person("alice"));
      return () => undefined;
    },
    signIn: () => Promise.resolve(),
    signOut: vi.fn(() => {
      report(null);
      return Promise.resolve();
    }),
    completePendingSignIn: () => Promise.resolve(),
  } satisfies AuthGateway;
  const accountSignOut = vi.fn<SignOut>(
    signOut ??
      (async () => {
        await gateway.signOut();
        return "signedOut";
      }),
  );
  const reload = vi.fn();
  const timer = {
    clock: { now: () => 0 },
    cues: { unlock: vi.fn(), play: vi.fn(), vibrate: vi.fn() },
    voice: { unlock: vi.fn(), canSpeak: () => false, say: vi.fn() },
    soundStore: { get: () => null, set: vi.fn() },
    screenAwake: { acquire: vi.fn(), release: vi.fn() },
  };
  const storesFor = (userId: string) => ({
    workouts: createFakeWorkoutLibrary(userId),
    history: createFakeHistoryLog(userId),
    routines: createFakeRoutineLibrary(userId),
    contacts: createFakeContactStore(userId),
    deleteAccount:
      deleteAccount ??
      (async () => {
        await gateway.signOut();
      }),
    deletionConfirmedByRedirect: () => Promise.resolve(false),
    signOut: accountSignOut,
    otherTabs,
    directoryFor,
    sharingFor,
    receiving: receivingFor?.(userId),
    ...(withNotice
      ? {
          seenRoutines: createLocalStorageSeenRoutines(userId),
          blocked: createFakeBlockedSenders(userId),
        }
      : {}),
  });
  render(
    <I18nProvider store={{ get: () => language, set: vi.fn() }} browserLanguages={["en-US"]}>
      <AuthGate gateway={gateway}>
        <SignedInApp
          timer={timer}
          storesFor={storesFor}
          reload={reload}
          account={(state) => <AccountMenu signOut={state} />}
        />
      </AuthGate>
    </I18nProvider>,
  );
  return {
    gateway,
    signOut: accountSignOut,
    reload,
    switchTo: (id: string) => {
      act(() => {
        report(person(id));
      });
    },
    /** The provider reports `user`, as Firebase does once it confirms the session. */
    report: (user: User) => {
      act(() => {
        report(user);
      });
    },
  };
}

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
    await Promise.resolve();
  });
};

/** A sign-out the test settles by hand. */
function deferred() {
  let resolve: (result: SignOutResult) => void = () => undefined;
  const promise = new Promise<SignOutResult>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe("SignedInApp", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows each account only its own saved workouts, and no leftover draft settings", () => {
    const { switchTo } = setup();
    fireEvent.click(screen.getByRole("button", { name: /^EMOM/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Workout name" }), {
      target: { value: "Alice EMOM" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const openSaved = () => {
      fireEvent.click(screen.getByRole("button", { name: "Saved" }));
    };
    openSaved();
    expect(screen.getByRole("button", { name: /^Alice EMOM/ })).toBeInTheDocument();

    switchTo("bob");
    expect(screen.getByRole("button", { name: /^Tabata/ })).toHaveAttribute("aria-pressed", "true");
    openSaved();
    expect(screen.queryByRole("button", { name: /^Alice EMOM/ })).not.toBeInTheDocument();

    switchTo("alice");
    openSaved();
    expect(screen.getByRole("button", { name: /^Alice EMOM/ })).toBeInTheDocument();
  });
});

describe("signing out", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    localStorage.clear();
    consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  it("with nothing pending, signs out through the account, shows sign-in and reloads the page", async () => {
    const { gateway, signOut, reload } = setup();
    await click("Profile");
    await click("Sign out");
    expect(signOut).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledWith(undefined);
    expect(gateway.signOut).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("says it is signing out meanwhile, and the button cannot be pressed twice", async () => {
    const sending = deferred();
    const { signOut, reload } = setup({ signOut: () => sending.promise });
    await click("Profile");
    await click("Sign out");
    expect(screen.getByRole("status")).toHaveTextContent("Signing out…");
    const button = screen.getByRole("button", { name: "Sign out" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(signOut).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });

  it("blocks the screens and the tab bar meanwhile, and frees them when changes stay unsent", async () => {
    const sending = deferred();
    setup({ signOut: () => sending.promise });
    await click("Profile");
    await click("Sign out");
    const blocked = (element: HTMLElement) => element.closest("[inert]") !== null;
    expect(blocked(screen.getByRole("button", { name: "Saved" }))).toBe(true);
    expect(blocked(screen.getByRole("button", { name: "Settings" }))).toBe(true);
    expect(blocked(screen.getByRole("heading", { level: 1, name: "Profile" }))).toBe(true);
    // The progress stays visible and announced, outside the blocked part.
    expect(blocked(screen.getByRole("status"))).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent("Signing out…");

    await act(async () => {
      sending.resolve("unsent");
      await Promise.resolve();
    });
    expect(blocked(screen.getByRole("button", { name: "Saved" }))).toBe(false);
    expect(blocked(screen.getByRole("alertdialog", { name: "Unsent changes" }))).toBe(false);
    await click("Stay");
    expect(blocked(screen.getByRole("button", { name: "Sign out" }))).toBe(false);
  });

  it("frees the screens and the tab bar when the sign-out fails", async () => {
    let refuse: (error: Error) => void = () => undefined;
    setup({
      signOut: () =>
        new Promise<SignOutResult>((_, reject) => {
          refuse = reject;
        }),
    });
    await click("Profile");
    await click("Sign out");
    expect(screen.getByRole("button", { name: "Saved" }).closest("[inert]")).not.toBeNull();

    await act(async () => {
      refuse(new Error("network"));
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Saved" }).closest("[inert]")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" }).closest("[inert]")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't sign you out. Please try again.",
    );
  });

  it("warns about unsent changes; Stay closes the warning and changes nothing", async () => {
    const { gateway, signOut, reload } = setup({ signOut: () => Promise.resolve("unsent") });
    await click("Profile");
    await click("Sign out");
    const dialog = screen.getByRole("alertdialog", { name: "Unsent changes" });
    expect(dialog).toHaveTextContent(
      "You have unsent changes. If you sign out now, they will be lost.",
    );
    expect(within(dialog).getByRole("button", { name: "Stay" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sign out anyway" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await click("Stay");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(signOut).toHaveBeenCalledOnce();
    expect(gateway.signOut).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
  });

  it("Sign out anyway signs out with the unsent changes dropped, then reloads", async () => {
    const { gateway, signOut, reload } = setup({
      signOut: async (options) => {
        if (!options?.force) return "unsent";
        await gateway.signOut();
        return "signedOut";
      },
    });
    await click("Profile");
    await click("Sign out");
    expect(reload).not.toHaveBeenCalled();
    await click("Sign out anyway");
    expect(signOut).toHaveBeenCalledTimes(2);
    expect(signOut).toHaveBeenLastCalledWith({ force: true });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("is translated", async () => {
    const sending = deferred();
    setup({ language: "es", signOut: () => sending.promise });
    await click("Perfil");
    await click("Cerrar sesión");
    expect(screen.getByRole("status")).toHaveTextContent("Cerrando sesión…");
    await act(async () => {
      sending.resolve("unsent");
      await Promise.resolve();
    });
    const dialog = screen.getByRole("alertdialog", { name: "Cambios sin enviar" });
    expect(dialog).toHaveTextContent(
      "Tienes cambios sin enviar. Si cierras sesión ahora, se perderán.",
    );
    expect(within(dialog).getByRole("button", { name: "Quedarme" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cerrar sesión igual" })).toBeInTheDocument();
  });

  describe("in another tab", () => {
    const blocked = (element: HTMLElement) => element.closest("[inert]") !== null;

    it("shows that another tab is signing out and blocks this one until it ends without signing out", () => {
      const otherTabs = createOtherTabsStatus();
      setup({ otherTabs });
      // The Timer's own values are outputs, which are statuses too, so it is found by its text.
      const notice = () => screen.queryByText("Signing out in another tab…");
      expect(notice()).not.toBeInTheDocument();

      otherTabs.set("signingOut");
      expect(notice()).toHaveAttribute("role", "status");
      expect(blocked(notice() as HTMLElement)).toBe(false);
      expect(blocked(screen.getByRole("button", { name: "Saved" }))).toBe(true);
      expect(blocked(screen.getByRole("button", { name: /^Start/ }))).toBe(true);

      otherTabs.set("idle");
      expect(notice()).not.toBeInTheDocument();
      expect(blocked(screen.getByRole("button", { name: "Saved" }))).toBe(false);
      expect(blocked(screen.getByRole("button", { name: /^Start/ }))).toBe(false);
    });

    it("says a change could not be saved because another tab signed out, with the app blocked", () => {
      const otherTabs = createOtherTabsStatus();
      setup({ otherTabs });
      otherTabs.set("lostChange");
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn't save: you signed out in another tab.",
      );
      expect(blocked(screen.getByRole("alert"))).toBe(false);
      expect(blocked(screen.getByRole("button", { name: "Saved" }))).toBe(true);
    });

    it("is translated", () => {
      const otherTabs = createOtherTabsStatus();
      setup({ language: "es", otherTabs });
      otherTabs.set("signingOut");
      expect(screen.getByText("Cerrando sesión en otra pestaña…")).toHaveAttribute(
        "role",
        "status",
      );
      otherTabs.set("lostChange");
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No se pudo guardar: se cerró la sesión en otra pestaña.",
      );
    });

    it("keeps the sign-out texts exactly as they were, never the deletion ones", () => {
      const otherTabs = createOtherTabsStatus();
      setup({ otherTabs });
      otherTabs.set("signingOut");
      expect(screen.getByText(/^Signing out in another tab…$/)).toHaveAttribute("role", "status");
      expect(screen.queryByText("Deleting the account in another tab…")).not.toBeInTheDocument();
      otherTabs.set("lostChange");
      expect(screen.getByRole("alert")).toHaveTextContent(
        /^Couldn't save: you signed out in another tab\.$/,
      );
    });

    it("shows that another tab is deleting the account, blocking this one", () => {
      const otherTabs = createOtherTabsStatus();
      setup({ otherTabs });
      otherTabs.set("deletingAccount");
      const notice = screen.getByText("Deleting the account in another tab…");
      expect(notice).toHaveAttribute("role", "status");
      expect(blocked(notice)).toBe(false);
      expect(blocked(screen.getByRole("button", { name: "Saved" }))).toBe(true);
      expect(screen.queryByText("Signing out in another tab…")).not.toBeInTheDocument();
    });

    it("says a change could not be saved because another tab deleted the account", () => {
      const otherTabs = createOtherTabsStatus();
      setup({ otherTabs });
      otherTabs.set("lostChangeAccountDeleted");
      expect(screen.getByRole("alert")).toHaveTextContent(
        /^Couldn't save: the account was deleted in another tab\.$/,
      );
      expect(blocked(screen.getByRole("button", { name: "Saved" }))).toBe(true);
    });

    it("translates the deletion in another tab", () => {
      const otherTabs = createOtherTabsStatus();
      setup({ language: "es", otherTabs });
      otherTabs.set("deletingAccount");
      expect(screen.getByText("Borrando la cuenta en otra pestaña…")).toHaveAttribute(
        "role",
        "status",
      );
      otherTabs.set("lostChangeAccountDeleted");
      expect(screen.getByRole("alert")).toHaveTextContent(
        /^No se pudo guardar: se borró la cuenta en otra pestaña\.$/,
      );
    });
  });

  it("explains a refused sign-out, keeps the session and does not reload", async () => {
    const { reload } = setup({ signOut: () => Promise.reject(new Error("network")) });
    await click("Profile");
    await click("Sign out");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't sign you out. Please try again.",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
    expect(screen.getByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("deleting the account", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const accept = async () => {
    await click("Profile");
    await click("Delete account");
    await click("Delete my account");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };

  it("reloads the page once the account is gone, so a later sign-in here starts afresh", async () => {
    const { reload } = setup();
    await accept();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("says nothing was deleted when a change in another tab held it up", async () => {
    const { reload } = setup({
      language: "es",
      deleteAccount: () =>
        deleteAccountOf({
          identity: {
            isRecentlyConfirmed: () => Promise.resolve(true),
            confirm: () => Promise.resolve(),
            confirmedByRedirect: () => Promise.resolve(false),
            remove: () => Promise.resolve(),
          },
          data: { erase: () => Promise.resolve() },
          // That tab's change did not let go within the wait.
          otherTabs: { holdOff: () => Promise.resolve(null), changeWaitingHere: () => false },
        }),
    });
    await click("Perfil");
    await click("Eliminar cuenta");
    await click("Eliminar mi cuenta");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^No se borró nada: hay un cambio guardándose en otra pestaña\. Prueba de nuevo en unos segundos\.$/,
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload when the deletion fails, and says why", async () => {
    const { reload } = setup({ deleteAccount: () => Promise.reject(new AuthFailure("network")) });
    await accept();
    expect(screen.getByRole("alert")).toHaveTextContent(/connection/);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("finding by email", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const toggle = () => screen.getByRole("switch", { name: "Let people find me by email" });
  const stored = (email: string) => localStorage.getItem(`sportime.fakeDirectory.${email}`);

  it("offers the signed-in user's own listing on Profile, and lists their Google name", async () => {
    const directoryFor = vi.fn((user: User) => createFakeDirectoryListing(user));
    setup({ directoryFor });
    await click("Profile");
    expect(directoryFor).toHaveBeenCalledWith(person("alice"));
    await act(async () => {
      fireEvent.click(toggle());
      await Promise.resolve();
    });
    expect(toggle()).toBeChecked();
    expect(JSON.parse(stored("alice@example.com") ?? "null")).toMatchObject({ uid: "alice" });
  });

  it("follows the account when another one signs in here", async () => {
    await createFakeDirectoryListing(person("alice")).list();
    const { switchTo } = setup({ directoryFor: (user) => createFakeDirectoryListing(user) });
    await click("Profile");
    expect(toggle()).toBeChecked();
    switchTo("bob");
    await click("Profile");
    expect(toggle()).not.toBeChecked();
  });

  it("keeps the entry on the server when signing out, which only erases this device", async () => {
    await createFakeDirectoryListing(person("alice")).list();
    const { signOut } = setup({ directoryFor: (user) => createFakeDirectoryListing(user) });
    await click("Profile");
    await click("Sign out");
    expect(signOut).toHaveBeenCalledOnce();
    expect(stored("alice@example.com")).not.toBeNull();
  });
});

describe("contacts", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const settle = () =>
    act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        }),
    );
  const list = () => screen.queryByRole("list", { name: "Contacts" });

  it("adds, lists and removes the signed-in account's contacts from Profile", async () => {
    await createFakeDirectoryListing(person("bob")).list();
    const { switchTo } = setup();
    await click("Profile");
    await click("Contacts, 0 contacts");
    fireEvent.change(screen.getByRole("textbox", { name: "Contact's email" }), {
      target: { value: "bob@example.com" },
    });
    await click("Add");
    await settle();
    expect(within(list() ?? document.body).getAllByRole("listitem")).toHaveLength(1);
    expect(list()).toHaveTextContent("bob@example.com");
    await click("Back");
    expect(screen.getByRole("button", { name: "Contacts, 1 contact" })).toHaveTextContent(
      "Contacts · 1",
    );

    // Another account signed in here sees its own contacts.
    switchTo("carol");
    await click("Profile");
    await click("Contacts, 0 contacts");
    expect(list()).not.toBeInTheDocument();
    expect(screen.getByText(/No contacts yet/)).toBeInTheDocument();
  });

  it("offers the signed-in user's own switch to be found by email on the Contacts screen", async () => {
    setup({ directoryFor: (user) => createFakeDirectoryListing(user) });
    await click("Profile");
    await click(/^Contacts\b/);
    const toggle = () => screen.getByRole("switch", { name: "Let people find me by email" });
    await act(async () => {
      fireEvent.click(toggle());
      await Promise.resolve();
    });
    expect(toggle()).toBeChecked();
    expect(
      JSON.parse(localStorage.getItem("sportime.fakeDirectory.alice@example.com") ?? "null"),
    ).toMatchObject({ uid: "alice" });
    await click("Back");
    expect(toggle()).toBeChecked();
  });
});

describe("sharing a routine", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("sends as the signed-in user, and follows the account when another signs in", async () => {
    localStorage.setItem(
      "sportime.fakeContacts.alice",
      JSON.stringify([{ uid: "bob", name: "Bob", photo: "", email: "bob@example.com" }]),
    );
    // Bob still lets people find him by email, so the copy may reach him (T29 W1).
    localStorage.setItem("sportime.fakeDirectory.bob@example.com", JSON.stringify({ uid: "bob" }));
    await createFakeRoutineLibrary("alice").save({ name: "Legs", createdAt: 1, stages: [] });
    const sharingFor = vi.fn((user: User) => createFakeRoutineSharing(user));
    const { switchTo } = setup({ sharingFor });
    await click("Profile");
    await click("Routines");
    await click(/^\u2068Legs\u2069 /);
    expect(sharingFor).toHaveBeenLastCalledWith(person("alice"));
    await click("Share \u2068Legs\u2069");
    fireEvent.click(screen.getByRole("checkbox", { name: "\u2068Bob\u2069" }));
    await click("Continue");
    await click("Send");
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
    expect(Object.values(fakeInboxOf("bob"))).toEqual([
      expect.objectContaining({ fromUid: "alice", fromEmail: "alice@example.com", name: "Legs" }),
    ]);

    switchTo("carol");
    expect(sharingFor).toHaveBeenLastCalledWith(person("carol"));
  });
});

describe("receiving routines (T26, S12)", () => {
  it("receives the signed-in account's inbox, and only the next account's after a switch", () => {
    const events: string[] = [];
    const receivingFor = (userId: string): InboxReceiving => ({
      start() {
        events.push(`start ${userId}`);
        return () => {
          events.push(`stop ${userId}`);
        };
      },
      discard: () => Promise.resolve(),
    });
    const { switchTo } = setup({ receivingFor });
    expect(events.at(-1)).toBe("start alice");
    switchTo("carol");
    expect(events.slice(-2)).toEqual(["stop alice", "start carol"]);
  });
});

describe("new routines and blocked senders (T27)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("follow the signed-in account", async () => {
    const sender = { uid: "dan", name: "Dan", email: "dan@example.com" };
    await createFakeRoutineLibrary("alice").receive({
      id: "r1",
      name: "Legs",
      createdAt: 1,
      stages: [],
      receivedFrom: sender,
    });
    await createFakeBlockedSenders("carol").block(sender);
    const { switchTo } = setup({ withNotice: true });
    await click("Profile");
    expect(screen.getByRole("button", { name: /^Routines\b/ })).toHaveAccessibleName(
      "Routines, 1 new routine",
    );
    await click(/^Contacts\b/);
    await click("Blocked");
    expect(screen.getByText(/You haven't blocked anyone/)).toBeInTheDocument();

    switchTo("carol");
    await click("Profile");
    expect(screen.getByRole("button", { name: /^Routines\b/ })).toHaveAccessibleName("Routines");
    await click(/^Contacts\b/);
    await click("Blocked");
    expect(screen.getByRole("button", { name: "Unblock ⁨Dan⁩" })).toBeInTheDocument();
  });
});

describe("What's new for the signed-in account (feature-help T5, D7)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const sheet = () => screen.queryByRole("dialog", { name: "What's new" });

  it("shows nothing until the account's creation time is known, then shows an existing one the sheet", () => {
    const { report } = setup();
    // The user as first reported, with no creation time, as a cached session is.
    expect(sheet()).not.toBeInTheDocument();
    report({ ...person("alice"), createdAt: new Date(2025, 4, 1).getTime() });
    expect(sheet()).toBeInTheDocument();
  });

  it("shows nothing to an account created on the entries' day", () => {
    const { report } = setup();
    report({ ...person("alice"), createdAt: new Date(2026, 11, 22, 12).getTime() });
    expect(sheet()).not.toBeInTheDocument();
  });
});
