import type { WeightUnit } from "../../routines/domain/routine";

/** Two decimals, so a 1.25 plate is never rounded; written with the language's decimal mark. */
export function plateNumberFormat(language: string) {
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2, useGrouping: false });
  return {
    number: (value: number) => number.format(value),
    weight: (value: number, unit: WeightUnit) => `${number.format(value)} ${unit}`,
    plates: (plates: readonly number[]) => plates.map((plate) => number.format(plate)).join(" + "),
  };
}
