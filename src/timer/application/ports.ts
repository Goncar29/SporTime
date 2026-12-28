import type { Announcement, Cue } from "../domain/cues";
import type { KeptTimer } from "../domain/keptTimer";
import type { SoundSettings } from "../domain/soundSettings";

export interface Clock {
  now(): number;
}

export interface CuePlayer {
  /**
   * Must be called from a user gesture: browsers block audio otherwise.
   * `volume` (0 to 1) scales every tone until the next unlock; at 0 cues only vibrate.
   */
  unlock(volume: number): void;
  play(cue: Cue): void;
  /** For a cue whose tone is switched off or replaced by the voice. */
  vibrate(cue: Cue): void;
}

/** What the timer needs from a voice, in the terms of a workout. */
export interface Announcer {
  /**
   * Must be called from a user gesture: browsers block speech otherwise.
   * `volume` (0 to 1) is the level of the voice until the next unlock.
   */
  unlock(volume: number): void;
  /** May turn false during a workout, when the device's voice fails. */
  canSpeak(): boolean;
  say(announcement: Announcement): void;
}

export interface VoicePlayer {
  /** Must be called from a user gesture; `volume` (0 to 1) is kept for what is said next. */
  unlock(volume: number): void;
  canSpeak(language: string): boolean;
  say(text: string, language: string): void;
}

export interface SoundSettingsStore {
  get(): string | null;
  set(settings: SoundSettings): void;
}

/** Whether timers and rests open in gym mode, on this device (gym-mode S7). Never throws. */
export interface GymModeStore {
  get(): string | null;
  set(on: boolean): void;
}

/**
 * Keeps the screen on while anyone wants it: each one that acquires it releases it once, and it goes
 * off with the last. A training holds it to its end, whatever its rests do (gym-mode S9). Never
 * throws: where it is refused or not supported, the screen may just dim.
 */
export interface ScreenAwake {
  acquire(): void;
  release(): void;
}

/**
 * The timers in progress, kept on this device while they go on (gym-mode D1), so a page closed or
 * reloaded can offer to resume them. Each run is kept apart: a new one, here or in another tab,
 * never replaces one still to be answered (D11). Erased with the rest of the account's data on this
 * device when signing out or deleting the account. Never throws: a timer not kept is only not
 * offered again.
 */
export interface TimerInProgressStore {
  /** The timers kept, the oldest first; one that cannot be read back whole is dropped. */
  loadAll(): KeptTimer[];
  /** Keeps a timer, replacing only what was kept of the same one. */
  save(kept: KeptTimer): void;
  erase(id: string): void;
  /** Forgets every timer of the account. */
  eraseAll(): void;
  /** Says that this page runs that timer, until the returned function is called or it closes. */
  hold(id: string): () => void;
  /**
   * Calls `onFree` once no page runs that timer: at once when it cannot be known. Returns the
   * function that stops waiting.
   */
  whenFree(id: string, onFree: () => void): () => void;
  /** Calls `listener` when another tab changes a timer kept. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}
