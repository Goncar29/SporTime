// @vitest-environment node
import { describe, expect, it, vi } from "vite-plus/test";
import type { User } from "../domain/user";
import type { AuthGateway } from "./ports";
import { holdWhileEndingElsewhere } from "./heldSessionGateway";

const carlos: User = { id: "u1", name: "Carlos", email: "c@example.com", photoUrl: null };

function setup() {
  let emit: (user: User | null) => void = () => undefined;
  const unsubscribeInner = vi.fn();
  const inner: AuthGateway = {
    subscribe: vi.fn((listener: (user: User | null) => void) => {
      emit = listener;
      return unsubscribeInner;
    }),
    signIn: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => Promise.resolve()),
    completePendingSignIn: vi.fn(() => Promise.resolve()),
  };
  let active = false;
  const endingListeners = new Set<() => void>();
  const ending = {
    active: () => active,
    subscribe: (listener: () => void) => {
      endingListeners.add(listener);
      return () => {
        endingListeners.delete(listener);
      };
    },
  };
  const listener = vi.fn();
  return {
    gateway: holdWhileEndingElsewhere(inner, ending),
    inner,
    listener,
    unsubscribeInner,
    endingListeners,
    emit: (user: User | null) => emit(user),
    setActive: (next: boolean) => {
      active = next;
      endingListeners.forEach((each) => {
        each();
      });
    },
  };
}

describe("holdWhileEndingElsewhere", () => {
  it("reports users and sign-outs as they come while no other tab ends the session", () => {
    const { gateway, listener, emit } = setup();
    gateway.subscribe(listener);
    emit(carlos);
    emit(null);
    expect(listener.mock.calls).toEqual([[carlos], [null]]);
  });

  it("keeps the signed-in screen while another tab signs out, so a lost change can be explained before the reload", () => {
    const { gateway, listener, emit, setActive } = setup();
    gateway.subscribe(listener);
    emit(carlos);
    setActive(true);
    emit(null);
    expect(listener.mock.calls).toEqual([[carlos]]);
  });

  it("keeps holding while the other tab's status moves from one ending to another, as to a lost change", () => {
    const { gateway, listener, emit, setActive } = setup();
    gateway.subscribe(listener);
    emit(carlos);
    setActive(true);
    emit(null);
    setActive(true);
    expect(listener.mock.calls).toEqual([[carlos]]);
  });

  it("reports the held sign-out once the other tab no longer ends the session", () => {
    const { gateway, listener, emit, setActive } = setup();
    gateway.subscribe(listener);
    emit(carlos);
    setActive(true);
    emit(null);
    setActive(false);
    expect(listener.mock.calls).toEqual([[carlos], [null]]);
  });

  it("drops a held sign-out that a signed-in user replaced", () => {
    const { gateway, listener, emit, setActive } = setup();
    gateway.subscribe(listener);
    setActive(true);
    emit(null);
    emit(carlos);
    setActive(false);
    expect(listener.mock.calls).toEqual([[carlos]]);
  });

  it("reports nothing more when the other tab stops ending the session without a sign-out here", () => {
    const { gateway, listener, emit, setActive } = setup();
    gateway.subscribe(listener);
    emit(carlos);
    setActive(true);
    setActive(false);
    expect(listener.mock.calls).toEqual([[carlos]]);
  });

  it("stops following both the provider and the other tabs once unsubscribed", () => {
    const { gateway, listener, unsubscribeInner, endingListeners } = setup();
    const unsubscribe = gateway.subscribe(listener);
    unsubscribe();
    expect(unsubscribeInner).toHaveBeenCalledOnce();
    expect(endingListeners.size).toBe(0);
  });
});
