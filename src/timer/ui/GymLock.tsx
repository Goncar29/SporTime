import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { focusIsLost } from "../../shared/ui/useHeadingFocus";
import type { PhaseKind } from "../../workouts/domain/timeline";
import { gymShift } from "../domain/gymMode";
import styles from "./GymLock.module.css";

/** How long it is held to unlock it (gym-mode S8). */
const HOLD_MS = 1_000;
/** A finger that goes farther than this is brushing the screen, not holding it. */
const STRAY_PX = 40;
/** How long it still covers the screen when what it showed ends by itself, for a touch on its way. */
const ENDED_MS = 1_000;
/** The same once the last finger or key is lifted: the click it sends comes right after. */
const LIFTED_MS = 150;

/** What would scroll the page behind. */
const SCROLL_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);
/** What presses a button. */
const PRESS_KEYS: ReadonlySet<string> = new Set(["Enter", " "]);

/** How wide a clock is, in ems: "00:00", "0:00:00" and "00:00:00". */
const clockEms = (clock: string) => (clock.length <= 5 ? 2.4 : clock.length <= 7 ? 3.4 : 3.9);

/** What the locked screen shows (gym-mode S2): what the usual one says of the phase, in big. */
export interface GymFace {
  phase: PhaseKind;
  name: string;
  counters?: readonly string[];
  clock: string;
  next?: string | undefined;
  /** How far the run is, which moves it from time to time (D9). */
  positionMs: number;
}

interface GymLockProps {
  /** The screen's own main part, or something inside it. */
  as: "main" | "div";
  /** Null while unlocked. */
  face: GymFace | null;
  onUnlock: () => void;
}

interface Hold {
  timer: ReturnType<typeof setTimeout>;
  /** The finger that holds; null for a key. */
  finger: { id: number; x: number; y: number } | null;
}

/**
 * The gym mode's locked screen (gym-mode S2, S8, D8): over the page, where nothing acts by a touch,
 * a click or a key. Holding 1 s anywhere, or Enter or Space on its button, unlocks it. A screen
 * reader's activation sends that button a click with nothing held: it is known from a touch because
 * the button is transparent to pointers, so no finger or mouse can ever press it.
 *
 * Always rendered, as it goes on covering the screen, unseen, until what was pressed is lifted, so
 * that never presses what appears under it.
 */
