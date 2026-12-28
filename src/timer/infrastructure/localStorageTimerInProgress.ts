import type { Locks } from "../../account/infrastructure/accountLock";
import type { TimerInProgressStore } from "../application/ports";
import { parseKeptTimer, type KeptTimer } from "../domain/keptTimer";

/** Where an account's timer in progress is kept on this device. */
export const timerInProgressKey = (userId: string) => `sportime.timer.${userId}`;

interface Options {
  /**
   * The browser's Web Locks, which it lets go of by itself when a page closes or dies: how a tab
   * tells that a timer is still running in another one (gym-mode D6). Without them it cannot be
   * told, and the timer is offered; its session is still one, as it has one id.
   */
  locks?: Locks | undefined;
  /** Whether the account's session ended in another tab: nothing is kept any more. */
  ended?: () => boolean;
}

/**
 * The timer in progress (gym-mode D1), kept in this browser only. Erased with the rest of the
 * account's data on this device when signing out or deleting the account.
 */
export function createLocalStorageTimerInProgress(
  userId: string,
  { locks, ended = () => false }: Options = {},
): TimerInProgressStore {
  const key = timerInProgressKey(userId);
  const lockName = (id: string) => `${key}.${id}`;

  const attempt = <T>(what: string, run: () => T, otherwise: T): T => {
    try {
      return run();
    } catch (error) {
      // Storage full or blocked: the timer goes on, only a reload cannot offer it back.
      console.warn(`Could not ${what} the timer in progress:`, error);
      return otherwise;
    }
  };

  const erase = () => {
    attempt(
      "erase",
      () => {
        localStorage.removeItem(key);
      },
      undefined,
    );
  };

  const load = (): KeptTimer | null => {
    const raw = attempt("read", () => localStorage.getItem(key), null);
    if (raw === null) return null;
    let kept: KeptTimer | null = null;
    try {
      kept = parseKeptTimer(JSON.parse(raw));
    } catch {
      // Not JSON: dropped below, like anything else it cannot read.
    }
    // Never offered half right, nor again.
    if (kept === null) erase();
    return kept;
  };

  return {
    load,
    save(kept) {
      if (ended()) return;
      const saved = attempt(
        "keep",
        () => {
          localStorage.setItem(key, JSON.stringify(kept));
          return true;
        },
        false,
      );
      // What it had before is no longer so, and would come back at the wrong time.
      if (!saved) erase();
    },
    erase(id) {
      if (id === undefined || load()?.id === id) erase();
    },
    hold(id) {
      let letGo: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        letGo = resolve;
      });
      // Refused, as if there were no locks.
      locks?.request(lockName(id), { mode: "exclusive" }, () => held).catch(() => undefined);
      return letGo;
    },
    whenFree(id, onFree) {
      let waiting = true;
      const free = () => {
        if (!waiting) return;
        waiting = false;
        onFree();
      };
      // Shared, so tabs that only ask never wait for each other.
      if (locks) {
        locks.request(lockName(id), { mode: "shared" }, () => Promise.resolve()).then(free, free);
      } else free();
      return () => {
        waiting = false;
      };
    },
    subscribe(listener) {
      const onStorage = (event: StorageEvent) => {
        // No key: the whole storage was cleared.
        if (event.key === key || event.key === null) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
