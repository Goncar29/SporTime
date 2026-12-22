export interface SoundSettings {
  /** Master switch for everything spoken. */
  voice: boolean;
  /** A short beep before an announcement that no tone already marks, so it is heard over music. */
  beforeVoice: boolean;
  /** Said by the voice when it is on, and a tone otherwise. */
  countdown: boolean;
  tenSecondsLeft: boolean;
  halfway: boolean;
  intervalName: boolean;
  /** The tones played when a phase changes and at the finish. */
  intervalSound: boolean;
  /** From 0 to 100 in steps of 10, for both the tones and the voice. */
  volume: number;
}

/** The settings that are switched on or off, as opposed to the volume. */
export type SoundSwitch = {
  [K in keyof SoundSettings]: SoundSettings[K] extends boolean ? K : never;
}[keyof SoundSettings];

export const SOUND_SETTINGS_KEYS = [
  "voice",
  "beforeVoice",
  "countdown",
  "tenSecondsLeft",
  "halfway",
  "intervalName",
  "intervalSound",
] as const satisfies readonly SoundSwitch[];

/** With the voice off, these are exactly the sounds the app always made. */
export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  voice: false,
  beforeVoice: true,
  countdown: true,
  tenSecondsLeft: true,
  halfway: true,
  intervalName: true,
  intervalSound: true,
  volume: 100,
};

const VOLUME_STEP = 10;

/** Anything but a number means full volume; a number is kept within 0-100, in steps of 10. */
function parseVolume(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) return DEFAULT_SOUND_SETTINGS.volume;
  const clamped = Math.min(100, Math.max(0, value));
  return Math.round(clamped / VOLUME_STEP) * VOLUME_STEP;
}

/** Anything unreadable falls back to its default, because a setting must never break the timer. */
export function parseSoundSettings(stored: string | null): SoundSettings {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(stored ?? "null");
  } catch {
    return DEFAULT_SOUND_SETTINGS;
  }
  if (typeof parsed !== "object" || parsed === null) return DEFAULT_SOUND_SETTINGS;
  const values = parsed as Record<string, unknown>;
  const settings = { ...DEFAULT_SOUND_SETTINGS };
  for (const key of SOUND_SETTINGS_KEYS) {
    const value = values[key];
    if (typeof value === "boolean") settings[key] = value;
  }
  settings.volume = parseVolume(values.volume);
  return settings;
}

/** A voice that cannot speak gives way to tones, so a phase change is never silent by accident. */
export function effectiveSound(sound: SoundSettings, canSpeak: () => boolean): SoundSettings {
  if (!sound.voice || canSpeak()) return sound;
  return { ...sound, voice: false, intervalSound: sound.intervalSound || sound.intervalName };
}
