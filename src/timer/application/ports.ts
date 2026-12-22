import type { Announcement, Cue } from "../domain/cues";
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
