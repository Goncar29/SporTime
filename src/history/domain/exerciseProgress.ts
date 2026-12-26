import type { WeightUnit } from "../../routines/domain/routine";
import type { HistoryEntry } from "./historyEntry";
import { convert, inUnit, toTenth, weightProgress } from "./progress";
import { exerciseRecords, historySets, isHeavier, recordsOf, type WeightRecord } from "./records";
import type { LoggedSet } from "./routineSession";

/** What the Progress chart can show of an exercise (progress-over-time S2), the first by default. */
export const PROGRESS_MEASURES = ["weight", "oneRepMax", "volume"] as const;
export type ProgressMeasure = (typeof PROGRESS_MEASURES)[number];

export interface ExerciseProgress {
  /** The one the weight is charted in, whatever the measure (D4). */
  unit: WeightUnit;
  /** One per session that has what the measure needs (D5), oldest first. */
  points: { finishedAt: number; value: number }[];
}

/**
 * Weight × reps of every set that has both, warm-ups too (S3, D3), rounding only the total;
 * undefined when no set has both.
 */
function volumeOf(sets: readonly LoggedSet[], unit: WeightUnit): number | undefined {
  const volumes = sets.flatMap(({ reps, weight, weightUnit }) =>
    reps === undefined || weight === undefined
      ? []
      : [inUnit(weight, weightUnit ?? "kg", unit) * reps],
  );
  return volumes.length === 0 ? undefined : toTenth(volumes.reduce((sum, volume) => sum + volume));
}

/**
 * The best estimated 1RM of a session's sets, by the rules of the records (D2); undefined when no
 * set has reps and a weight above 0. The records take weights this close in kg and lb as the same
 * one, which rounding could still write 0.1 apart: a session that equals the record is written as
 * the record, so no point ever goes over it.
 */
function oneRepMaxOf(
  sets: readonly LoggedSet[],
  unit: WeightUnit,
  record: WeightRecord | undefined,
): number | undefined {
  const best = recordsOf(sets).oneRepMax;
  if (best === undefined) return undefined;
  const shown = record === undefined || isHeavier(record, best) ? best : record;
  return convert(shown.weight, shown.unit, unit);
}

/** How a measure of an exercise evolved, only from routine sessions (progress-over-time S1, S2). */
export function exerciseProgress(
  entries: readonly HistoryEntry[],
  name: string,
  measure: ProgressMeasure,
): ExerciseProgress {
  const { unit, points } = weightProgress(entries, name);
  if (measure === "weight") {
    return {
      unit,
      points: points.map(({ finishedAt, weight }) => ({ finishedAt, value: weight })),
    };
  }
  const record = exerciseRecords(entries, name).oneRepMax;
  return {
    unit,
    points: entries
      .flatMap((entry) => {
        const sets = historySets([entry], name);
        const value = measure === "volume" ? volumeOf(sets, unit) : oneRepMaxOf(sets, unit, record);
        return value === undefined ? [] : [{ finishedAt: entry.finishedAt, value }];
      })
      .sort((a, b) => a.finishedAt - b.finishedAt),
  };
}
