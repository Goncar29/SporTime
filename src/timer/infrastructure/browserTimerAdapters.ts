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
  // No tone: only its near-silent clip plays (see renderCueWav), so iOS and the fallback play nothing.
  hold: [],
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
  hold: null,
};

const vibrateFor = (cue: Cue) => {
  const pattern = VIBRATION[cue];
  if (pattern !== null) navigator.vibrate?.(pattern);
};

const CLIP_SAMPLE_RATE = 22050;
/**
 * Android takes a moment to lower other apps' music and raises it again as soon as the clip
 * ends, so a bare tone ends before the music is down. Silence before the tone lets the music
 * drop first; silence after it keeps the music down long enough to notice. The whole clip stays
 * under Chrome's 5 s limit, past which it would pause the music instead. `attention` has no lead:
 * it must be heard before the voice, which starts right away; its tail still holds the duck.
 */
const CLIP_LEAD: Record<Cue, number> = {
  tick: 0.2,
  work: 0.2,
  rest: 0.2,
  finish: 0.2,
  attention: 0,
  hold: 0,
};
const CLIP_TAIL = 1;

/**
 * The hold clip lasts about as long as a spoken number. Its noise floor, around -60 dBFS, is far
 * below anything heard over music, yet not digital silence, which Chrome may not count as playing.
 */
const HOLD_SECONDS = 1.2;
const HOLD_NOISE_PEAK = 0.001;

/** Fills `samples` with low noise from a fixed seed, so every hold clip is the same. */
function fillNoiseFloor(samples: Float32Array) {
  let seed = 0x2545f491;
  for (let i = 0; i < samples.length; i++) {
    // xorshift32
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    samples[i] = ((seed >>> 0) / 0xffffffff) * 2 * HOLD_NOISE_PEAK - HOLD_NOISE_PEAK;
  }
}

/** A cue's tones as a 16-bit mono WAV: the same square tones and decay as the Web Audio path. */
function renderCueWav(cue: Cue): Blob {
  const tones = TONES[cue];
  const lead = CLIP_LEAD[cue];
  const seconds =
    cue === "hold"
      ? HOLD_SECONDS
      : lead + Math.max(...tones.map(({ delay, duration }) => delay + duration)) + CLIP_TAIL;
  const count = Math.ceil(seconds * CLIP_SAMPLE_RATE);
  const samples = new Float32Array(count);
  if (cue === "hold") fillNoiseFloor(samples);
  for (const { frequency, delay, duration } of tones) {
    const first = Math.floor((lead + delay) * CLIP_SAMPLE_RATE);
    const length = Math.floor(duration * CLIP_SAMPLE_RATE);
    for (let i = 0; i < length && first + i < count; i++) {
      const t = i / CLIP_SAMPLE_RATE;
      const square = Math.sin(2 * Math.PI * frequency * t) >= 0 ? 1 : -1;
      samples[first + i]! += square * TONE_PEAK * 0.001 ** (t / duration);
    }
  }
  const buffer = new ArrayBuffer(44 + count * 2);
  const view = new DataView(buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + count * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, CLIP_SAMPLE_RATE, true);
  view.setUint32(28, CLIP_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, count * 2, true);
  samples.forEach((sample, i) => {
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 0x7fff, true);
  });
  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Short clips duck the music on Android, but WebKit gives <audio> a read-only volume and, without
 * the Audio Session API (iOS < 17), its own session rules, so every Apple WebKit browser keeps
 * Web Audio, as do browsers with an audio session (D4).
 */
const canUseClips = () =>
  !("audioSession" in navigator) &&
  typeof Audio !== "undefined" &&
  !(navigator.vendor ?? "").startsWith("Apple");

export function createWebAudioCuePlayer(): CuePlayer {
  let context: AudioContext | null = null;
  let output: AudioNode | null = null;
  /**
   * Android only lowers other apps' music for a short media clip, never for Web Audio, so
   * where clips can be used (see canUseClips) each cue plays as its own short <audio> clip.
   */
  let clips: Record<Cue, HTMLAudioElement> | null = null;
  /** The volume from the latest unlock, from 0 to 1. */
  let level = 1;

  const prepareClips = () => {
    if (clips || !canUseClips()) return;
    const prepared = {} as Record<Cue, HTMLAudioElement>;
    for (const cue of Object.keys(TONES) as Cue[]) {
      const clip = new Audio(URL.createObjectURL(renderCueWav(cue)));
      // Chrome only ducks for a clip whose (short) duration it already knows.
      clip.preload = "auto";
      prepared[cue] = clip;
    }
    clips = prepared;
  };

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
      prepareClips();
    },
    play(cue) {
      vibrateFor(cue);
      if (!context || !output || level <= 0) return;
      const audio = context;
      const into = output;
      const playTones = () => {
        // Mobile browsers suspend audio after interruptions such as a phone call.
        if (audio.state !== "running") void audio.resume();
        for (const tone of TONES[cue]) playTone(audio, into, tone);
      };
      const clip = clips?.[cue];
      if (!clip) return playTones();
      clip.volume = level;
      clip.currentTime = 0;
      // Any refused clip (no user gesture yet, decoding failed, or aborted, even by the browser)
      // still gets its tone: a doubled beep is better than a missed cue.
      clip.play().catch(playTones);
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
  /** How many want it now: a training and its rest each do (gym-mode S9). */
  let wanted = 0;
  let sentinel: WakeLockSentinel | null = null;
  /** The device may take the lock back by itself, as when its battery is low. */
  const isHeld = () => sentinel !== null && !sentinel.released;

  const request = async () => {
    if (!("wakeLock" in navigator) || isHeld()) return;
    try {
      const acquired = await navigator.wakeLock.request("screen");
      // Overlapping requests (a quick pause and resume) each get a lock: keep only one.
      if (wanted > 0 && !isHeld()) sentinel = acquired;
      else await acquired.release();
    } catch {
      // Denied or unsupported: the timer still works, the screen may just dim.
    }
  };

  // Browsers drop the lock when the page is hidden, so take it again on return.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wanted > 0) {
      sentinel = null;
      void request();
    }
  });

  return {
    acquire() {
      wanted += 1;
      void request();
    },
    release() {
      wanted = Math.max(0, wanted - 1);
      if (wanted > 0) return;
      void sentinel?.release();
      sentinel = null;
    },
  };
}
