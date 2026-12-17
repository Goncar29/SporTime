import {
  BODY_MEASURES,
  MEASURE_FIELDS,
  newestFirst as newestDayFirst,
  type BodyEntry,
  type BodyMeasure,
} from "../../body/domain/bodyEntry";
import {
  formatInput,
  metricValue,
  unitOf,
  type DisplayUnit,
  type UnitSystem,
} from "../../body/domain/units";
import type { Language } from "../../i18n/domain/language";
import type { WorkoutMode } from "../../workouts/domain/workout";
import { isRoutineSession, type HistoryEntry } from "./historyEntry";

/** The CSV columns, in order (D2). */
export const EXPORT_COLUMNS = [
  "date",
  "type",
  "name",
  "exercise",
  "set",
  "reps",
  "weight",
  "unit",
  "duration",
] as const;

export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

/** App text for the CSV, in the app's language (S6); the caller takes it from i18n. */
export interface ExportLabels {
  columns: Record<ExportColumn, string>;
  /** The type column's word for a routine session. */
  routine: string;
  /** The type column's word for a timer session. */
  timer: string;
  /** A timer session's name: its mode's label. */
  mode: (mode: WorkoutMode) => string;
}

export type ExportExtension = "csv" | "json";

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

function localDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The local date and time with the offset of that instant, like `2026-12-09T18:30:00-03:00`.
 * Built from local date parts, so a session keeps its wall-clock time across clock changes.
 */
export function localIsoWithOffset(ms: number, { milliseconds = false } = {}): string {
  const date = new Date(ms);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  const fraction = milliseconds ? `.${pad(date.getMilliseconds(), 3)}` : "";
  const offset = -date.getTimezoneOffset();
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  return `${localDay(date)}T${time}${fraction}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Newest session first, without touching the caller's list (D2, D3). */
function newestFirst(entries: readonly HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((a, b) => b.finishedAt - a.finishedAt);
}

/** Text a spreadsheet would run as a formula gets an apostrophe in front (D1). */
function guardFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/**
 * RFC 4180 quoting. `;` counts too, so an app that guesses `;` as the separator still keeps
 * the field whole. A Spanish decimal comma passes through it and comes out quoted (`"62,5"`).
 */
function quote(field: string): string {
  return /[;,"\r\n]/.test(field) ? `"${field.replaceAll('"', '""')}"` : field;
}

/**
 * The history as CSV for spreadsheets (S1, S3, D1, D2): one row per set, newest session first,
 * headers and words in the app's language. Columns are split by `,` in both languages, since
 * Google Sheets and most apps only split on commas; Spanish keeps its decimal comma, quoted.
 */
export function buildHistoryCsv(
  entries: readonly HistoryEntry[],
  language: Language,
  labels: ExportLabels,
): string {
  // Returns a finished CSV field, already quoted when it holds the Spanish decimal comma.
  const weightField = (value: number) =>
    quote(language === "es" ? String(value).replace(".", ",") : String(value));
  const lines = [EXPORT_COLUMNS.map((column) => quote(labels.columns[column]))];

  for (const entry of newestFirst(entries)) {
    const date = localIsoWithOffset(entry.finishedAt);
    const duration = String(Math.round(entry.activeMs / 1000));
    if (!isRoutineSession(entry)) {
      lines.push(
        [date, labels.timer, labels.mode(entry.config.mode), "", "", "", "", "", duration].map(
          quote,
        ),
      );
      continue;
    }
    const routine = quote(guardFormula(entry.routine));
    for (const exercise of entry.exercises) {
      const name = quote(guardFormula(exercise.name ?? ""));
      const sets = exercise.sets.length > 0 ? exercise.sets : [null];
      sets.forEach((set, index) => {
        const weight = set?.weight;
        lines.push([
          date,
          quote(labels.routine),
          routine,
          name,
          set ? String(index + 1) : "",
          set?.reps === undefined ? "" : String(set.reps),
          weight === undefined ? "" : weightField(weight),
          weight === undefined ? "" : (set?.weightUnit ?? "kg"),
          duration,
        ]);
      });
    }
  }

  return csvText(lines);
}

/** A BOM, then the records with `,` between fields and CRLF after each (D1). */
function csvText(lines: readonly string[][]): string {
  return `\uFEFF${lines.map((fields) => fields.join(",")).join("\r\n")}\r\n`;
}

