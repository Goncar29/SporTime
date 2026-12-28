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

export interface ScreenAwake {
  acquire(): void;
  release(): void;
}

/**
 * The timer in progress, kept on this device while it goes on (gym-mode D1), so a page closed or
 * reloaded can offer to resume it. One per account: a new timer replaces it. Erased with the rest
 * of the account's data on this device when signing out or deleting the account. Never throws: a
 * timer not kept is only not offered again.
 */
export interface TimerInProgressStore {
  /** The timer kept, or null when there is none or it cannot be read back whole. */
  load(): KeptTimer | null;
  /** Replaces the timer kept. */
  save(kept: KeptTimer): void;
  /** Forgets the timer kept; given an id, only when it is that one. */
  erase(id?: string): void;
  /** Says that this page runs that timer, until the returned function is called or it closes. */
  hold(id: string): () => void;
  /**
   * Calls `onFree` once no page runs that timer: at once when it cannot be known. Returns the
   * function that stops waiting.
   */
  whenFree(id: string, onFree: () => void): () => void;
  /** Calls `listener` when another tab changes the timer kept. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}
