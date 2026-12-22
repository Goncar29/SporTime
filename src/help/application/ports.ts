import type { HelpState } from "../domain/helpState";

/** Where this device keeps what help it has shown (feature-help D6). */
export interface HelpStore {
  /** The value as stored, or null when there is none or it cannot be read. */
  get(): string | null;
  /** Keeps the value; throws when it cannot be kept, as when storage is blocked or full. */
  set(state: HelpState): void;
}
