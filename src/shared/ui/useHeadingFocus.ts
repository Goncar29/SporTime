import { useEffect, useRef } from "react";

/** The shown screen's main heading. */
const findHeading = () => document.querySelector<HTMLElement>("main h1");

function focusHeading(heading: HTMLElement) {
  // Focusable from code only, so it is never a stop when tabbing.
  if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
  heading.focus();
}

/**
 * The focus went nowhere: the element that had it is gone, so the page has it again. Focus still on
 * something shown is the user's, and is never moved.
 */
export function focusIsLost(): boolean {
  const focused = document.activeElement;
  return focused === null || focused === document.body || !focused.isConnected;
}

/** Moves the focus to the shown screen's heading when what had it is gone; for one without a view. */
export function focusHeadingIfLost() {
  const heading = focusIsLost() ? findHeading() : null;
  if (heading) focusHeading(heading);
}

/**
 * When the screen shown changes and the focus went with the old one (the button that changed it
 * is gone), moves it to the new screen's main heading, so keyboard and screen reader users carry
 * on from its top instead of from the start of the page (T9 B4). Focus still on something shown,
 * such as a tab, stays there; nothing moves on the first screen. A screen whose code is still
 * loading gets the focus once its heading appears.
 */
export function useHeadingFocus(view: string) {
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return undefined;
    shown.current = view;
    if (!focusIsLost()) return undefined;
    const heading = findHeading();
    if (heading) {
      focusHeading(heading);
      return undefined;
    }
    const observer = new MutationObserver(() => {
      const appeared = findHeading();
      if (!appeared) return;
      observer.disconnect();
      // Unless the user moved on meanwhile.
      if (document.activeElement === null || document.activeElement === document.body) {
        focusHeading(appeared);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  }, [view]);
}