/** Each measure's value in kg or cm, next to the stored one in the JSON (body log D7). */
const METRIC_FIELDS = {
  weight: "weightKg",
  waist: "waistCm",
  chest: "chestCm",
  hips: "hipsCm",
  arm: "armCm",
  thigh: "thighCm",
} as const satisfies Record<BodyMeasure, string>;

/**
 * A body entry for the JSON (body log S9, D7): its date, then each value it has, canonical
 * (grams, millimetres) and in kg or cm, exactly.
 */
function bodyJsonEntry(entry: BodyEntry): Record<string, string | number> {
  const result: Record<string, string | number> = { date: entry.date };
  for (const measure of BODY_MEASURES) {
    const value = entry[MEASURE_FIELDS[measure]];
    if (value === undefined) continue;
    result[MEASURE_FIELDS[measure]] = value;
    result[METRIC_FIELDS[measure]] = metricValue(measure, value);
  }
  return result;
}

/**
 * The history as JSON (S1, D3): every session newest first, with its full data. Times carry
 * the local offset and milliseconds; `finishedAtMs` keeps the exact instant. Version 2 adds the
 * body log, newest day first (body log S9, D7); without one, `body` is empty. A routine session
 * that was edited also has `editedAt` and `editedAtMs`, written like `finishedAt`.
 */
export function buildHistoryJson(
  entries: readonly HistoryEntry[],
  exportedAt: number,
  body: readonly BodyEntry[] = [],
): string {
  const sessions = newestFirst(entries).map((entry) => {
    const common = {
      id: entry.id,
      type: isRoutineSession(entry) ? "routine" : "timer",
      finishedAt: localIsoWithOffset(entry.finishedAt, { milliseconds: true }),
      finishedAtMs: entry.finishedAt,
      activeMs: entry.activeMs,
    };
    if (isRoutineSession(entry)) {
      const routine = { ...common, routine: entry.routine, exercises: entry.exercises };
      // When it was last edited (history-session-edit D4), only for a session that was.
      return entry.editedAt === undefined
        ? routine
        : {
            ...routine,
            editedAt: localIsoWithOffset(entry.editedAt, { milliseconds: true }),
            editedAtMs: entry.editedAt,
          };
    }
    return { ...common, marks: entry.marks, config: entry.config };
  });
  return JSON.stringify(
    {
      app: "SporTime",
      version: 2,
      exportedAt: localIsoWithOffset(exportedAt, { milliseconds: true }),
      sessions,
      body: [...body].sort(newestDayFirst).map(bodyJsonEntry),
    },
    null,
    2,
  );
}

/** `sportime-YYYY-MM-DD.csv` or `.json`, after the local date of the export (D4). */
export function exportFileName(date: Date, extension: ExportExtension): string {
  return `sportime-${localDay(date)}.${extension}`;
}

/** App text for the body CSV, in the app's language (body log D7). */
export interface BodyCsvLabels {
  /** The date column's header. */
  date: string;
  /** A measure column's header, with its unit, like "Peso (kg)". */
  measure: (measure: BodyMeasure, unit: DisplayUnit) => string;
}

/**
 * The body log as CSV (body log S9, D7), with the history CSV's rules (D1): one row per day,
 * newest first, the date and then a column per measure in the preferred units with one
 * decimal, empty when not measured. A column per measure lets a spreadsheet chart or sort a
 * measure as soon as it opens, with no pivot table; each column holds one unit, in its header.
 */
export function buildBodyCsv(
  entries: readonly BodyEntry[],
  language: Language,
  units: UnitSystem,
  labels: BodyCsvLabels,
): string {
  const decimal = language === "es" ? "," : ".";
  const lines = [
    [
      quote(labels.date),
      ...BODY_MEASURES.map((measure) => quote(labels.measure(measure, unitOf(measure, units)))),
    ],
  ];
  for (const entry of [...entries].sort(newestDayFirst)) {
    lines.push([
      entry.date,
      ...BODY_MEASURES.map((measure) => {
        const value = entry[MEASURE_FIELDS[measure]];
        return value === undefined ? "" : quote(formatInput(measure, value, units, decimal));
      }),
    ]);
  }
  return csvText(lines);
}

/** `sportime-cuerpo-YYYY-MM-DD.csv` in Spanish, `sportime-body-…` in English (body log D7). */
export function bodyExportFileName(date: Date, language: Language): string {
  return `sportime-${language === "es" ? "cuerpo" : "body"}-${localDay(date)}.csv`;
}
