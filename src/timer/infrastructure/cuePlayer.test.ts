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
    cues.unlock();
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
    cues.unlock();
    cues.unlock();
    cues.play("tick");
    cues.play("work");
    expect(FakeAudioContext.last!.compressors).toHaveLength(1);
  });

  it("plays tones loud and high enough to cut through music", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock();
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

  it("keeps rest the lowest tone, so it still sounds different from work", () => {
    const cues = createWebAudioCuePlayer();
    cues.unlock();
    cues.play("rest");
    cues.play("work");
    const [rest, ...work] = FakeAudioContext.last!.oscillators.map(
      ({ frequency }) => frequency.value,
    );
    expect(rest).toBeLessThan(Math.min(...work));
  });
});
