// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import type { BodyEntry } from "./bodyEntry";
import { CHART_RANGES, chartPoints, inRange } from "./chart";

const now = new Date(2025, 2, 31, 8, 0).getTime(); // 2025-03-31, after the March clock change
const at = (y: number, m: number, d: number) => new Date(y, m, d).getTime();

const entries: BodyEntry[] = [
  { date: "2025-03-31", weightG: 80_000, waistMm: 850 },
  { date: "2024-12-01", weightG: 90_000 },
  { date: "2025-03-01", weightG: 82_000 },
  { date: "2025-02-28", weightG: 83_000, waistMm: 870 },
  { date: "2024-12-30", waistMm: 900 },
  { date: "2025-01-01", weightG: 85_000 },
];

describe("CHART_RANGES (S6)", () => {
  it("offers 30 days, 90 days and everything", () => {
    expect(CHART_RANGES).toEqual(["30d", "90d", "all"]);
  });
});

describe("inRange (S6, D5)", () => {
  it("keeps a day exactly 30 days back and drops the one before", () => {
    expect(inRange("2025-03-01", "30d", now)).toBe(true);
    expect(inRange("2025-02-28", "30d", now)).toBe(false);
    expect(inRange("2025-03-31", "30d", now)).toBe(true);
  });

  it("keeps a day exactly 90 days back and drops the one before", () => {
    expect(inRange("2024-12-31", "90d", now)).toBe(true);
    expect(inRange("2024-12-30", "90d", now)).toBe(false);
  });

  it("counts days from the local date, whatever the hour", () => {
    expect(inRange("2025-03-01", "30d", new Date(2025, 2, 31, 23, 59).getTime())).toBe(true);
    expect(inRange("2025-03-01", "30d", new Date(2025, 2, 31, 0, 0).getTime())).toBe(true);
    expect(inRange("2025-03-01", "30d", new Date(2025, 3, 1, 0, 0).getTime())).toBe(false);
  });

  it("keeps everything for all", () => {
    expect(inRange("1990-01-01", "all", now)).toBe(true);
  });
});

describe("chartPoints (S6, D5)", () => {
  it("gives one measure's values in kg, oldest first, at each day's local midnight", () => {
    expect(chartPoints(entries, "weight", "metric", "all", now)).toEqual([
      { value: 90, time: at(2024, 11, 1) },
      { value: 85, time: at(2025, 0, 1) },
      { value: 83, time: at(2025, 1, 28) },
      { value: 82, time: at(2025, 2, 1) },
      { value: 80, time: at(2025, 2, 31) },
    ]);
  });

  it("filters by range and skips entries without the measure", () => {
    expect(chartPoints(entries, "weight", "metric", "30d", now)).toEqual([
      { value: 82, time: at(2025, 2, 1) },
      { value: 80, time: at(2025, 2, 31) },
    ]);
    expect(chartPoints(entries, "waist", "metric", "90d", now)).toEqual([
      { value: 87, time: at(2025, 1, 28) },
      { value: 85, time: at(2025, 2, 31) },
    ]);
    expect(chartPoints(entries, "chest", "metric", "all", now)).toEqual([]);
  });

  it("shows values in the preferred units with one decimal", () => {
    expect(chartPoints(entries, "weight", "imperial", "30d", now)).toEqual([
      { value: 180.8, time: at(2025, 2, 1) },
      { value: 176.4, time: at(2025, 2, 31) },
    ]);
    expect(chartPoints(entries, "waist", "imperial", "30d", now)).toEqual([
      { value: 33.5, time: at(2025, 2, 31) },
    ]);
  });
});
