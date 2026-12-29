import type { Locks } from "../../account/infrastructure/accountLock";
import type { TimerInProgressStore } from "../application/ports";
import { parseKeptTimer, type KeptTimer } from "../domain/keptTimer";

/** How the key of every kept timer starts, whoever it is of. */
const HEAD = "sportime.timer#";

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
 * The timers in progress (gym-mode D1), kept in this browser only. Erased with the rest of the
 * account's data on this device when signing out or deleting the account.
 */
export function createLocalStorageTimerInProgress(
  userId: string,
  { locks, ended = () => false }: Options = {},
): TimerInProgressStore {
  /**
   * Each run under a key of its own (gym-mode D11): the run's id, which never has a dot, and after
   * the first one the whole account's id, so no account is taken for one whose id ends the same.
   */
  const keyOf = (id: string) => `${HEAD}${id}.${userId}`;

  const attempt = <T>(what: string, run: () => T, otherwise: T): T => {
    try {
      return run();
    } catch (error) {
      // Storage full or blocked: the timer goes on, only a reload cannot offer it back.
      console.warn(`Could not ${what} a timer in progress:`, error);
      return otherwise;
    }
  };

  /** The run a key keeps, or null when it is not one of this account's. */
  const runOf = (name: string): string | null => {
    if (!name.startsWith(HEAD)) return null;
    const dot = name.indexOf(".", HEAD.length);
    return dot >= 0 && name.slice(dot + 1) === userId ? name.slice(HEAD.length, dot) : null;
  };

  const keys = (): string[] =>
    attempt(
      "read",
      () =>
        Array.from(
          { length: localStorage.length },
          (_, index) => localStorage.key(index) ?? "",
        ).filter((name) => runOf(name) !== null),
      [],
    );

  const eraseKey = (name: string) => {
    attempt(
      "erase",
      () => {
        localStorage.removeItem(name);
      },
      undefined,
    );
  };

  const load = (name: string): KeptTimer | null => {
    const raw = attempt("read", () => localStorage.getItem(name), null);
    if (raw === null) return null;
    let kept: KeptTimer | null = null;
    try {
      kept = parseKeptTimer(JSON.parse(raw));
    } catch {
      // Not JSON: dropped below, like anything else it cannot read. The error quotes what it read.
    }
    if (kept !== null && kept.id === runOf(name)) return kept;
    // Never offered half right, nor again; what it held is not told (D12).
    console.warn("A timer in progress could not be read, and was dropped");
    eraseKey(name);
    return null;
  };

  return {
    loadAll: () =>
      keys()
        .flatMap((name) => load(name) ?? [])
        // Started in the same moment, always in the same order.
        .sort((a, b) => a.startedAt - b.startedAt || (a.id < b.id ? -1 : 1)),
    save(kept) {
      if (ended()) return;
      const name = keyOf(kept.id);
      const saved = attempt(
        "keep",
        () => {
          localStorage.setItem(name, JSON.stringify(kept));
          return true;
        },
        false,
      );
      // What it had of this one is no longer so, and would come back at the wrong time. The others
      // stay: a full storage is never made room for with one still to be answered (D11).
      if (!saved) eraseKey(name);
    },
    erase(id) {
      eraseKey(keyOf(id));
    },
    eraseAll() {
      keys().forEach(eraseKey);
    },
    hold(id) {
      let letGo: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        letGo = resolve;
      });
      // Refused, as if there were no locks.
      locks?.request(keyOf(id), { mode: "exclusive" }, () => held).catch(() => undefined);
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
        locks.request(keyOf(id), { mode: "shared" }, () => Promise.resolve()).then(free, free);
      } else free();
      return () => {
        waiting = false;
      };
    },
    subscribe(listener) {
      const onStorage = (event: StorageEvent) => {
        // No key: the whole storage was cleared.
        if (event.key === null || runOf(event.key) !== null) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
