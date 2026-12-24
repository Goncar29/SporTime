/** Whether this device has a network, as the browser reports it. */
export interface Connectivity {
  /** False only when the browser knows there is no network (navigator.onLine). */
  isOnline: () => boolean;
  /** Settles at once when online, otherwise on the browser's next 'online' event. */
  whenOnline: () => Promise<void>;
}

/**
 * The browser's own report: navigator.onLine and the window's 'online' event. Only an explicit
 * false is offline: where the runtime cannot tell (Node leaves navigator.onLine undefined), the
 * server's own answer decides, as before this check existed.
 */
const knownOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export const browserConnectivity: Connectivity = {
  isOnline: () => !knownOffline(),
  whenOnline: () =>
    !knownOffline()
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          window.addEventListener("online", () => resolve(), { once: true });
        }),
};

export const waitFor = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
