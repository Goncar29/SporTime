// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { muscleKey } from "./muscles/normalize";
import {
  DEFAULT_WEIGHT_STEPS,
  INVALID_WEIGHT_STEP,
  ownWeightStep,
  parseStepInput,
  parseStoredWeightStep,
  storableWeightStep,
  weightStepFor,
  type WeightStep,
} from "./weightStep";

const KEY = "press banca";

/** Amounts no step may have (next-weight D4), by what is wrong with them. */
const BAD_AMOUNTS: [string, unknown][] = [
  ["zero", 0],
  ["minus zero", -0],
  ["a negative", -2.5],
  ["just above 100", 100.1],
  ["far above 100", 1_000],
  ["two decimals", 1.25],
  ["two decimals below the smallest", 0.05],
  ["the noise of a sum", 0.1 + 0.2],
  ["NaN", Number.NaN],
  ["infinity", Number.POSITIVE_INFINITY],
  ["text", "2.5"],
  ["null", null],
  ["nothing", undefined],
  ["a list", [2.5]],
];
const BAD_UNITS: [string, unknown][] = [
  ["unknown", "st"],
  ["in capitals", "KG"],
  ["empty", ""],
  ["missing", undefined],
  ["null", null],
  ["a list", ["kg"]],
];

describe("parseStoredWeightStep (next-weight D4, D7)", () => {
  it("reads a stored step under its key, with nothing else the document holds", () => {
    expect(
      parseStoredWeightStep(KEY, { step: 1.5, unit: "lb", updatedAt: {}, key: "x", note: "x" }),
    ).toEqual({ key: KEY, step: 1.5, unit: "lb" });
  });

  it.each(BAD_AMOUNTS)("counts as none when the amount is %s", (_what, step) => {
    expect(parseStoredWeightStep(KEY, { step, unit: "kg" })).toBeUndefined();
  });

  it.each(BAD_UNITS)("counts as none when the unit is %s", (_what, unit) => {
    expect(parseStoredWeightStep(KEY, { step: 2.5, unit })).toBeUndefined();
  });

  it.each([
    ["null", null],
    ["text", "2.5kg"],
    ["a number", 2.5],
    ["undefined", undefined],
    ["an empty document", {}],
  ])("counts as none when the document is %s", (_what, data) => {
    expect(parseStoredWeightStep(KEY, data)).toBeUndefined();
  });
});

describe("storableWeightStep (next-weight D4, D7)", () => {
  it("returns the step's own fields only", () => {
    const given = { key: KEY, step: 2.5, unit: "kg", own: true } as WeightStep;
    expect(storableWeightStep(given)).toEqual({ key: KEY, step: 2.5, unit: "kg" });
  });

  it("accepts every amount from 0.1 to 100 with one decimal, in both units", () => {
    for (let tenths = 1; tenths <= 1_000; tenths += 1) {
      for (const unit of ["kg", "lb"] as const) {
        const step: WeightStep = { key: KEY, step: tenths / 10, unit };
        expect(storableWeightStep(step)).toEqual(step);
        expect(parseStoredWeightStep(KEY, step)).toEqual(step);
      }
    }
  });

  it.each(BAD_AMOUNTS)("refuses an amount that is %s", (_what, step) => {
    expect(() => storableWeightStep({ key: KEY, step, unit: "kg" } as WeightStep)).toThrow(
      INVALID_WEIGHT_STEP,
    );
  });

  it.each(BAD_UNITS)("refuses a unit that is %s", (_what, unit) => {
    expect(() => storableWeightStep({ key: KEY, step: 2.5, unit } as WeightStep)).toThrow(
      INVALID_WEIGHT_STEP,
    );
  });

  it.each([
    ["empty, as the one of a name with only symbols", muscleKey("!!!")],
    ["a name instead of its key", "Press Banca"],
    ["with an accent", "jalón"],
    ["with a slash", "press/banca"],
    ["not text", 7],
    ["missing", undefined],
  ])("refuses a key that is %s", (_what, key) => {
    expect(() => storableWeightStep({ key, step: 2.5, unit: "kg" } as WeightStep)).toThrow(
      INVALID_WEIGHT_STEP,
    );
  });
});

describe("weightStepFor (next-weight D4)", () => {
  const steps: WeightStep[] = [
    { key: "elevaciones laterales", step: 1, unit: "kg" },
    { key: KEY, step: 10, unit: "lb" },
  ];

  it("is 2.5 kg or 5 lb for an exercise without its own", () => {
    expect(DEFAULT_WEIGHT_STEPS).toEqual({ kg: 2.5, lb: 5 });
    expect(weightStepFor("Remo", "kg", steps)).toEqual({ step: 2.5, unit: "kg", own: false });
    expect(weightStepFor("Remo", "lb", steps)).toEqual({ step: 5, unit: "lb", own: false });
  });

  it("is the user's own, however the exercise's name is written", () => {
    const own = { step: 1, unit: "kg", own: true };
    expect(weightStepFor("Elevaciones laterales", "kg", steps)).toEqual(own);
    expect(weightStepFor("  ELEVACIONES-Laterales ", "kg", steps)).toEqual(own);
  });

  it("never converts one saved in the other unit: the default applies", () => {
    expect(weightStepFor("Press banca", "lb", steps)).toEqual({ step: 10, unit: "lb", own: true });
    expect(weightStepFor("Press banca", "kg", steps)).toEqual({
      step: 2.5,
      unit: "kg",
      own: false,
    });
  });

  it("is the default for a name with an empty key, whatever is listed", () => {
    const broken: WeightStep[] = [{ key: "", step: 7, unit: "kg" }];
    expect(weightStepFor("!!!", "kg", broken)).toEqual({ step: 2.5, unit: "kg", own: false });
  });
});

describe("ownWeightStep (next-weight D4)", () => {
  const steps: WeightStep[] = [{ key: KEY, step: 10, unit: "lb" }];

  it("is the user's own in whatever unit, however the name is written, and none for the rest", () => {
    expect(ownWeightStep(" PRESS-banca", steps)).toEqual(steps[0]);
    expect(ownWeightStep("Remo", steps)).toBeUndefined();
    expect(ownWeightStep("!!!", [{ key: "", step: 7, unit: "kg" }])).toBeUndefined();
  });
});

describe("parseStepInput (next-weight D4)", () => {
  it.each([
    ["2.5", 2.5],
    ["2,5", 2.5],
    [" 1 ", 1],
    ["0,1", 0.1],
    ["100", 100],
    ["100.0", 100],
  ])("reads “%s”", (text, step) => {
    expect(parseStepInput(text)).toBe(step);
  });

  it.each(["", " ", "0", "0,0", "100,1", "101", "1000", "10000", "-1", "2.55", "1e1", "2.", "kg"])(
    "refuses “%s”",
    (text) => {
      expect(parseStepInput(text)).toBeNull();
    },
  );
});
