import { useId, useState } from "react";
import { isolate } from "../../i18n/messages/isolate";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { LineChart } from "../../shared/ui/LineChart";
import { ViewSwitch } from "../../shared/ui/ViewSwitch";
import {
  PROGRESS_MEASURES,
  exerciseProgress,
  type ProgressMeasure,
} from "../domain/exerciseProgress";
import type { HistoryEntry } from "../domain/historyEntry";
import { trainedExercises } from "../domain/progress";
import styles from "./ProgressChart.module.css";

interface ProgressChartProps {
  /** The loaded history, newest first. */
  entries: readonly HistoryEntry[];
  /**
   * How many sessions were loaded when the history holds more, which the chart says it comes
   * from (T13, S15); none when every session was loaded.
   */
  fromLast?: number | undefined;
}

/**
 * How the weight of an exercise evolved, from routine sessions only (T4, S4, S6), or its estimated
 * 1RM or its volume (progress-over-time S2). The measure chosen stays while the exercise changes.
 */
export function ProgressChart({ entries, fromLast }: ProgressChartProps) {
  const { t, language } = useI18n();
  const id = useId();
  const exercises = trainedExercises(entries);
  const [chosen, setChosen] = useState<string | null>(null);
  const [measure, setMeasure] = useState<ProgressMeasure>("weight");
  if (exercises.length === 0) return null;

  const name = chosen !== null && exercises.includes(chosen) ? chosen : exercises[0]!;
  const { unit, points } = exerciseProgress(entries, name, measure);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1, useGrouping: false });
  const written = (value: number) => `${number.format(value)} ${unit}`;
  const dayFormat = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const day = (finishedAt: number) => dayFormat.format(finishedAt);
  // Without points nothing is charted, rather than a chart of NaN and -Infinity (JD-A-005): every
  // listed exercise has one for its weight, but may have none for the other measures, which say why.
  // A single session is said, not charted: a lone dot shows no progress.
  const charted = points.length > 1;
  const only = points.length === 1 ? points[0] : undefined;
  const first = points[0]?.value ?? 0;
  const last = points.at(-1)?.value ?? 0;
  const isolated = isolate(name);
  const subject = measure === "weight" ? isolated : t.progressCharted[measure](isolated);

  return (
    <section className={styles.section} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={styles.title}>
        {t.progress}
      </h2>
      <div className={styles.field}>
        <label className={styles.label} htmlFor={`${id}-exercise`}>
          {t.progressExercise}
        </label>
        <select
          id={`${id}-exercise`}
          className={styles.select}
          value={name}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
        >
          {exercises.map((exercise) => (
            <option key={exercise} value={exercise}>
              {exercise}
            </option>
          ))}
        </select>
      </div>
      <ViewSwitch
        label={t.chartView}
        views={PROGRESS_MEASURES}
        names={t.progressMeasures}
        shown={measure}
        onShow={setMeasure}
      />
      {charted && (
        <LineChart
          points={points.map(({ value, finishedAt: time }) => ({ value, time }))}
          label={t.progressSummary(subject, written(first), written(last), points.length)}
          format={written}
          day={day}
          spacing="index"
        />
      )}
      {charted && <p className={styles.last}>{t.lastWeight(written(last))}</p>}
      {only !== undefined && (
        <p className={styles.first}>
          {measure === "weight"
            ? t.firstRecord(written(only.value), day(only.finishedAt))
            : t.onlyMeasured(
                t.progressMeasures[measure],
                written(only.value),
                day(only.finishedAt),
              )}
        </p>
      )}
      {points.length === 0 && measure !== "weight" && (
        <p className={styles.first}>{t.progressMissing[measure]}</p>
      )}
      {fromLast !== undefined && <p className={styles.window}>{t.progressWindow(fromLast)}</p>}
    </section>
  );
}
