import { useSyncExternalStore } from "react";

/** How many dialogs are shown now, wherever each one is rendered. */
let open = 0;
const listeners = new Set<() => void>();

const change = (by: number) => {
  open += by;
  listeners.forEach((listener) => {
    listener();
  });
};

/** Counts a dialog as open until the returned function is called. */
export function countOpenModal(): () => void {
  change(1);
  return () => {
    change(-1);
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Whether a dialog is open right now; in an effect, before what it changed is drawn again. */
export const isModalOpen = () => open > 0;

/** Whether a dialog is open, for what shows by itself and must not cover one (welcome-tour D5). */
export function useModalOpen(): boolean {
  return useSyncExternalStore(subscribe, isModalOpen);
}
