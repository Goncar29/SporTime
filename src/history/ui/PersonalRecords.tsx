import { useId } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { HistoryEntry } from "../domain/historyEntry";
import { allRecords, type WeightRecord } from "../domain/records";
import styles from "./PersonalRecords.module.css";

interface PersonalRecordsProps {
  /** The loaded history, newest first. */
  entries: readonly HistoryEntry[];
  /**
   * How many sessions were loaded when the history holds more, which the records say they come
   * from (S1); none when every session was loaded.
   */
  fromLast?: number | undefined;
}

/** Each exercise's personal records from the loaded history (personal records T3, S1, S4). */
export function PersonalRecords({ entries, fromLast }: PersonalRecordsProps) {
  const { t, language } = useI18n();
  const id = useId();
  const exercises = allRecords(entries);
  if (exercises.length === 0) return null;

  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1, useGrouping: false });
  const weight = ({ weight, unit }: WeightRecord) => `${number.format(weight)} ${unit}`;

  return (
    <section className={styles.section} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={styles.title}>
        {t.personalRecords}
      </h2>
      <ul className={styles.list}>
        {exercises.map(({ name, records }) => (
          <li key={name} className={styles.item}>
            <bdi className={styles.name}>{name}</bdi>
            <span className={styles.records}>
              {[
                records.heaviest &&
                  t.beatenRecord(t.recordKinds.heaviest, weight(records.heaviest)),
                records.oneRepMax &&
                  t.beatenRecord(t.recordKinds.oneRepMax, weight(records.oneRepMax)),
                records.mostReps !== undefined &&
                  t.beatenRecord(t.recordKinds.mostReps, number.format(records.mostReps)),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
      {fromLast !== undefined && <p className={styles.window}>{t.progressWindow(fromLast)}</p>}
    </section>
  );
}
