// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createWebAudioCuePlayer } from "./browserTimerAdapters";

interface FakeNode {
  kind: string;
  targets: FakeNode[];
  connect(target: FakeNode): FakeNode;
}

function node(kind: string, extra: object = {}): FakeNode {
  const created: FakeNode = {
    kind,
    targets: [],
    connect(target) {
      created.targets.push(target);
      return target;
    },
    ...extra,
  };
  return created;
}

const param = () => ({
  value: 0,
  setValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
});

/** A fake AudioContext that records every node, so a test can follow a tone to the speakers. */
class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  state = "running";
  currentTime = 10;
  destination = node("destination");
  oscillators: (FakeNode & { frequency: { value: number } })[] = [];
  gains: (FakeNode & { gain: ReturnType<typeof param> })[] = [];
  compressors: FakeNode[] = [];
  constructor() {
    FakeAudioContext.last = this;
  }
  resume = vi.fn(async () => {});
  createOscillator() {
    const oscillator = node("oscillator", {
      type: "sine",
      frequency: { value: 0 },
      start: vi.fn(),
      stop: vi.fn(),
    }) as FakeAudioContext["oscillators"][number];
    this.oscillators.push(oscillator);
    return oscillator;
  }
  createGain() {
    const gain = node("gain", { gain: param() }) as FakeAudioContext["gains"][number];
    this.gains.push(gain);
    return gain;
  }
  createDynamicsCompressor() {
    const compressor = node("compressor", {
      threshold: param(),
      knee: param(),
      ratio: param(),
      attack: param(),
      release: param(),
    });
    this.compressors.push(compressor);
    return compressor;
  }
}

/** Every node a tone passes through on its way to the output, in order. */
function pathFrom(start: FakeNode): string[] {
  const path: string[] = [];
  let current: FakeNode | undefined = start;
  while (current) {
    path.push(current.kind);
    current = current.targets[0];
  }
  return path;
}

