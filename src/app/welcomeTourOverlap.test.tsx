import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import type { SignOutResult } from "../account/application/signOut";
import type { User } from "../auth/domain/user";
import { AccountMenu } from "../auth/ui/AccountMenu";
import { AuthGate } from "../auth/ui/AuthGate";
import { createFakeHistoryLog } from "../history/infrastructure/fakeHistoryLog";
import { I18nProvider } from "../i18n/ui/I18nProvider";
import { createFakeContactStore } from "../contacts/infrastructure/fakeContactStore";
import { createFakeRoutineLibrary } from "../routines/infrastructure/fakeRoutineLibrary";
import { createFakeWorkoutLibrary } from "../workouts/infrastructure/fakeWorkoutLibrary";
import type { NewsEntry } from "../help/domain/news";
import { countOpenModal, useModalOpen } from "../shared/ui/openModals";
import { SignedInApp } from "./SignedInApp";

const later = vi.hoisted(() => ({ entries: [] as NewsEntry[] }));
vi.mock("../help/domain/news", async (original) => {
  const news = await original<typeof import("../help/domain/news")>();
  return {
    ...news,
    get NEWS() {
      return [...later.entries, ...news.NEWS];
    },
  };
});

const NOW = new Date(2027, 0, 10, 12).getTime();
const NEW = new Date(2026, 11, 27, 9).getTime();
const OLD = new Date(2026, 2, 3).getTime();
const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};
const all = () =>
  [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].map(
    (d) => d.querySelector("h2")?.textContent,
  );

function boot(scanned: string | null = null) {
  let report: (u: User | null) => void = () => undefined;
  const alice: User = { id: "alice", name: "alice", email: "a@example.com", photoUrl: null };
  const gateway = {
    subscribe(l: (u: User | null) => void) {
      report = l;
      l(alice);
      return () => undefined;
    },
    signIn: () => Promise.resolve(),
    signOut: () => Promise.resolve(),
    completePendingSignIn: () => Promise.resolve(),
  };
  let settle: (r: SignOutResult) => void = () => undefined;
  let failSignOut: (e: unknown) => void = () => undefined;
  const stores = {
    workouts: createFakeWorkoutLibrary("alice"),
    history: createFakeHistoryLog("alice"),
    routines: createFakeRoutineLibrary("alice"),
    contacts: createFakeContactStore("alice"),
    deleteAccount: () => Promise.resolve(),
    deletionConfirmedByRedirect: () => Promise.resolve(false),
    signOut: () =>
      new Promise<SignOutResult>((r, j) => {
        settle = r;
        failSignOut = j;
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
    <StrictMode>
      <I18nProvider store={{ get: () => "en", set: vi.fn() }} browserLanguages={["en"]}>
        <AuthGate gateway={gateway}>
          <SignedInApp
            timer={timer}
            storesFor={() => stores}
            reload={vi.fn()}
            pendingAdd={{ read: () => scanned, clear: () => undefined }}
            account={(s) => <AccountMenu signOut={s} />}
          />
        </AuthGate>
      </I18nProvider>
    </StrictMode>,
  );
  return {
    arrive: async (createdAt: number) => {
      act(() => report({ ...alice, createdAt }));
      await flush();
    },
    settle: async (r: SignOutResult) => {
      settle(r);
      await flush();
    },
    fail: async () => {
      failSignOut(new Error("x"));
      await flush();
    },
  };
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
beforeEach(() => {
  localStorage.clear();
  later.entries = [];
});

it("What's new does not open over a tour asked for in Profile before the account's date came (D5)", async () => {
  const app = boot();
  await flush();
  click("Profile");
  click("Welcome tour");
  await app.arrive(OLD);
  expect(all()).toEqual(["Welcome to SporTime"]);
});
it("the tour does not open over the unsent changes warning (D5)", async () => {
  const app = boot();
  await flush();
  click("Profile");
  click("Sign out");
  await flush();
  await app.arrive(NEW);
  await app.settle("unsent");
  expect(all()).toEqual(["Unsent changes"]);
  click("Stay");
  expect(all()).toEqual(["Welcome to SporTime"]);
});
it("What's new does not take the turn of a tour that waits for a contact being added (D5)", async () => {
  later.entries = [{ id: "2027-01-later", topic: "plates", date: "2027-01-05" }];
  const app = boot("bob@example.com");
  await flush();
  await app.arrive(NEW);
  expect(all()).toEqual([]);
});
it("closing one of two dialogs still leaves one open", () => {
  const Told = () => <p>{useModalOpen() ? "open" : "none"}</p>;
  render(<Told />);
  let one = () => {},
    two = () => {};
  act(() => {
    one = countOpenModal();
    two = countOpenModal();
  });
  act(() => two());
  expect(screen.getByText("open")).toBeInTheDocument();
  act(() => one());
  expect(screen.getByText("none")).toBeInTheDocument();
});
