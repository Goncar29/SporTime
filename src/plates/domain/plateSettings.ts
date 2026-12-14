import { WEIGHT_UNITS, type WeightUnit } from "../../routines/domain/routine";
import { BARS, DEFAULT_BAR, STANDARD_PLATES } from "./plates";

export interface UnitPlateSettings {
  /** One of `BARS[unit]`. */
  bar: number;
  /** The marked standard plates, heaviest first; never empty. */
  plates: number[];
}

export type PlateSettings = Record<WeightUnit, UnitPlateSettings>;

export const DEFAULT_PLATE_SETTINGS: PlateSettings = {
  kg: { bar: DEFAULT_BAR.kg, plates: [...STANDARD_PLATES.kg] },
  lb: { bar: DEFAULT_BAR.lb, plates: [...STANDARD_PLATES.lb] },
};

/** Keeps only standard sizes, once each, in the standard order (heaviest first). */
function standardPlates(unit: WeightUnit, marked: readonly unknown[]): number[] {
  return STANDARD_PLATES[unit].filter((plate) => marked.includes(plate));
}

function parseUnit(unit: WeightUnit, value: unknown): UnitPlateSettings {
  const fallback = DEFAULT_PLATE_SETTINGS[unit];
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { bar: fallback.bar, plates: [...fallback.plates] };
  }
  const { bar, plates } = value as Record<string, unknown>;
  const marked = Array.isArray(plates) ? standardPlates(unit, plates) : [];
  return {
    bar: typeof bar === "number" && BARS[unit].includes(bar) ? bar : fallback.bar,
    plates: marked.length > 0 ? marked : [...fallback.plates],
  };
}

/** Anything unreadable falls back to its default field by field, so a setting never breaks the calculator. */
export function parsePlateSettings(stored: string | null): PlateSettings {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(stored ?? "null");
  } catch {
    parsed = null;
  }
  const values =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  return {
    kg: parseUnit(WEIGHT_UNITS[0], values.kg),
    lb: parseUnit(WEIGHT_UNITS[1], values.lb),
  };
}

/** Marks or unmarks a standard plate; the last marked plate stays, and other sizes change nothing. */
export function togglePlate(
  settings: PlateSettings,
  unit: WeightUnit,
  plate: number,
): PlateSettings {
  if (!STANDARD_PLATES[unit].includes(plate)) return settings;
  const current = settings[unit].plates;
  const marked = current.includes(plate)
    ? current.filter((size) => size !== plate)
    : standardPlates(unit, [...current, plate]);
  if (marked.length === 0) return settings;
  return { ...settings, [unit]: { ...settings[unit], plates: marked } };
}
