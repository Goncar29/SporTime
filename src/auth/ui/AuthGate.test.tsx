import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "../../i18n/ui/I18nProvider";
import type { AuthGateway } from "../application/ports";
import { AuthFailure, type User } from "../domain/user";
import { AccountMenu } from "./AccountMenu";
import { AuthGate } from "./AuthGate";

const carlos: User = {
  id: "u1",
  name: "Carlos Gonzalez",
  email: "c@example.com",
  photoUrl: "https://example.com/p.jpg",
};

/** Signing out goes through the account's stores; SignedInApp's tests cover it. */
const idleSignOut = {
  signingOut: false,
  unsent: false,
  failed: false,
  start: vi.fn(),
  stay: vi.fn(),
  signOutAnyway: vi.fn(),
};

function setup({ language = "en", gateway = {} as Partial<AuthGateway> } = {}) {
  let emit: (user: User | null) => void = () => undefined;
  const fake = {
    subscribe: vi.fn((listener: (user: User | null) => void) => {
      emit = listener;
      return () => undefined;
    }),
    signIn: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => Promise.resolve()),
    completePendingSignIn: vi.fn(() => Promise.resolve()),
    ...gateway,
  };
  render(
    <I18nProvider store={{ get: () => language, set: vi.fn() }} browserLanguages={[]}>
      <AuthGate gateway={fake}>
        <p>Private app</p>
        <AccountMenu signOut={idleSignOut} />
      </AuthGate>
    </I18nProvider>,
  );
  return { fake, emit: (user: User | null) => act(() => emit(user)) };
}

const googleButton = () => screen.getByRole("button", { name: "Continue with Google" });

describe("AuthGate", () => {
  it("shows neither the app nor the sign-in button until the session is known", () => {
    setup();
    expect(screen.queryByText("Private app")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue with Google" })).not.toBeInTheDocument();
  });

  it("requires signing in, and says which data is used", () => {
    const { emit } = setup();
    emit(null);
    expect(screen.queryByText("Private app")).not.toBeInTheDocument();
    expect(googleButton()).toBeInTheDocument();
    expect(
      screen.getByText(
        "We only use your name, email, profile photo and the date you started using Sportime.",
      ),
    ).toBeInTheDocument();
  });

  it("starts the Google sign-in from the button", async () => {
    const { emit, fake } = setup();
    emit(null);
    await act(async () => {
      fireEvent.click(googleButton());
      await Promise.resolve();
    });
    expect(fake.signIn).toHaveBeenCalledOnce();
  });

  it("does not start a second sign-in while one is in progress", async () => {
    const pending = new Promise<void>(() => undefined);
    const { emit, fake } = setup({ gateway: { signIn: vi.fn(() => pending) } });
    emit(null);
    fireEvent.click(googleButton());
    await act(() => Promise.resolve());
    const button = screen.getByRole("button", { name: "Opening Google…" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(fake.signIn).toHaveBeenCalledOnce();
  });

  it("shows the app once signed in, and leaves it after signing out", () => {
    const { emit } = setup();
    emit(carlos);
    expect(screen.getByText("Private app")).toBeInTheDocument();
    expect(screen.getByText("Carlos Gonzalez")).toBeInTheDocument();

    emit(null);
    expect(screen.queryByText("Private app")).not.toBeInTheDocument();
    expect(googleButton()).toBeInTheDocument();
  });

  it("explains a missing connection", async () => {
    const { emit } = setup({
      gateway: { signIn: vi.fn(() => Promise.reject(new AuthFailure("network"))) },
    });
    emit(null);
    await act(async () => {
      fireEvent.click(googleButton());
      await Promise.resolve();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/connection/);
    expect(googleButton()).toBeEnabled();
  });

  it("stays quiet when the user cancels", async () => {
    const { emit } = setup({
      gateway: { signIn: vi.fn(() => Promise.reject(new AuthFailure("cancelled"))) },
    });
    emit(null);
    await act(async () => {
      fireEvent.click(googleButton());
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(googleButton()).toBeEnabled();
  });

  it("reports a failed redirect sign-in when returning to the app", async () => {
    const { emit } = setup({
      gateway: {
        completePendingSignIn: vi.fn(() => Promise.reject(new AuthFailure("unknown"))),
      },
    });
    await act(() => Promise.resolve());
    emit(null);
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn't sign you in/);
  });

  it("re-enables sign-in after returning from Google with the back button", async () => {
    const { emit } = setup({
      gateway: { signIn: vi.fn(() => new Promise<void>(() => undefined)) },
    });
    emit(null);
    fireEvent.click(googleButton());
    await act(() => Promise.resolve());
    expect(screen.getByRole("button", { name: "Opening Google…" })).toBeDisabled();

    const restored = new Event("pageshow");
    Object.defineProperty(restored, "persisted", { value: true });
    act(() => {
      window.dispatchEvent(restored);
    });
    expect(googleButton()).toBeEnabled();
  });

  it("does not show an old failure after signing in and out", async () => {
    const { emit } = setup({
      gateway: {
        completePendingSignIn: vi.fn(() => Promise.reject(new AuthFailure("unknown"))),
      },
    });
    await act(() => Promise.resolve());
    emit(carlos);
    emit(null);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("is translated", () => {
    const { emit } = setup({ language: "es" });
    emit(null);
    expect(screen.getByRole("button", { name: "Continuar con Google" })).toBeInTheDocument();
  });
});

describe("AccountMenu", () => {
  it("shows the photo without sending the app address to the image host", () => {
    const { emit } = setup();
    emit(carlos);
    const photo = screen.getByRole("img");
    expect(photo).toHaveAttribute("src", carlos.photoUrl);
    expect(photo).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("starts the account's sign-out from its button", () => {
    const { emit } = setup();
    emit(carlos);
    idleSignOut.start.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(idleSignOut.start).toHaveBeenCalledOnce();
  });

  it("shows initials when there is no photo", () => {
    const { emit } = setup();
    emit({ ...carlos, photoUrl: null });
    expect(screen.getByText("CG")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("falls back to initials when the photo cannot load, such as offline", () => {
    const { emit } = setup();
    emit(carlos);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByText("CG")).toBeInTheDocument();
  });

  it("shows the privacy notice before anyone signs in, and comes back", () => {
    const { emit } = setup();
    emit(null);
    fireEvent.click(screen.getByRole("button", { name: "Privacy" }));
    expect(screen.getByRole("main")).toHaveTextContent(
      /name, email and profile photo, to show who is signed in, and the date you started using Sportime, only to know whether to show you the welcome tour and which news to show you; that date comes with your sign-in, and we don't store it anywhere else\./,
    );
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
  });

  it("tells in Spanish too that signing out erases the data from this device", () => {
    const { emit } = setup({ language: "es" });
    emit(null);
    fireEvent.click(screen.getByRole("button", { name: "Privacidad" }));
    const notice = screen.getByRole("main");
    expect(notice).toHaveTextContent(/se borra de este dispositivo al cerrar sesión/);
    expect(notice).not.toHaveTextContent(/siguen en este navegador después de cerrar sesión/);
  });
});
