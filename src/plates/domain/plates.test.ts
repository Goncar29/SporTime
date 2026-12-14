// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { BARS, DEFAULT_BAR, MAX_LOAD, STANDARD_PLATES, solvePlates, type Load } from "./plates";

const KG = STANDARD_PLATES.kg;

describe("standard plates and bars", () => {
  it("lists every standard plate heaviest first and the bars per unit", () => {
    expect(STANDARD_PLATES.kg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(STANDARD_PLATES.lb).toEqual([45, 35, 25, 10, 5, 2.5]);
    expect(BARS.kg).toEqual([20, 15, 10]);
    expect(BARS.lb).toEqual([45, 35, 25]);
    expect(DEFAULT_BAR).toEqual({ kg: 20, lb: 45 });
    expect(MAX_LOAD).toBe(1000);
  });
});

describe("solvePlates", () => {
  it("loads 100 kg on a 20 kg bar with the fewest plates, heaviest first", () => {
    expect(solvePlates({ target: 100, bar: 20, plates: KG })).toEqual({
      kind: "exact",
      load: { total: 100, perSide: [25, 15] },
    });
  });

  it("finds 10 + 10 per side for 60 kg when only 15 and 10 are marked", () => {
    expect(solvePlates({ target: 60, bar: 20, plates: [15, 10] })).toEqual({
      kind: "exact",
      load: { total: 60, perSide: [10, 10] },
    });
  });

  it("offers the nearest totals below and above an unreachable target", () => {
    expect(solvePlates({ target: 61, bar: 20, plates: KG })).toEqual({
      kind: "notExact",
      below: { total: 60, perSide: [20] },
      above: { total: 62.5, perSide: [20, 1.25] },
    });
  });

  it("uses the smallest plates for 22.5 kg", () => {
    expect(solvePlates({ target: 22.5, bar: 20, plates: KG })).toEqual({
      kind: "exact",
      load: { total: 22.5, perSide: [1.25] },
    });
  });

  it("loads the bar alone when the target is the bar", () => {
    expect(solvePlates({ target: 20, bar: 20, plates: KG })).toEqual({
      kind: "exact",
      load: { total: 20, perSide: [] },
    });
  });

  it("says a target below the bar is below it and offers the bar alone above", () => {
    expect(solvePlates({ target: 15, bar: 20, plates: KG })).toEqual({
      kind: "belowBar",
      above: { total: 20, perSide: [] },
    });
  });

  it("loads 135 lb on a 45 lb bar with one 45 per side", () => {
    expect(solvePlates({ target: 135, bar: 45, plates: STANDARD_PLATES.lb })).toEqual({
      kind: "exact",
      load: { total: 135, perSide: [45] },
    });
  });

  it("has no float error with 1.25 plates", () => {
    expect(solvePlates({ target: 102.5, bar: 20, plates: [1.25] })).toEqual({
      kind: "exact",
      load: { total: 102.5, perSide: Array.from({ length: 33 }, () => 1.25) },
    });
    expect(solvePlates({ target: 102.5, bar: 20, plates: KG })).toEqual({
      kind: "exact",
      load: { total: 102.5, perSide: [25, 15, 1.25] },
    });
    expect(solvePlates({ target: 20.3, bar: 20, plates: KG })).toEqual({
      kind: "notExact",
      below: { total: 20, perSide: [] },
      above: { total: 22.5, perSide: [1.25] },
    });
  });

  it("offers the bar alone as the nearest load below", () => {
    // 22 kg with only 5 kg plates: the bar alone (20) is below, 30 is above.
    expect(solvePlates({ target: 22, bar: 20, plates: [5] })).toEqual({
      kind: "notExact",
      below: { total: 20, perSide: [] },
      above: { total: 30, perSide: [5] },
    });
  });

  it("never offers a load above the maximum weight", () => {
    // 999 is unreachable; 1000 = 20 + 2 × 490 is the nearest above and still allowed.
    expect(solvePlates({ target: 999, bar: 20, plates: KG })).toEqual({
      kind: "notExact",
      below: { total: 997.5, perSide: [...Array.from({ length: 19 }, () => 25), 10, 2.5, 1.25] },
      above: { total: 1000, perSide: Array.from({ length: 19 }, () => 25).concat([15]) },
    });
    // With only 25s on a 15 kg bar the loads are 15, 65, ..., 965, 1015: nothing fits above 999.
    expect(solvePlates({ target: 999, bar: 15, plates: [25] })).toEqual({
      kind: "notExact",
      below: { total: 965, perSide: Array.from({ length: 19 }, () => 25) },
    });
    // A target above the maximum only gets the nearest load below.
    expect(solvePlates({ target: 1200, bar: 20, plates: KG })).toEqual({
      kind: "notExact",
      below: { total: 1000, perSide: Array.from({ length: 19 }, () => 25).concat([15]) },
    });
  });

  it("only offers the bar when no plate is marked", () => {
    expect(solvePlates({ target: 60, bar: 20, plates: [] })).toEqual({
      kind: "notExact",
      below: { total: 20, perSide: [] },
    });
  });

  it("ignores duplicated and unordered plate sizes", () => {
    expect(solvePlates({ target: 100, bar: 20, plates: [15, 25, 15, 1.25] })).toEqual({
      kind: "exact",
      load: { total: 100, perSide: [25, 15] },
    });
  });

  it("rejects invalid input", () => {
    const invalid = { kind: "invalid" };
    expect(solvePlates({ target: -1, bar: 20, plates: KG })).toEqual(invalid);
    expect(solvePlates({ target: Number.NaN, bar: 20, plates: KG })).toEqual(invalid);
    expect(solvePlates({ target: Number.POSITIVE_INFINITY, bar: 20, plates: KG })).toEqual(invalid);
    expect(solvePlates({ target: 60, bar: -20, plates: KG })).toEqual(invalid);
    expect(solvePlates({ target: 60, bar: Number.NaN, plates: KG })).toEqual(invalid);
    expect(solvePlates({ target: 60, bar: 1001, plates: KG })).toEqual(invalid);
    expect(solvePlates({ target: 60, bar: 20, plates: [10, 0] })).toEqual(invalid);
    expect(solvePlates({ target: 60, bar: 20, plates: [10, -5] })).toEqual(invalid);
    expect(solvePlates({ target: 60, bar: 20, plates: [Number.NaN] })).toEqual(invalid);
  });
});

describe("solvePlates (adversarial)", () => {
  const hundredths = (value: number) => Math.round(value * 100);

  function expectValid(load: Load, bar: number, marked: readonly number[]) {
    const sum = load.perSide.reduce((total, plate) => total + hundredths(plate), 0);
    expect(hundredths(bar) + 2 * sum).toBe(hundredths(load.total));
    for (const plate of load.perSide) expect(marked).toContain(plate);
    expect(load.perSide).toEqual([...load.perSide].sort((a, b) => b - a));
    expect(load.total).toBeLessThanOrEqual(MAX_LOAD);
  }

  const cases = [
    { bar: 20, plates: KG },
    { bar: 20, plates: [15, 10] },
    { bar: 15, plates: [25, 5, 1.25] },
    { bar: 10, plates: [20, 2.5] },
    { bar: 45, plates: STANDARD_PLATES.lb },
    { bar: 35, plates: [45, 10] },
  ];

  it.each(cases)(
    "keeps every load valid from the bar to bar + 200 ($bar, $plates)",
    ({ bar, plates }) => {
      for (let step = 0; step <= 400; step++) {
        const target = bar + step / 2;
        const result = solvePlates({ target, bar, plates });
        if (result.kind === "exact") {
          expect(hundredths(result.load.total)).toBe(hundredths(target));
          expectValid(result.load, bar, plates);
        } else if (result.kind === "notExact") {
          expect(result.below ?? result.above).toBeDefined();
          if (result.below) {
            expect(result.below.total).toBeLessThan(target);
            expectValid(result.below, bar, plates);
          }
          if (result.above) {
            expect(result.above.total).toBeGreaterThan(target);
            expectValid(result.above, bar, plates);
          }
        } else {
          throw new Error(`unexpected ${result.kind} for ${target}`);
        }
      }
    },
  );

  it("keeps the nearest load above exactly one plate past the target's side (the table's bound)", () => {
    // 70.01 on a 20 kg bar with only 25s: 25 per side is below, 50 per side (one plate more) above.
    expect(solvePlates({ target: 70.01, bar: 20, plates: [25] })).toEqual({
      kind: "notExact",
      below: { total: 70, perSide: [25] },
      above: { total: 120, perSide: [25, 25] },
    });
    // Just below the maximum, the bound is capped there and nothing above it is offered.
    expect(solvePlates({ target: 999, bar: 20, plates: [25] })).toEqual({
      kind: "notExact",
      below: { total: 970, perSide: Array.from({ length: 19 }, () => 25) },
    });
  });

  it("prefers one plate over several of the same total", () => {
    // 20 per side: one 20, not 15 + 5 or 10 + 10.
    expect(solvePlates({ target: 60, bar: 20, plates: KG })).toEqual({
      kind: "exact",
      load: { total: 60, perSide: [20] },
    });
  });
});
