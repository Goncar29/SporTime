import { useId, useState } from "react";
import { isolate } from "../../i18n/messages/isolate";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { LineChart } from "../../shared/ui/LineChart";
import type { HistoryEntry } from "../domain/historyEntry";
import { trainedExercises, weightProgress } from "../domain/progress";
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

/** How the weight of an exercise evolved, from routine sessions only (T4, S4, S6). */
export function ProgressChart({ entries, fromLast }: ProgressChartProps) {
  const { t, language } = useI18n();
  const id = useId();
  const exercises = trainedExercises(entries);
  const [chosen, setChosen] = useState<string | null>(null);
  if (exercises.length === 0) return null;

  const name = chosen !== null && exercises.includes(chosen) ? chosen : exercises[0]!;
  const { unit, points } = weightProgress(entries, name);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1, useGrouping: false });
  const weight = (value: number) => `${number.format(value)} ${unit}`;
  const dayFormat = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const day = (finishedAt: number) => dayFormat.format(finishedAt);
  const weights = points.map((point) => point.weight);
  // Without points (never expected: every listed exercise has one), nothing is charted rather
  // than a chart of NaN and -Infinity (JD-A-005).
  // A single session is said, not charted: a lone dot shows no progress.
  const charted = weights.length > 1;
  const only = weights.length === 1 ? points[0] : undefined;
  const first = weights[0] ?? 0;
  const last = weights.at(-1) ?? 0;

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
      {charted && (
        <LineChart
          points={points.map(({ weight: value, finishedAt: time }) => ({ value, time }))}
          label={t.progressSummary(isolate(name), weight(first), weight(last), points.length)}
          format={weight}
          day={day}
          spacing="index"
        />
      )}
      {charted && <p className={styles.last}>{t.lastWeight(weight(last))}</p>}
      {only !== undefined && (
        <p className={styles.first}>{t.firstRecord(weight(only.weight), day(only.finishedAt))}</p>
      )}
      {fromLast !== undefined && <p className={styles.window}>{t.progressWindow(fromLast)}</p>}
    </section>
  );
}
