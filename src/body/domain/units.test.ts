// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import {
  CANONICAL_PER_METRIC_UNIT,
  displayValue,
  metricValue,
  formatInput,
  parseBodyUnits,
  parseMeasureInput,
  unitOf,
  type UnitSystem,
} from "./units";
import { BODY_MEASURES, type BodyMeasure } from "./bodyEntry";

describe("parseBodyUnits (D3)", () => {
  it("defaults to metric and keeps a stored choice", () => {
    expect(parseBodyUnits(null)).toBe("metric");
    expect(parseBodyUnits("metric")).toBe("metric");
    expect(parseBodyUnits("imperial")).toBe("imperial");
  });

  it("falls back to metric for anything unreadable", () => {
    expect(parseBodyUnits("")).toBe("metric");
    expect(parseBodyUnits("Imperial")).toBe("metric");
    expect(parseBodyUnits('"imperial"')).toBe("metric");
    expect(parseBodyUnits("lb")).toBe("metric");
  });
});

describe("unitOf (S2)", () => {
  it("names the unit of each measure in each system", () => {
    expect(unitOf("weight", "metric")).toBe("kg");
    expect(unitOf("weight", "imperial")).toBe("lb");
    for (const measure of BODY_MEASURES.filter((m) => m !== "weight")) {
      expect(unitOf(measure, "metric")).toBe("cm");
      expect(unitOf(measure, "imperial")).toBe("in");
    }
  });
});

describe("parseMeasureInput (D1)", () => {
  it("converts kg with a decimal comma or point to whole grams", () => {
    expect(parseMeasureInput("weight", "80,5", "metric")).toEqual({ ok: true, value: 80_500 });
    expect(parseMeasureInput("weight", "80.5", "metric")).toEqual({ ok: true, value: 80_500 });
    expect(parseMeasureInput("weight", " 80 ", "metric")).toEqual({ ok: true, value: 80_000 });
  });

  it("converts cm to whole millimetres", () => {
    expect(parseMeasureInput("waist", "85,3", "metric")).toEqual({ ok: true, value: 853 });
    expect(parseMeasureInput("thigh", "60", "metric")).toEqual({ ok: true, value: 600 });
  });

  it("converts lb to grams rounded once, shown back as the same lb", () => {
    // 177.4 lb = 80 467.286... g
    const parsed = parseMeasureInput("weight", "177,4", "imperial");
    expect(parsed).toEqual({ ok: true, value: 80_467 });
    expect(displayValue("weight", 80_467, "imperial")).toBe(177.4);
    expect(formatInput("weight", 80_467, "imperial", ",")).toBe("177,4");
    expect(displayValue("weight", 80_467, "metric")).toBe(80.5);
  });

  it("converts inches to millimetres rounded once", () => {
    // 32 in = 812.8 mm
    expect(parseMeasureInput("chest", "32", "imperial")).toEqual({ ok: true, value: 813 });
    expect(displayValue("chest", 813, "imperial")).toBe(32);
    expect(formatInput("chest", 813, "imperial", ".")).toBe("32.0");
  });

  it("treats an empty field as absent, not zero", () => {
    expect(parseMeasureInput("weight", "", "metric")).toEqual({ ok: true, value: null });
    expect(parseMeasureInput("arm", "   ", "imperial")).toEqual({ ok: true, value: null });
  });

  it("rejects text, negatives, two decimals and malformed numbers", () => {
    for (const input of ["abc", "-5", "1,25", "80,", ",5", "8 0", "1e2", "80,5,1", "+80", "80kg"]) {
      expect(parseMeasureInput("weight", input, "metric")).toEqual({
        ok: false,
        error: "invalid",
      });
    }
  });

  it("accepts the weight boundaries 20 and 400 kg and rejects just outside", () => {
    expect(parseMeasureInput("weight", "20", "metric")).toEqual({ ok: true, value: 20_000 });
    expect(parseMeasureInput("weight", "400", "metric")).toEqual({ ok: true, value: 400_000 });
    expect(parseMeasureInput("weight", "19,9", "metric")).toEqual({ ok: false, error: "range" });
    expect(parseMeasureInput("weight", "400,1", "metric")).toEqual({ ok: false, error: "range" });
  });

  it("accepts the length boundaries 10 and 300 cm and rejects just outside", () => {
    expect(parseMeasureInput("hips", "10", "metric")).toEqual({ ok: true, value: 100 });
    expect(parseMeasureInput("hips", "300", "metric")).toEqual({ ok: true, value: 3_000 });
    expect(parseMeasureInput("hips", "9,9", "metric")).toEqual({ ok: false, error: "range" });
    expect(parseMeasureInput("hips", "300,1", "metric")).toEqual({ ok: false, error: "range" });
  });

  it("checks lb against the range after converting to grams", () => {
    // 44.0 lb = 19 958 g, 44.1 lb = 20 003 g, 881.8 lb = 399 978 g, 881.9 lb = 400 023 g
    expect(parseMeasureInput("weight", "44", "imperial")).toEqual({ ok: false, error: "range" });
    expect(parseMeasureInput("weight", "44,1", "imperial")).toEqual({ ok: true, value: 20_003 });
    expect(parseMeasureInput("weight", "881,8", "imperial")).toEqual({ ok: true, value: 399_978 });
    expect(parseMeasureInput("weight", "881,9", "imperial")).toEqual({
      ok: false,
      error: "range",
    });
  });

  it("checks inches against the range after converting to millimetres", () => {
    // 3.9 in = 99 mm, 4.0 in = 102 mm, 118.1 in = 3 000 mm, 118.2 in = 3 002 mm
    expect(parseMeasureInput("arm", "3,9", "imperial")).toEqual({ ok: false, error: "range" });
    expect(parseMeasureInput("arm", "4", "imperial")).toEqual({ ok: true, value: 102 });
    expect(parseMeasureInput("arm", "118,1", "imperial")).toEqual({ ok: true, value: 3_000 });
    expect(parseMeasureInput("arm", "118,2", "imperial")).toEqual({ ok: false, error: "range" });
  });
});

