import { dayKey } from "../../history/domain/calendar";
import {
  isCanonicalValue,
  parseMeasureInput,
  type MeasureInputError,
  type UnitSystem,
} from "./units";

/** Weight and the fixed list of lengths (S1). */
export const BODY_MEASURES = ["weight", "waist", "chest", "hips", "arm", "thigh"] as const;

export type BodyMeasure = (typeof BODY_MEASURES)[number];

/** Each measure's stored field: whole grams for the weight, whole millimetres for lengths (D1). */
export const MEASURE_FIELDS = {
  weight: "weightG",
  waist: "waistMm",
  chest: "chestMm",
  hips: "hipsMm",
  arm: "armMm",
  thigh: "thighMm",
} as const satisfies Record<BodyMeasure, string>;

export type MeasureField = (typeof MEASURE_FIELDS)[BodyMeasure];

/** One local day's values (S3, D2); absent fields were not measured. Never without a value. */
export type BodyEntry = { date: string } & Partial<Record<MeasureField, number>>;

export function measureValue(entry: BodyEntry, measure: BodyMeasure): number | undefined {
  return entry[MEASURE_FIELDS[measure]];
}

/** Newest day first; "YYYY-MM-DD" sorts as text. */
export function newestFirst(a: BodyEntry, b: BodyEntry): number {
  return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
}

/** The entry id of a moment: its local day as "YYYY-MM-DD", whatever the clock changes (D2). */
export function bodyDayId(date: Date): string {
  return dayKey(date.getTime());
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Whether `date` is "YYYY-MM-DD" naming a day that exists, so no 30 February. */
export function isRealDay(date: string): boolean {
  const match = DAY.exec(date);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1) return false;
  const lengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= (lengths[month - 1] ?? 0);
}

/** The local midnight starting a real "YYYY-MM-DD" day. */
export function dayTime(date: string): number {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const time = new Date(year, month - 1, day);
  time.setFullYear(year);
  return time.getTime();
}

export type DayError = "invalid" | "future";

/** A day the user may pick (S4, D2): real, and today or before in local time at `now`. */
export function validateDay(date: string, now: number): DayError | null {
  if (!isRealDay(date)) return "invalid";
  return date > dayKey(now) ? "future" : null;
}

/** The form's text per measure, in the preferred units; a missing or empty one is absent. */
export type BodyInputs = Partial<Record<BodyMeasure, string>>;

export interface EntryInputError {
  date?: DayError;
  fields: Partial<Record<BodyMeasure, MeasureInputError>>;
  /** Every field empty: an entry needs at least one value (D1). */
  empty: boolean;
}

export type EntryInputResult =
  | { ok: true; entry: BodyEntry }
  | { ok: false; error: EntryInputError };

/** The entry the form describes, or every problem with it at once (S1-S4, D1, D2). */
export function parseEntryInput(
  date: string,
  inputs: BodyInputs,
  units: UnitSystem,
  now: number,
): EntryInputResult {
  const entry: BodyEntry = { date };
  const fields: EntryInputError["fields"] = {};
  let values = 0;
  for (const measure of BODY_MEASURES) {
    const parsed = parseMeasureInput(measure, inputs[measure] ?? "", units);
    if (!parsed.ok) fields[measure] = parsed.error;
    else if (parsed.value !== null) {
      entry[MEASURE_FIELDS[measure]] = parsed.value;
      values++;
    }
  }
  const dayError = validateDay(date, now);
  const empty = values === 0 && Object.keys(fields).length === 0;
  if (dayError === null && Object.keys(fields).length === 0 && !empty) return { ok: true, entry };
  const error: EntryInputError = { fields, empty };
  if (dayError !== null) error.date = dayError;
  return { ok: false, error };
}

/**
 * A stored document as an entry, field by field: unknown or invalid fields are dropped, and the
 * whole entry when its date is not a real day or no value is left. A future day is kept, since
 * another time zone may have saved it.
 */
export function parseStoredBodyEntry(data: unknown): BodyEntry | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const stored = data as Record<string, unknown>;
  const { date } = stored;
  if (typeof date !== "string" || !isRealDay(date)) return null;
  const entry: BodyEntry = { date };
  let values = 0;
  for (const measure of BODY_MEASURES) {
    const field = MEASURE_FIELDS[measure];
    const value = stored[field];
    if (isCanonicalValue(measure, value)) {
      entry[field] = value;
      values++;
    }
  }
  return values === 0 ? null : entry;
}

export const INVALID_BODY_ENTRY =
  "A body entry needs a real YYYY-MM-DD date and at least one valid value";

/** The entry as stored: its own valid fields only; throws when it has no real date or valid value. */
export function storableBodyEntry(entry: BodyEntry): BodyEntry {
  const stored = parseStoredBodyEntry(entry);
  if (stored === null) throw new Error(INVALID_BODY_ENTRY);
  return stored;
}
