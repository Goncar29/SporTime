import type { StepAmount } from "../../domain/weightStep";

/** Writes a step in a language, which has one decimal at most: alone, or like "2.5 kg". */
export function stepFormat(language: string) {
  const format = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  return {
    number: (step: number) => format.format(step),
    write: ({ step, unit }: StepAmount) => `${format.format(step)} ${unit}`,
  };
}
