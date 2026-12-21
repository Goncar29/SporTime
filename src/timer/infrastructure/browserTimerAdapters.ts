import type { Cue } from "../domain/cues";
import type { Clock, CuePlayer, ScreenAwake, VoicePlayer } from "../application/ports";

/** Date.now keeps advancing while a device sleeps, unlike some monotonic clocks. */
export const systemClock: Clock = { now: () => Date.now() };

interface Tone {
  frequency: number;
  delay: number;
  duration: number;
}

// Music fills the low and middle range; tones between 1 and 2.7 kHz, where hearing is
// most sensitive, stay audible over it. Rest stays the lowest so it never sounds like work.
const TONES: Record<Cue, readonly Tone[]> = {
  tick: [{ frequency: 1760, delay: 0, duration: 0.15 }],
  work: [
    { frequency: 1976, delay: 0, duration: 0.15 },
    { frequency: 2637, delay: 0.17, duration: 0.35 },
  ],
  rest: [{ frequency: 1319, delay: 0, duration: 0.5 }],
  finish: [
    { frequency: 1568, delay: 0, duration: 0.18 },
    { frequency: 1976, delay: 0.2, duration: 0.18 },
    { frequency: 2637, delay: 0.4, duration: 0.6 },
  ],
  // Short and above every other tone, so it reads as "listen", not as a phase change.
  attention: [{ frequency: 2349, delay: 0, duration: 0.1 }],
};

/** Peak level of one tone; the compressor keeps overlapping tones from clipping. */
const TONE_PEAK = 0.8;

/** `attention` has none: vibrate(0) would cancel a vibration still running. */
const VIBRATION: Record<Cue, number | number[] | null> = {
  tick: 40,
  work: [120, 60, 120],
  rest: 250,
  finish: [200, 80, 200, 80, 400],
  attention: null,
};

const vibrateFor = (cue: Cue) => {
  const pattern = VIBRATION[cue];
  if (pattern !== null) navigator.vibrate?.(pattern);
};

export function createWebAudioCuePlayer(): CuePlayer {
  let context: AudioContext | null = null;
  let output: AudioNode | null = null;
  /** The volume from the latest unlock, from 0 to 1. */
  let level = 1;

  /**
   * iOS gives Web Audio the "ambient" session by default, which the silent switch mutes, and
   * "playback" would pause the user's music. "transient" is meant for short alerts played
   * over other audio. Browsers without the Audio Session API keep their own behaviour.
   */
  const useTransientAudioSession = () => {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (!session) return;
    try {
      session.type = "transient";
    } catch {
      // A browser that refuses the type still plays tones with its default session.
    }
  };

  /** One limiter in front of the speakers, shared by every tone. */
  const createOutput = (audio: AudioContext): AudioNode => {
    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;
    limiter.connect(audio.destination);
    return limiter;
  };

  const playTone = (audio: AudioContext, into: AudioNode, { frequency, delay, duration }: Tone) => {
    const startAt = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(TONE_PEAK * level, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
    oscillator.connect(gain).connect(into);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration);
  };

  return {
    unlock(volume) {
      level = volume;
      useTransientAudioSession();
      context ??= new AudioContext();
      output ??= createOutput(context);
      void context.resume();
    },
    play(cue) {
      vibrateFor(cue);
      if (!context || !output || level <= 0) return;
      // Mobile browsers suspend audio after interruptions such as a phone call.
      if (context.state !== "running") void context.resume();
      for (const tone of TONES[cue]) playTone(context, output, tone);
    },
    vibrate(cue) {
      vibrateFor(cue);
    },
  };
}

/** Replacing a phrase reports these, so they say nothing about the voice itself. */
const HARMLESS_SPEECH_ERRORS = new Set(["canceled", "interrupted"]);

export function createSystemVoice(): VoicePlayer {
  const synthesis = (globalThis.speechSynthesis as SpeechSynthesis | undefined) ?? null;
  let failed = false;
  /** The volume from the latest unlock, from 0 to 1. */
  let level = 1;
  // Some browsers only start loading their voices when first asked.
  synthesis?.getVoices();

  const voiceFor = (language: string) =>
    synthesis?.getVoices().find(({ lang }) => lang.toLowerCase().startsWith(language));

  return {
    unlock(volume) {
      level = volume;
      synthesis?.speak(new SpeechSynthesisUtterance(""));
    },
    canSpeak(language) {
      return !failed && voiceFor(language) !== undefined;
    },
    say(text, language) {
      if (!synthesis) return;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language;
      utterance.volume = level;
      utterance.voice = voiceFor(language) ?? null;
      utterance.onerror = ({ error }) => {
        if (!HARMLESS_SPEECH_ERRORS.has(error)) failed = true;
      };
      // A late phrase is worse than none: only the newest one is worth hearing.
      synthesis.cancel();
      synthesis.speak(utterance);
    },
  };
}

export function createWakeLockScreenAwake(): ScreenAwake {
  let wanted = false;
  let sentinel: WakeLockSentinel | null = null;

  const request = async () => {
    if (!("wakeLock" in navigator) || sentinel) return;
    try {
      const acquired = await navigator.wakeLock.request("screen");
      // Overlapping requests (a quick pause and resume) each get a lock: keep only one.
      if (wanted && !sentinel) sentinel = acquired;
      else await acquired.release();
    } catch {
      // Denied or unsupported: the timer still works, the screen may just dim.
    }
  };

  // Browsers drop the lock when the page is hidden, so take it again on return.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wanted) {
      sentinel = null;
      void request();
    }
  });

  return {
    acquire() {
      wanted = true;
      void request();
    },
    release() {
      wanted = false;
      void sentinel?.release();
      sentinel = null;
    },
  };
}
