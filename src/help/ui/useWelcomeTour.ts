import { useEffect, useRef, useState } from "react";
import { isModalOpen, useModalOpen } from "../../shared/ui/openModals";
import { isTourDue, markTourSeen } from "../application/helpProgress";
import { useHelpStore } from "./HelpStoreProvider";

/**
 * Its turn in this start (welcome-tour D3-D5): unknown until the account's date is, waiting for
 * what is in progress, shown, none when it is not due, or over once it was left.
 */
type Turn = "unknown" | "waiting" | "shown" | "none" | "over";

interface WelcomeTourOptions {
  /** When the signed-in account was created, in milliseconds, or null while unknown (D3). */
  accountCreatedAt: number | null;
  clock: { now: () => number };
  /** Something is in progress that the tour must not cover (D5). An open dialog also counts. */
  waits: boolean;
}

/**
 * When the welcome tour shows: once by itself, to a new account, as soon as nothing is in progress
 * (D3-D5); or whenever it is asked for, from Profile (D7).
 */
export function useWelcomeTour({ accountCreatedAt, clock, waits }: WelcomeTourOptions) {
  const store = useHelpStore();
  const [turn, setTurn] = useState<Turn>("unknown");
  /** What asked for it from Profile, which gets the focus back. */
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const covered = useModalOpen() || waits;

  // In an effect, as What's new does: asking writes the stored value back.
  useEffect(() => {
    if (accountCreatedAt === null) return;
    // Asked again when its wait ends: another tab may have shown it meanwhile.
    if (turn === "unknown" || (turn === "waiting" && !covered)) {
      const due = isTourDue(store, accountCreatedAt, clock.now());
      // One that opened in this same moment is counted, but not in `covered` yet.
      setTurn(!due ? "none" : covered || isModalOpen() ? "waiting" : "shown");
    }
  }, [turn, accountCreatedAt, covered, store, clock]);

  const lastOpener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // After the dialog's own cleanup, which gives focus to whatever was focused when it opened: in
    // Safari a click does not focus a button.
    if (opener) lastOpener.current = opener;
    else {
      lastOpener.current?.focus();
      lastOpener.current = null;
    }
  }, [opener]);

  return {
    /** Shown now, by itself or from Profile; the caller hides it while the session is ending. */
    shown: turn === "shown" || opener !== null,
    fromProfile: opener !== null,
    /** What's new waits for a start without the tour, from Profile too (D5): never both in one. */
    holdsNews: turn !== "none" || opener !== null,
    open: setOpener,
    /** Left in any way, it is marked as seen on this device (D4). */
    close: () => {
      markTourSeen(store);
      setOpener(null);
      setTurn("over");
    },
  };
}
