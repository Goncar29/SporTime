import { storeFailureKind } from "../domain/storeFailure";

/** How to wait before asking the server again; without it, only the next flush asks. */
export interface Retry {
  wait: (ms: number) => Promise<void>;
  connectivity: { isOnline: () => boolean; whenOnline: () => Promise<void> };
}

export const FIRST_RETRY_MS = 1_000;
const LAST_RETRY_MS = 30_000;

/** Anything Firestore says but a lost connection, which asking again would only repeat. */
const isRefusedForGood = (error: unknown) => storeFailureKind(error) !== "offline";

export interface ServerQuestions {
  /**
   * Asks the server about the item, unless a question about it still waits: a save made meanwhile, a
   * guard or a sign-out never waits behind it. `question` also does what the answer says, and
   * rejects when the server cannot be asked now: it is then asked again after a while, unless the
   * server refused it for good, which only `refused` hears.
   */
  ask: (id: string, question: () => Promise<void>, refused: (error: unknown) => void) => void;
  /** Settles once every question now open is answered or failed; null with none. */
  answered: () => Promise<unknown> | null;
}

/**
 * What the server is asked about changes that waited on this device, apart from any queue. After
 * each answer, and each wait to ask again, `flushAgain` runs; it never rejects.
 */
export function createServerQuestions(
  retry: Retry | undefined,
  flushAgain: () => Promise<void>,
): ServerQuestions {
  /** The questions the server has not answered; they never reject. */
  const questions = new Map<string, Promise<void>>();
  let retryIn = FIRST_RETRY_MS;
  let willRetry = false;
  const askAgainLater = async () => {
    if (!retry || willRetry) return;
    willRetry = true;
    if (retry.connectivity.isOnline()) {
      await retry.wait(retryIn);
      retryIn = Math.min(retryIn * 2, LAST_RETRY_MS);
    }
    // Also when it went offline during the wait.
    if (!retry.connectivity.isOnline()) {
      await retry.connectivity.whenOnline();
      retryIn = FIRST_RETRY_MS;
    }
    willRetry = false;
    await flushAgain();
  };
  return {
    ask(id, question, refused) {
      if (questions.has(id)) return;
      const asked = question()
        .then(
          () => {
            retryIn = FIRST_RETRY_MS;
            return true;
          },
          (error: unknown) => {
            // Once for each time the server is out of reach, not for each try.
            if (retryIn === FIRST_RETRY_MS) {
              console.error("A pending write could not be stored", error);
            }
            if (!isRefusedForGood(error)) return false;
            refused(error);
            return true;
          },
        )
        .then((answered) => {
          questions.delete(id);
          // Not awaited: whoever waits for the question flushes too.
          void (answered ? flushAgain() : askAgainLater());
        });
      questions.set(id, asked);
    },
    answered: () => (questions.size === 0 ? null : Promise.all(questions.values())),
  };
}
