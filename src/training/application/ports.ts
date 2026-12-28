import type { KeptRest, Training } from "../domain/training";

/**
 * The training in progress, kept on this device while it goes on (T11, S13), so a page closed or
 * reloaded can offer to resume it. Erased with the rest of the account's data on this device when
 * signing out or deleting the account.
 */
export interface TrainingInProgressStore {
  /** The training kept, or null when there is none or it cannot be read back whole. */
  load(): Training | null;
  /** Replaces the training kept. Never throws: a training not kept is only not offered again. */
  save(training: Training): void;
  /** Forgets the training and its rest. */
  erase(): void;
  /** The rest kept with that training, or null; one that is not its own is dropped (gym-mode D5). */
  loadRest(training: Training): KeptRest | null;
  /** Replaces the rest kept, apart from the training. Never throws, like `save`. */
  saveRest(rest: KeptRest): void;
  eraseRest(): void;
}
