import { ROUTINE_LIMITS, type WeightUnit } from "../../routines/domain/routine";

/** Every standard plate per unit, heaviest first; each marked size comes in unlimited pairs. */
export const STANDARD_PLATES: Record<WeightUnit, readonly number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

/** The bars offered per unit, the default first. */
export const BARS: Record<WeightUnit, readonly [number, ...number[]]> = {
  kg: [20, 15, 10],
  lb: [45, 35, 25],
};

export const DEFAULT_BAR: Record<WeightUnit, number> = { kg: BARS.kg[0], lb: BARS.lb[0] };

/** No load heavier than the heaviest weight a set can store is ever offered. */
export const MAX_LOAD = ROUTINE_LIMITS.weight.max;

/** A loaded bar: `total` = bar + 2 × the plates on one side, listed heaviest first. */
export interface Load {
  total: number;
  perSide: number[];
}

export type PlateResult =
  | { kind: "exact"; load: Load }
  /** Either side is missing when no load fits there, for instance nothing above `MAX_LOAD`. */
  | { kind: "notExact"; below?: Load; above?: Load }
  /** The nearest load above is the bar alone. */
  | { kind: "belowBar"; above: Load }
  | { kind: "invalid" };

export interface PlateRequest {
  target: number;
  bar: number;
  /** The marked plate sizes, all in the bar's unit. */
  plates: readonly number[];
}

/** Hundredths keep 1.25 and 2.5 exact, so no float error decides a load. */
function toHundredths(value: number): number {
  return Math.round(value * 100);
}

function isValidWeight(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/**
 * Loads `target` with the fewest plates per side (dynamic programming, so {15, 10} still
 * makes 20 per side as 10 + 10). Ties go to the heaviest plates first.
 */
export function solvePlates({ target, bar, plates }: PlateRequest): PlateResult {
  if (!isValidWeight(target) || !isValidWeight(bar) || bar > MAX_LOAD) return { kind: "invalid" };
  if (plates.some((plate) => !Number.isFinite(plate) || toHundredths(plate) <= 0)) {
    return { kind: "invalid" };
  }

  const barH = toHundredths(bar);
  const targetH = toHundredths(target);
  const sizes = [...new Set(plates.map(toHundredths))].sort((a, b) => b - a);
  const maxSide = Math.floor((toHundredths(MAX_LOAD) - barH) / 2);
  // Plates on both sides together, in hundredths; odd means no even split, so never exact.
  const bothSides = targetH - barH;
  // The nearest load above is at most one plate past the largest reachable side up to the target's,
  // so the table stops there; each entry depends only on smaller sides, so no result changes.
  const largest = sizes[0] ?? 0;
  const lastSide = Math.max(0, Math.min(maxSide, Math.floor(bothSides / 2) + largest));

  // count[side] is the fewest plates for that side, first[side] the heaviest plate that achieves it.
  const count = Array.from({ length: lastSide + 1 }, () => Number.POSITIVE_INFINITY);
  const first = Array.from({ length: lastSide + 1 }, () => 0);
  count[0] = 0;
  const fewest = (side: number) => count[side] ?? Number.POSITIVE_INFINITY;
  for (let side = 1; side <= lastSide; side++) {
    for (const size of sizes) {
      if (size <= side && fewest(side - size) + 1 < fewest(side)) {
        count[side] = fewest(side - size) + 1;
        first[side] = size;
      }
    }
  }

  const loadFor = (side: number): Load => {
    const perSide: number[] = [];
    for (
      let rest = side, plate = first[rest] ?? 0;
      plate > 0;
      rest -= plate, plate = first[rest] ?? 0
    ) {
      perSide.push(plate / 100);
    }
    return { total: (barH + 2 * side) / 100, perSide };
  };

  if (targetH < barH) return { kind: "belowBar", above: loadFor(0) };

  if (
    bothSides % 2 === 0 &&
    bothSides / 2 <= lastSide &&
    fewest(bothSides / 2) !== Number.POSITIVE_INFINITY
  ) {
    return { kind: "exact", load: loadFor(bothSides / 2) };
  }

  const result: { kind: "notExact"; below?: Load; above?: Load } = { kind: "notExact" };
  for (let side = Math.min(Math.ceil(bothSides / 2) - 1, lastSide); side >= 0; side--) {
    if (fewest(side) !== Number.POSITIVE_INFINITY) {
      result.below = loadFor(side);
      break;
    }
  }
  for (let side = Math.floor(bothSides / 2) + 1; side <= lastSide; side++) {
    if (fewest(side) !== Number.POSITIVE_INFINITY) {
      result.above = loadFor(side);
      break;
    }
  }
  return result;
}