describe("createWebAudioCuePlayer", () => {
  const vibrate = vi.fn();
  beforeEach(() => {
    FakeAudioContext.last = null;
    vibrate.mockClear();
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("navigator", { vibrate });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("plays nothing before the first unlock, but still vibrates", () => {
    const cues = createWebAudioCuePlayer();
    cues.play("tick");
    expect(FakeAudioContext.last).toBeNull();
    expect(vibrate).toHaveBeenCalledWith(40);
  });

  it("sends every tone through a compressor before the speakers", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock(1);
    cues.play("finish");
    const audio = FakeAudioContext.last!;
    expect(audio.oscillators).toHaveLength(3);
    for (const oscillator of audio.oscillators) {
      expect(pathFrom(oscillator).slice(-2)).toEqual(["compressor", "destination"]);
    }
    expect(audio.compressors).toHaveLength(1);
  });

  it("builds the output chain once, however many tones play", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock(1);
    cues.unlock(1);
    cues.play("tick");
    cues.play("work");
    expect(FakeAudioContext.last!.compressors).toHaveLength(1);
  });

  it("plays tones loud and high enough to cut through music", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock(1);
    for (const cue of ["tick", "work", "rest", "finish"] as const) cues.play(cue);
    const audio = FakeAudioContext.last!;
    for (const oscillator of audio.oscillators) {
      expect(oscillator.frequency.value).toBeGreaterThanOrEqual(1000);
    }
    const peaks = audio.gains
      .flatMap(({ gain }) => gain.setValueAtTime.mock.calls.map(([value]) => value as number))
      .filter((value) => value > 0.01);
    expect(Math.max(...peaks)).toBeGreaterThanOrEqual(0.8);
  });

  /** The peak level each tone was started at. */
  const peaks = (audio: FakeAudioContext) =>
    audio.gains.map(({ gain }) => gain.setValueAtTime.mock.calls[0]?.[0] as number);

  it("scales every tone by the volume given on unlock (T2, D2)", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock(0.5);
    cues.play("work");
    expect(peaks(FakeAudioContext.last!)).toEqual([0.4, 0.4]);
    cues.unlock(1);
    cues.play("tick");
    expect(peaks(FakeAudioContext.last!).at(-1)).toBe(0.8);
  });

  it("plays no tone at volume 0, but still vibrates", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock(0);
    cues.play("work");
    cues.play("attention");
    expect(FakeAudioContext.last!.oscillators).toHaveLength(0);
    expect(vibrate).toHaveBeenCalledOnce();
    expect(vibrate).toHaveBeenCalledWith([120, 60, 120]);
  });

  it("plays the beep before the voice short and high, without vibrating (T2, D3)", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock(1);
    cues.play("attention");
    const audio = FakeAudioContext.last!;
    expect(audio.oscillators).toHaveLength(1);
    const beep = audio.oscillators[0]!;
    const { start, stop } = beep as unknown as Record<"start" | "stop", ReturnType<typeof vi.fn>>;
    expect(beep.frequency.value).toBeGreaterThanOrEqual(2000);
    const length = (stop.mock.calls[0]![0] as number) - (start.mock.calls[0]![0] as number);
    expect(length).toBeLessThanOrEqual(0.15);
    expect(pathFrom(beep).slice(-2)).toEqual(["compressor", "destination"]);
    expect(vibrate).not.toHaveBeenCalled();
    cues.vibrate("attention");
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("plays no Web Audio tone and no vibration for the hold before 3-2-1 (T8, D9)", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock(1);
    cues.play("hold");
    cues.vibrate("hold");
    expect(FakeAudioContext.last!.oscillators).toHaveLength(0);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("keeps rest the lowest tone, so it still sounds different from work", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock(1);
    cues.play("rest");
    cues.play("work");
    const [rest, ...work] = FakeAudioContext.last!.oscillators.map(
      ({ frequency }) => frequency.value,
    );
    expect(rest).toBeLessThan(Math.min(...work));
  });

  describe("as short audio clips, so Android lowers the music under them (audio-over-music T5, D5)", () => {
    /** A fake <audio> element that records how the player uses it. */
    class FakeClip {
      static all: FakeClip[] = [];
      static refuse = false;
      preload = "";
      volume = 1;
      currentTime = 0;
      plays: { volume: number; from: number }[] = [];
      constructor(readonly src: string) {
        FakeClip.all.push(this);
      }
      play = vi.fn(() => {
        this.plays.push({ volume: this.volume, from: this.currentTime });
        this.currentTime = 0.05;
        return FakeClip.refuse ? Promise.reject(new Error("NotAllowedError")) : Promise.resolve();
      });
    }
    const blobs = new Map<string, Blob>();

    beforeEach(() => {
      FakeClip.all = [];
      FakeClip.refuse = false;
      blobs.clear();
      vi.stubGlobal("Audio", FakeClip);
      vi.stubGlobal("URL", {
        createObjectURL: (blob: Blob) => {
          const url = `blob:clip-${blobs.size}`;
          blobs.set(url, blob);
          return url;
        },
      });
    });

    const clipPlayed = () => FakeClip.all.filter(({ plays }) => plays.length > 0);

    /** Seconds of sound in a 16-bit mono WAV, read from its header. */
    async function wavSeconds(blob: Blob): Promise<number> {
      const view = new DataView(await blob.arrayBuffer());
      const text = (at: number) => String.fromCharCode(...new Uint8Array(view.buffer, at, 4));
      expect(text(0)).toBe("RIFF");
      expect(text(8)).toBe("WAVE");
      const sampleRate = view.getUint32(24, true);
      const bytes = view.getUint32(40, true);
      return bytes / 2 / sampleRate;
    }

    it("prepares one clip per cue on unlock, each shorter than Chrome's 5 s limit for ducking", async () => {
      createWebAudioCuePlayer().unlock(1);
      expect(FakeClip.all).toHaveLength(6);
      for (const clip of FakeClip.all) {
        expect(clip.preload).toBe("auto");
        const blob = blobs.get(clip.src)!;
        expect(blob.type).toBe("audio/wav");
        const seconds = await wavSeconds(blob);
        expect(seconds).toBeGreaterThan(0.05);
        expect(seconds).toBeLessThan(5);
      }
    });

    /** The first sample of a 16-bit mono WAV that is not silence, in seconds. */
    async function firstSoundAt(blob: Blob): Promise<number> {
      const view = new DataView(await blob.arrayBuffer());
      const sampleRate = view.getUint32(24, true);
      for (let at = 44; at < view.byteLength; at += 2) {
        if (view.getInt16(at, true) !== 0) return (at - 44) / 2 / sampleRate;
      }
      return Infinity;
    }

    /** The clip the player uses for a cue, found by playing it. */
    function clipFor(cues: ReturnType<typeof createWebAudioCuePlayer>, cue: "attention" | "hold") {
      cues.play(cue);
      const [clip] = clipPlayed();
      clip!.plays = [];
      return clip!;
    }

    it("keeps each clip long enough for Android to lower the music under the tone (S7, D7)", async () => {
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      const attention = clipFor(cues, "attention");
      const hold = clipFor(cues, "hold");
      const phases = FakeClip.all.filter((clip) => clip !== attention && clip !== hold);
      expect(phases).toHaveLength(4);
      for (const clip of phases) {
        const blob = blobs.get(clip.src)!;
        // A short silence first, so the music is already lower when the tone starts.
        const lead = await firstSoundAt(blob);
        expect(lead).toBeGreaterThanOrEqual(0.15);
        expect(lead).toBeLessThanOrEqual(0.25);
        // Then silence after it, so the music stays down instead of bouncing back at once.
        expect(await wavSeconds(blob)).toBeGreaterThanOrEqual(1.2);
      }
    });

    it("starts the beep before the voice at once, so it is heard before speech (S8, D8)", async () => {
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      const blob = blobs.get(clipFor(cues, "attention").src)!;
      expect(await firstSoundAt(blob)).toBe(0);
      // The tail still holds the music down while the voice starts.
      expect(await wavSeconds(blob)).toBeGreaterThanOrEqual(1);
    });

    /** Every 16-bit sample of a mono WAV, as a fraction of full scale. */
    async function wavSamples(blob: Blob): Promise<number[]> {
      const view = new DataView(await blob.arrayBuffer());
      const samples: number[] = [];
      for (let at = 44; at < view.byteLength; at += 2)
        samples.push(view.getInt16(at, true) / 0x7fff);
      return samples;
    }

    it("holds the music down before a spoken 3-2-1 with a near-silent clip (T8, S9, D9)", async () => {
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      const hold = clipFor(cues, "hold");
      expect(vibrate).not.toHaveBeenCalled();
      const blob = blobs.get(hold.src)!;
      // About as long as a spoken number, with no lead, so the music is down while it is said.
      const seconds = await wavSeconds(blob);
      expect(seconds).toBeGreaterThanOrEqual(1.1);
      expect(seconds).toBeLessThanOrEqual(1.3);
      expect(await firstSoundAt(blob)).toBe(0);
      // A noise floor around -60 dBFS: not digital silence, but nothing anyone hears over music.
      const samples = await wavSamples(blob);
      const peak = Math.max(...samples.map(Math.abs));
      expect(peak).toBeGreaterThan(0.0005);
      expect(peak).toBeLessThanOrEqual(0.0011);
      expect(samples.filter((sample) => sample !== 0).length).toBeGreaterThan(samples.length / 2);
    });

    it("renders the same hold clip every time", async () => {
      const first = createWebAudioCuePlayer();
      first.unlock(1);
      const a = blobs.get(clipFor(first, "hold").src)!;
      FakeClip.all = [];
      const second = createWebAudioCuePlayer();
      second.unlock(1);
      const b = blobs.get(clipFor(second, "hold").src)!;
      expect(await wavSamples(b)).toEqual(await wavSamples(a));
    });

    it("plays no hold clip at volume 0, and no tone when the hold clip is refused", async () => {
      const cues = createWebAudioCuePlayer();
      cues.unlock(0);
      cues.play("hold");
      expect(clipPlayed()).toHaveLength(0);
      FakeClip.refuse = true;
      cues.unlock(1);
      cues.play("hold");
      await Promise.resolve();
      await Promise.resolve();
      expect(clipPlayed()).toHaveLength(1);
      expect(FakeAudioContext.last!.oscillators).toHaveLength(0);
    });

    it("plays a cue's clip from the start each time, instead of Web Audio tones", () => {
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      cues.unlock(1);
      expect(FakeClip.all).toHaveLength(6);
      cues.play("tick");
      cues.play("tick");
      expect(clipPlayed()).toHaveLength(1);
      expect(clipPlayed()[0]!.plays).toEqual([
        { volume: 1, from: 0 },
        { volume: 1, from: 0 },
      ]);
      expect(FakeAudioContext.last!.oscillators).toHaveLength(0);
      expect(vibrate).toHaveBeenCalledTimes(2);
    });

    it("plays a different clip for each cue", () => {
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      for (const cue of ["tick", "work", "rest", "finish", "attention", "hold"] as const) {
        cues.play(cue);
      }
      expect(clipPlayed()).toHaveLength(6);
    });

    it("plays clips at the volume given on unlock, and none at 0", () => {
      const cues = createWebAudioCuePlayer();
      cues.unlock(0.5);
      cues.play("work");
      expect(clipPlayed()[0]!.plays).toEqual([{ volume: 0.5, from: 0 }]);
      cues.unlock(0);
      cues.play("rest");
      expect(clipPlayed()).toHaveLength(1);
      expect(vibrate).toHaveBeenLastCalledWith(250);
    });

    it("falls back to Web Audio tones when the browser refuses to play the clip", async () => {
      FakeClip.refuse = true;
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      cues.play("work");
      await Promise.resolve();
      await Promise.resolve();
      const oscillators = FakeAudioContext.last!.oscillators;
      expect(oscillators).toHaveLength(2);
      expect(pathFrom(oscillators[0]!).slice(-2)).toEqual(["compressor", "destination"]);
    });

    it("falls back to Web Audio tones when a clip's play is aborted, too (S8, D8)", async () => {
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      const abort = Object.assign(new Error("interrupted"), { name: "AbortError" });
      // Rejected only when played, so clips that never play leave no unhandled rejection.
      FakeClip.all.forEach((clip) => clip.play.mockImplementationOnce(() => Promise.reject(abort)));
      cues.play("tick");
      await Promise.resolve();
      await Promise.resolve();
      expect(FakeAudioContext.last!.oscillators).toHaveLength(1);
    });

    it("keeps Web Audio tones on Apple WebKit without the Audio Session API (iOS < 17, S8, D8)", () => {
      vi.stubGlobal("navigator", { vibrate, vendor: "Apple Computer, Inc." });
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      cues.play("tick");
      expect(FakeClip.all).toHaveLength(0);
      expect(FakeAudioContext.last!.oscillators).toHaveLength(1);
    });

    it("keeps Web Audio tones where the Audio Session API exists (iOS, D4)", () => {
      vi.stubGlobal("navigator", { vibrate, audioSession: { type: "auto" } });
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      cues.play("tick");
      expect(FakeClip.all).toHaveLength(0);
      expect(FakeAudioContext.last!.oscillators).toHaveLength(1);
      // The hold has no tone, so iOS plays nothing for it (D9).
      cues.play("hold");
      expect(FakeAudioContext.last!.oscillators).toHaveLength(1);
    });
  });

  describe("on a browser with an audio session (iOS 17+, audio-over-music T3, D4)", () => {
    it("asks for transient audio on unlock, so tones play over music and not muted by default", () => {
      const audioSession = { type: "auto" };
      vi.stubGlobal("navigator", { vibrate, audioSession });
      createWebAudioCuePlayer().unlock(1);
      expect(audioSession.type).toBe("transient");
    });

    it("still plays tones when the browser refuses the audio session type", () => {
      const audioSession = {
        set type(_value: string) {
          throw new Error("not allowed");
        },
      };
      vi.stubGlobal("navigator", { vibrate, audioSession });
      const cues = createWebAudioCuePlayer();
      cues.unlock(1);
      cues.play("tick");
      expect(FakeAudioContext.last!.oscillators).toHaveLength(1);
    });
  });
});