export function GymLock({ as: Root, face, onUnlock }: GymLockProps) {
  const { t } = useI18n();
  const noteId = useId();
  const locked = face !== null;
  const [covering, setCovering] = useState(locked);
  if (locked && !covering) setCovering(true);
  const [holding, setHolding] = useState(false);
  const root = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  /** Every finger, or mouse button, that is down on it. */
  const fingers = useRef(new Set<number>());
  /** The Enter or Space that is down. */
  const pressedKey = useRef<string | null>(null);
  const hold = useRef<Hold | null>(null);
  const byHand = useRef(false);
  /** Told of each press and lift, for the cover to go once there is none. */
  const pressesChanged = useRef<() => void>(() => undefined);

  const cancelHold = () => {
    if (!hold.current) return;
    clearTimeout(hold.current.timer);
    hold.current = null;
    setHolding(false);
  };
  const unlock = () => {
    cancelHold();
    byHand.current = true;
    onUnlock();
  };
  const startHold = (finger: Hold["finger"]) => {
    if (hold.current) return;
    const timer = setTimeout(() => {
      latest.current.unlock();
    }, HOLD_MS);
    hold.current = { finger, timer };
    setHolding(true);
  };
  // Read by what outlives a render: the hold's timer and the listeners below.
  const latest = useRef({ locked, cancelHold, unlock, startHold });
  useLayoutEffect(() => {
    latest.current = { locked, cancelHold, unlock, startHold };
  });

  // The focus goes to the one control there is, and back to where it was if that is still there.
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (locked) {
      byHand.current = false;
      if (document.activeElement !== button.current) opener.current = document.activeElement;
      button.current?.focus({ preventScroll: true });
      return;
    }
    latest.current.cancelHold();
    const back = opener.current;
    opener.current = null;
    if (back instanceof HTMLElement && back.isConnected && focusIsLost()) {
      back.focus({ preventScroll: true });
    }
  }, [locked]);

  useEffect(() => {
    if (!covering) return undefined;
    const lifted = ({ pointerId }: PointerEvent) => {
      if (hold.current?.finger?.id === pointerId) latest.current.cancelHold();
      if (fingers.current.delete(pointerId)) pressesChanged.current();
    };
    const moved = ({ pointerId, clientX, clientY }: PointerEvent) => {
      const finger = hold.current?.finger;
      if (!finger || finger.id !== pointerId) return;
      if (Math.hypot(clientX - finger.x, clientY - finger.y) > STRAY_PX) {
        latest.current.cancelHold();
      }
    };
    /** Whatever is lifted while the page is away is not told. */
    const left = () => {
      latest.current.cancelHold();
      fingers.current.clear();
      pressedKey.current = null;
      pressesChanged.current();
    };
    const keyDown = (event: KeyboardEvent) => {
      // The browser's own: its shortcuts, and Tab, which is never trapped.
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const isLocked = latest.current.locked;
      if (!PRESS_KEYS.has(event.key)) {
        if (isLocked && SCROLL_KEYS.has(event.key)) event.preventDefault();
        return;
      }
      event.preventDefault();
      // Nor does what comes up under it hear of a key pressed over the cover.
      event.stopPropagation();
      // One held since before, as the Enter that started the timer, does not count.
      if (event.repeat || pressedKey.current !== null) return;
      pressedKey.current = event.key;
      pressesChanged.current();
      if (isLocked && event.target === button.current) latest.current.startHold(null);
    };
    const keyUp = (event: KeyboardEvent) => {
      if (!PRESS_KEYS.has(event.key)) return;
      // Space presses a button as it is lifted.
      event.preventDefault();
      if (event.key !== pressedKey.current) return;
      pressedKey.current = null;
      if (hold.current?.finger === null) latest.current.cancelHold();
      pressesChanged.current();
    };
    const wheel = (event: WheelEvent) => {
      // With Ctrl it zooms, which the page never takes away.
      if (!event.ctrlKey) event.preventDefault();
    };
    const element = root.current;
    window.addEventListener("pointerup", lifted, true);
    window.addEventListener("pointercancel", lifted, true);
    window.addEventListener("pointermove", moved, true);
    window.addEventListener("blur", left);
    document.addEventListener("visibilitychange", left);
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp, true);
    element?.addEventListener("wheel", wheel, { passive: false });
    return () => {
      window.removeEventListener("pointerup", lifted, true);
      window.removeEventListener("pointercancel", lifted, true);
      window.removeEventListener("pointermove", moved, true);
      window.removeEventListener("blur", left);
      document.removeEventListener("visibilitychange", left);
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp, true);
      element?.removeEventListener("wheel", wheel);
      left();
    };
  }, [covering]);

  // Unlocked, it goes once nothing is pressed any more.
  useEffect(() => {
    if (locked || !covering) return undefined;
    const until = performance.now() + (byHand.current ? 0 : ENDED_MS);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(timer);
      if (fingers.current.size > 0 || pressedKey.current !== null) return;
      timer = setTimeout(
        () => {
          setCovering(false);
        },
        Math.max(LIFTED_MS, until - performance.now()),
      );
    };
    settle();
    pressesChanged.current = settle;
    return () => {
      clearTimeout(timer);
      pressesChanged.current = () => undefined;
    };
  }, [locked, covering]);

  if (!covering) return null;
  const shift = gymShift(face?.positionMs ?? 0);
  return (
    <Root
      ref={(element: HTMLElement | null) => {
        root.current = element;
      }}
      className={styles.cover}
      data-locked={locked}
      data-holding={holding}
      data-phase={face?.phase}
      aria-hidden={locked ? undefined : true}
      style={{ "--hold": `${HOLD_MS}ms` } as CSSProperties}
      onPointerDown={(event) => {
        // The first finger down: the end of any other was never told.
        if (event.isPrimary) {
          cancelHold();
          fingers.current.clear();
        }
        fingers.current.add(event.pointerId);
        pressesChanged.current();
        if (!locked || event.button > 0) return;
        startHold({ id: event.pointerId, x: event.clientX, y: event.clientY });
      }}
      onMouseDown={(event) => {
        // Else it would select text, or take the focus from the button.
        event.preventDefault();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
    >
      {face && (
        <>
          <div className={styles.progress} aria-hidden="true" />
          <div className={styles.sheet} style={{ "--x": shift.x, "--y": shift.y } as CSSProperties}>
            <div className={styles.header}>
              {Root === "main" ? (
                <h1 className={styles.name}>{face.name}</h1>
              ) : (
                <h2 className={styles.name}>{face.name}</h2>
              )}
              <p className={styles.counters}>
                {face.counters?.map((counter) => (
                  <span key={counter}>{counter}</span>
                ))}
              </p>
            </div>
            <div className={styles.clockArea}>
              <div
                role="timer"
                className={styles.clock}
                style={{ "--ems": clockEms(face.clock) } as CSSProperties}
              >
                {face.clock}
              </div>
            </div>
            <p className={styles.next}>{face.next}</p>
            <button
              ref={button}
              type="button"
              className={styles.unlock}
              aria-describedby={noteId}
              onClick={unlock}
            >
              {holding ? t.gymMode.holding : t.gymMode.unlock}
            </button>
            <span id={noteId} hidden>
              {t.gymMode.unlockNote}
            </span>
          </div>
        </>
      )}
    </Root>
  );
}
