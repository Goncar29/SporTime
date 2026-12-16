import { dayKey } from "../../history/domain/calendar";
import { dayTime, measureValue, type BodyEntry, type BodyMeasure } from "./bodyEntry";
import { displayValue, type UnitSystem } from "./units";

/** The chart's ranges (S6). */
export const CHART_RANGES = ["30d", "90d", "all"] as const;

export type ChartRange = (typeof CHART_RANGES)[number];

const RANGE_DAYS: Record<Exclude<ChartRange, "all">, number> = { "30d": 30, "90d": 90 };

/**
 * Whether the day `date` is within `range` of the local day at `now`, counted in calendar days
 * from local date parts: a day exactly 30 (or 90) days back is in, the one before is out.
 */
export function inRange(date: string, range: ChartRange, now: number): boolean {
  if (range === "all") return true;
  const today = new Date(now);
  const first = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - RANGE_DAYS[range],
  );
  return date >= dayKey(first.getTime());
}

/** One point of the chart (D5): the shown value and the local midnight of its day. */
export interface ChartPoint {
  value: number;
  time: number;
}

/** One measure's values in the preferred units, oldest first, by real date (S6, D5). */
export function chartPoints(
  entries: readonly BodyEntry[],
  measure: BodyMeasure,
  units: UnitSystem,
  range: ChartRange,
  now: number,
): ChartPoint[] {
  const points: { date: string; value: number }[] = [];
  for (const entry of entries) {
    const value = measureValue(entry, measure);
    if (value === undefined || !inRange(entry.date, range, now)) continue;
    points.push({ date: entry.date, value: displayValue(measure, value, units) });
  }
  return points
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map(({ date, value }) => ({ value, time: dayTime(date) }));
}
