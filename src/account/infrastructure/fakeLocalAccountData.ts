import { createLocalStorageSeenRoutines } from "../../routines/infrastructure/localStorageSeenRoutines";
import { createLocalStorageBlockedOutbox } from "../../sharing/infrastructure/blockedOutboxStores";
import { createLocalStorageTimerInProgress } from "../../timer/infrastructure/localStorageTimerInProgress";
import { createLocalStorageTrainingInProgress } from "../../training/infrastructure/localStorageTrainingInProgress";
import type { LocalAccountData } from "../application/ports";

/**
 * Tests only: this device's account data in the end-to-end build, which has no Firestore, so
 * nothing waits to be sent and nothing is cached. Erasing still removes what the production
 * sign-out removes from this device besides Firestore: which received routines were seen, any
 * held blocks or unblocks, and the training, its rest and the timers in progress. Never part of a production build.
 */
export function createFakeLocalAccountData(userId: string): LocalAccountData {
  return {
    sendPending: () => Promise.resolve("sent"),
    discardPending: () => undefined,
    eraseOnNextStart: () => undefined,
    keepOnNextStart: () => undefined,
    erase() {
      createLocalStorageBlockedOutbox(userId).discard();
      createLocalStorageSeenRoutines(userId).erase();
      createLocalStorageTrainingInProgress(userId).erase();
      createLocalStorageTimerInProgress(userId).eraseAll();
      return Promise.resolve();
    },
  };
}
