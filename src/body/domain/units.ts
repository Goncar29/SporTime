import type { BodyMeasure } from "./bodyEntry";

/** The one unit preference (S2, D3): kg and cm, or lb and in. */
export type UnitSystem = "metric" | "imperial";

export const DEFAULT_BODY_UNITS: UnitSystem = "metric";

/** Anything unreadable is metric, like the sound settings fall back to their defaults (D3). */
export function parseBodyUnits(stored: string | null): UnitSystem {
  return stored === "imperial" ? "imperial" : DEFAULT_BODY_UNITS;
}

export type DisplayUnit = "kg" | "lb" | "cm" | "in";

export function unitOf(measure: BodyMeasure, units: UnitSystem): DisplayUnit {
  if (measure === "weight") return units === "metric" ? "kg" : "lb";
  return units === "metric" ? "cm" : "in";
}

/** Canonical units in one kg (grams) and in one cm (millimetres) (D1). */
export const CANONICAL_PER_METRIC_UNIT = { kg: 1_000, cm: 10 } as const;

/** A canonical value in kg or cm, exactly, as the export writes it next to the stored one (D7). */
export function metricValue(measure: BodyMeasure, canonical: number): number {
  return canonical / CANONICAL_PER_METRIC_UNIT[measure === "weight" ? "kg" : "cm"];
}

/**
 * Canonical units (grams, millimetres) in 0.1 of each shown unit, as an exact fraction
 * `numerator / denominator`, so a conversion multiplies integers and divides once.
 */
const PER_TENTH: Record<DisplayUnit, { numerator: number; denominator: number }> = {
  kg: { numerator: CANONICAL_PER_METRIC_UNIT.kg / 10, denominator: 1 },
  // 1 lb = 453.59237 g, exactly.
  lb: { numerator: 45_359_237, denominator: 1_000_000 },
  cm: { numerator: CANONICAL_PER_METRIC_UNIT.cm / 10, denominator: 1 },
  // 1 in = 25.4 mm, exactly.
  in: { numerator: 254, denominator: 100 },
};

/** The accepted range in canonical units (D1): 20-400 kg in grams, 10-300 cm in millimetres. */
export function canonicalRange(measure: BodyMeasure): { min: number; max: number } {
  return measure === "weight" ? { min: 20_000, max: 400_000 } : { min: 100, max: 3_000 };
}

/** A stored value is a whole number of grams or millimetres within the D1 range. */
export function isCanonicalValue(measure: BodyMeasure, value: unknown): value is number {
  const { min, max } = canonicalRange(measure);
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

export type MeasureInputError = "invalid" | "range";

export type MeasureInputResult =
  | { ok: true; value: number | null }
  | { ok: false; error: MeasureInputError };

// Digits, then optionally a comma or point and exactly one decimal.
const INPUT = /^(\d{1,6})(?:[.,](\d))?$/;

/**
 * What the user typed in the preferred unit, as whole grams or millimetres rounded once (D1).
 * Empty is absent (null), not zero. The range is checked after converting, so lb and in inputs
 * meet the same limits as kg and cm.
 */
export function parseMeasureInput(
  measure: BodyMeasure,
  input: string,
  units: UnitSystem,
): MeasureInputResult {
  const trimmed = input.trim();
  if (trimmed === "") return { ok: true, value: null };
  const match = INPUT.exec(trimmed);
  if (!match) return { ok: false, error: "invalid" };
  const tenths = Number(match[1]) * 10 + Number(match[2] ?? "0");
  const { numerator, denominator } = PER_TENTH[unitOf(measure, units)];
  const value = Math.round((tenths * numerator) / denominator);
  if (!isCanonicalValue(measure, value)) return { ok: false, error: "range" };
  return { ok: true, value };
}

/** A canonical value in tenths of the preferred unit, rounded to the nearest. */
function displayTenths(measure: BodyMeasure, canonical: number, units: UnitSystem): number {
  const { numerator, denominator } = PER_TENTH[unitOf(measure, units)];
  return Math.round((canonical * denominator) / numerator);
}

/** A canonical value in the preferred unit, with one decimal (D1). */
export function displayValue(measure: BodyMeasure, canonical: number, units: UnitSystem): number {
  return displayTenths(measure, canonical, units) / 10;
}

/** A canonical value as the form shows it, always with one decimal, e.g. "80,0" (D1). */
export function formatInput(
  measure: BodyMeasure,
  canonical: number,
  units: UnitSystem,
  decimal: "," | ".",
): string {
  const tenths = displayTenths(measure, canonical, units);
  return `${Math.floor(tenths / 10)}${decimal}${tenths % 10}`;
}
