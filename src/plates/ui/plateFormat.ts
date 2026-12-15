import type { WeightUnit } from "../../routines/domain/routine";

/** A run of this many equal plates or more is written "N × size" (plate follow-ups D1). */
const GROUP_FROM = 3;

/** Two decimals, so a 1.25 plate is never rounded; written with the language's decimal mark. */
export function plateNumberFormat(language: string) {
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2, useGrouping: false });
  return {
    weight: (value: number, unit: WeightUnit) => `${number.format(value)} ${unit}`,
    /** Like "19 × 25 + 15": runs of 3 or more equal plates grouped, shorter runs as they are. */
    plates: (plates: readonly number[]) => {
      const parts: string[] = [];
      for (let start = 0; start < plates.length;) {
        const plate = plates[start]!;
        let end = start + 1;
        while (plates[end] === plate) end++;
        const count = end - start;
        const size = number.format(plate);
        if (count >= GROUP_FROM) parts.push(`${count} × ${size}`);
        else for (let i = 0; i < count; i++) parts.push(size);
        start = end;
      }
      return parts.join(" + ");
    },
  };
}
