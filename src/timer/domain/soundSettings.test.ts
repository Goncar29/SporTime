// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_SOUND_SETTINGS,
  SOUND_SETTINGS_KEYS,
  effectiveSound,
  parseSoundSettings,
} from "./soundSettings";

describe("parseSoundSettings", () => {
  it("starts with the voice off and every sound the app always had", () => {
    expect(parseSoundSettings(null)).toEqual(DEFAULT_SOUND_SETTINGS);
    expect(DEFAULT_SOUND_SETTINGS.voice).toBe(false);
    expect(DEFAULT_SOUND_SETTINGS.countdown).toBe(true);
    expect(DEFAULT_SOUND_SETTINGS.intervalSound).toBe(true);
  });

  it("starts with the beep before the voice on and the volume at full", () => {
    expect(DEFAULT_SOUND_SETTINGS.beforeVoice).toBe(true);
    expect(DEFAULT_SOUND_SETTINGS.volume).toBe(100);
  });

  it("reads settings stored before the beep and the volume existed", () => {
    const old = JSON.stringify({
      voice: true,
      countdown: false,
      tenSecondsLeft: true,
      halfway: true,
      intervalName: true,
      intervalSound: false,
    });
    expect(parseSoundSettings(old)).toEqual({
      ...DEFAULT_SOUND_SETTINGS,
      voice: true,
      countdown: false,
      intervalSound: false,
      beforeVoice: true,
      volume: 100,
    });
  });

  it("keeps a stored beep choice and volume", () => {
    expect(parseSoundSettings('{"beforeVoice":false,"volume":60}')).toEqual({
      ...DEFAULT_SOUND_SETTINGS,
      beforeVoice: false,
      volume: 60,
    });
  });

  it.each([
    ["-5", 0],
    ["150", 100],
    ["33", 30],
    ["35", 40],
    ['"50"', 100],
    ["null", 100],
    ["true", 100],
  ])("reads a stored volume of %s as %d", (stored, volume) => {
    expect(parseSoundSettings(`{"volume":${stored}}`).volume).toBe(volume);
  });

  it("reads a missing volume as full", () => {
    expect(parseSoundSettings('{"voice":true}').volume).toBe(100);
  });

  it("keeps stored choices and fills in anything missing", () => {
    expect(parseSoundSettings('{"voice":true,"halfway":false}')).toEqual({
      ...DEFAULT_SOUND_SETTINGS,
      voice: true,
      halfway: false,
    });
  });

  it("ignores unreadable or wrongly typed values", () => {
    expect(parseSoundSettings("not json")).toEqual(DEFAULT_SOUND_SETTINGS);
    expect(parseSoundSettings("[1]")).toEqual(DEFAULT_SOUND_SETTINGS);
    expect(parseSoundSettings('{"voice":"yes","other":true}')).toEqual(DEFAULT_SOUND_SETTINGS);
  });
});

describe("SOUND_SETTINGS_KEYS", () => {
  it("lists the switches, with the beep right after the voice and no volume", () => {
    expect(SOUND_SETTINGS_KEYS).toEqual([
      "voice",
      "beforeVoice",
      "countdown",
      "tenSecondsLeft",
      "halfway",
      "intervalName",
      "intervalSound",
    ]);
  });
});

describe("effectiveSound", () => {
  const voiceOnly = { ...DEFAULT_SOUND_SETTINGS, voice: true, intervalSound: false };

  it("changes nothing while the voice works", () => {
    expect(effectiveSound(voiceOnly, () => true)).toEqual(voiceOnly);
  });

  it("falls back to tones when the voice cannot speak, so changes are never silent", () => {
    expect(effectiveSound(voiceOnly, () => false)).toEqual({
      ...voiceOnly,
      voice: false,
      intervalSound: true,
    });
  });

  it("respects interval names being off when falling back", () => {
    const quiet = { ...voiceOnly, intervalName: false };
    expect(effectiveSound(quiet, () => false).intervalSound).toBe(false);
  });

  it("does not ask the voice when it is off", () => {
    const off = { ...DEFAULT_SOUND_SETTINGS, voice: false };
    expect(
      effectiveSound(off, () => {
        throw new Error("asked");
      }),
    ).toEqual(off);
  });
});