describe("display (D1)", () => {
  it("shows one decimal, rounding to the nearest tenth", () => {
    expect(displayValue("weight", 80_449, "metric")).toBe(80.4);
    expect(displayValue("weight", 80_450, "metric")).toBe(80.5);
    expect(displayValue("waist", 853, "metric")).toBe(85.3);
    expect(formatInput("weight", 80_000, "metric", ",")).toBe("80,0");
    expect(formatInput("weight", 80_500, "metric", ".")).toBe("80.5");
  });
});

describe("round trip sweep (adversarial)", () => {
  const sweep = (measure: BodyMeasure, units: UnitSystem, fromTenths: number, toTenths: number) => {
    let checked = 0;
    for (let tenths = fromTenths; tenths <= toTenths; tenths++) {
      const input = `${Math.floor(tenths / 10)},${tenths % 10}`;
      const parsed = parseMeasureInput(measure, input, units);
      if (!parsed.ok || parsed.value === null) throw new Error(`rejected ${input} ${units}`);
      const shown = formatInput(measure, parsed.value, units, ",");
      if (shown !== input) throw new Error(`${input} ${units} came back as ${shown}`);
      const again = parseMeasureInput(measure, shown, units);
      if (!again.ok || again.value !== parsed.value) throw new Error(`${input} drifted`);
      checked++;
    }
    return checked;
  };

  it("keeps every 0,1 kg from 20 to 400 and every 0,1 cm from 10 to 300", () => {
    expect(sweep("weight", "metric", 200, 4_000)).toBe(3_801);
    expect(sweep("waist", "metric", 100, 3_000)).toBe(2_901);
  });

  it("keeps every 0,1 lb and 0,1 in inside the range", () => {
    expect(sweep("weight", "imperial", 441, 8_818)).toBe(8_378);
    expect(sweep("thigh", "imperial", 40, 1_181)).toBe(1_142);
  });

  it("shows every stored gram and millimetre in range in a form that saves back within half a tenth", () => {
    // Half of 0,1 in the shown unit, plus the half gram or millimetre of rounding.
    const bound = { weight: { metric: 50, imperial: 23.2 }, arm: { metric: 0, imperial: 1.8 } };
    const unsaveable: string[] = [];
    const check = (measure: "weight" | "arm", value: number) => {
      for (const units of ["metric", "imperial"] as const) {
        const parsed = parseMeasureInput(measure, formatInput(measure, value, units, "."), units);
        if (!parsed.ok || parsed.value === null) {
          unsaveable.push(`${measure} ${value} ${units}`);
        } else if (Math.abs(parsed.value - value) > bound[measure][units]) {
          throw new Error(`${measure} ${value} ${units} came back as ${parsed.value}`);
        }
      }
    };
    for (let grams = 20_000; grams <= 400_000; grams++) check("weight", grams);
    for (let mm = 100; mm <= 3_000; mm++) check("arm", mm);
    // 100 mm is 3.937 in, shown as 3,9 in, which is 99 mm: the only stored value outside the
    // range once shown, because the range is checked in canonical units (D1).
    expect(unsaveable).toEqual(["arm 100 imperial"]);
  });
});

// T4b, R2-export-scale-duplicated: the export takes kg and cm from here.
describe("metricValue", () => {
  it("gives a canonical value in kg or cm, exactly", () => {
    expect(CANONICAL_PER_METRIC_UNIT).toEqual({ kg: 1_000, cm: 10 });
    expect(metricValue("weight", 80_467)).toBe(80.467);
    expect(metricValue("weight", 20_000)).toBe(20);
    expect(metricValue("waist", 813)).toBe(81.3);
    expect(metricValue("thigh", 3_000)).toBe(300);
  });

  it("reads back what was typed in kg or cm for every measure", () => {
    for (const measure of BODY_MEASURES) {
      const parsed = parseMeasureInput(measure, "80,5", "metric");
      expect(parsed.ok && parsed.value !== null && metricValue(measure, parsed.value)).toBe(80.5);
    }
  });
});
