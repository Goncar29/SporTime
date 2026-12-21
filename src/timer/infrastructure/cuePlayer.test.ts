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
