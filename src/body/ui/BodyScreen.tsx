import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import accountStyles from "../../account/ui/AccountScreens.module.css";
import { HelpButton, helpButtonClass } from "../../help/ui/HelpButton";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import fieldStyles from "../../shared/ui/Field.module.css";
import { LineChart } from "../../shared/ui/LineChart";
import { reportStoreFailure, storeFailureMessage } from "../../shared/ui/storeFailure";
import { useLiveList } from "../../shared/ui/useLiveList";
import type { BodyLog, BodyUnitsStore } from "../application/ports";
import {
  BODY_MEASURES,
  MEASURE_FIELDS,
  bodyDayId,
  dayTime,
  measureValue,
  parseEntryInput,
  type BodyEntry,
  type BodyInputs,
  type BodyMeasure,
  type EntryInputError,
} from "../domain/bodyEntry";
import { CHART_RANGES, chartPoints, type ChartRange } from "../domain/chart";
import {
  canonicalRange,
  displayValue,
  formatInput,
  parseBodyUnits,
  parseMeasureInput,
  unitOf,
  type UnitSystem,
} from "../domain/units";
import styles from "./BodyScreen.module.css";

type Texts = Record<BodyMeasure, string>;

/**
 * What a field showed when it was filled from a stored value (an edited entry, or a unit switch):
 * while its text is still that, the stored value is kept as it is, never read back from the
 * rounded text (L4: 100 mm shows as "3,9 in", which would read as 99 mm).
 */
type Kept = Partial<Record<BodyMeasure, { text: string; value: number }>>;

interface Form {
  date: string;
  texts: Texts;
  kept: Kept;
  /** The day of the listed entry loaded into the form, if one was. */
  editing: string | null;
}

const emptyTexts = (): Texts =>
  Object.fromEntries(BODY_MEASURES.map((measure) => [measure, ""])) as Texts;

const blankForm = (now: number): Form => ({
  date: bodyDayId(new Date(now)),
  texts: emptyTexts(),
  kept: {},
  editing: null,
});

interface BodyScreenProps {
  log: BodyLog;
  /** Where kg/cm or lb/in is kept on this device (D3); without it, metric and not kept. */
  unitsStore?: BodyUnitsStore | undefined;
  /** The moment that decides today, the default and latest day (S4). */
  now: () => number;
  onBack: () => void;
}

/**
 * Body weight and measurements over time (body log T3, S1-S7, D1-D6), opened from Profile: the
 * chart of one measure, the form for a day, and the entries, which can be edited and deleted.
 * Saves are not awaited, so it works offline through the log's own queue: the day is saved on
 * the device at once, which the status says; if the save then fails, the status is withdrawn and
 * the typed values come back (T4b).
 */
export function BodyScreen({ log, unitsStore, now, onBack }: BodyScreenProps) {
  const { t, language } = useI18n();
  const id = useId();
  const decimal = language === "es" ? "," : ".";
  const [units, setUnits] = useState<UnitSystem>(() => parseBodyUnits(unitsStore?.get() ?? null));
  const list = useLiveList(log.subscribe, "Loading the body log");
  const [form, setForm] = useState<Form>(() => blankForm(now()));
  const [errors, setErrors] = useState<EntryInputError | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [chosen, setChosen] = useState<BodyMeasure | null>(null);
  const [range, setRange] = useState<ChartRange>("all");
  /** Days saved on an earlier visit that the server refused, newest first (T5c). */
  const [refused, setRefused] = useState<string[]>([]);
  const dateRef = useRef<HTMLInputElement>(null);
  /** The latest save's number, so only its own failure withdraws the status it set. */
  const saves = useRef(0);

  useEffect(() => log.subscribeRefused(setRefused), [log]);

  const time = now();
  const today = bodyDayId(new Date(time));
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1, useGrouping: false });
  const longDay = new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const shortDay = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const formatDay = (date: string) => longDay.format(dayTime(date));
  const shown = (measure: BodyMeasure, value: number) =>
    `${number.format(value)} ${unitOf(measure, units)}`;
  const stored = (measure: BodyMeasure, canonical: number) =>
    shown(measure, displayValue(measure, canonical, units));

  /** The lowest and highest values accepted in the preferred unit, as written in the form. */
  const rangeText = (measure: BodyMeasure) => {
    const { min, max } = canonicalRange(measure);
    const accepted = (value: number) => parseMeasureInput(measure, value.toFixed(1), units).ok;
    let low = displayValue(measure, min, units);
    if (!accepted(low)) low = Math.round(low * 10 + 1) / 10;
    let high = displayValue(measure, max, units);
    if (!accepted(high)) high = Math.round(high * 10 - 1) / 10;
    return t.bodyOutOfRange(shown(measure, low), shown(measure, high));
  };

  const fillFrom = (values: Partial<Record<BodyMeasure, number>>, system: UnitSystem) => {
    const texts = emptyTexts();
    const kept: Kept = {};
    for (const measure of BODY_MEASURES) {
      const value = values[measure];
      if (value === undefined) continue;
      const text = formatInput(measure, value, system, decimal);
      texts[measure] = text;
      kept[measure] = { text, value };
    }
    return { texts, kept };
  };

  const switchUnits = (next: UnitSystem) => {
    if (next === units) return;
    // What can be read is carried over in the new units; what cannot stays as written.
    const values: Partial<Record<BodyMeasure, number>> = {};
    for (const measure of BODY_MEASURES) {
      const kept = form.kept[measure];
      const text = form.texts[measure];
      if (kept && kept.text === text) values[measure] = kept.value;
      else {
        const parsed = parseMeasureInput(measure, text, units);
        if (parsed.ok && parsed.value !== null) values[measure] = parsed.value;
      }
    }
    const filled = fillFrom(values, next);
    const texts = { ...form.texts, ...filled.texts };
    for (const measure of BODY_MEASURES) {
      if (values[measure] === undefined) texts[measure] = form.texts[measure];
    }
    setForm({ ...form, texts, kept: filled.kept });
    setUnits(next);
    unitsStore?.set(next);
    setErrors(null);
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const at = now();
    const inputs: BodyInputs = {};
    const kept: Partial<BodyEntry> = {};
    for (const measure of BODY_MEASURES) {
      const previous = form.kept[measure];
      if (previous && previous.text === form.texts[measure]) {
        kept[MEASURE_FIELDS[measure]] = previous.value;
      } else inputs[measure] = form.texts[measure];
    }
    const keeps = Object.keys(kept).length > 0;
    const result = parseEntryInput(form.date, inputs, units, at);
    let entry: BodyEntry;
    if (result.ok) entry = { ...result.entry, ...kept };
    else {
      const { date, fields } = result.error;
      if (!keeps || date !== undefined || Object.keys(fields).length > 0) {
        setErrors({ ...result.error, empty: result.error.empty && !keeps });
        setStatus(null);
        return;
      }
      // Only fields left as they were: the entry is what they hold.
      entry = { date: form.date, ...kept };
    }
    const replaced = list.items?.some(({ date }) => date === entry.date) ?? false;
    setErrors(null);
    setFailure(null);
    // Saved again, a day refused before is no longer missing.
    if (refused.includes(entry.date)) log.dismissRefused(entry.date);
    const day = formatDay(entry.date);
    const said = replaced ? t.bodyReplaced(day) : t.bodySaved(day);
    const typed = form;
    const blank = blankForm(at);
    const save = ++saves.current;
    setStatus(said);
    setForm(blank);
    // Not awaited: the server never answers offline, and the write is already queued.
    log.save(entry).catch((error: unknown) => {
      const kind = reportStoreFailure("Saving a body entry", error);
      setFailure(storeFailureMessage(t, kind, t.bodySaveFailed));
      // Not saved after all: withdraw what this save said, and give back what was typed unless
      // the form has been used since.
      if (saves.current === save) setStatus((current) => (current === said ? null : current));
      setForm((current) => (current === blank ? typed : current));
    });
  };

  const edit = (entry: BodyEntry) => {
    const values: Partial<Record<BodyMeasure, number>> = {};
    for (const measure of BODY_MEASURES) {
      const value = measureValue(entry, measure);
      if (value !== undefined) values[measure] = value;
    }
    setForm({ date: entry.date, ...fillFrom(values, units), editing: entry.date });
    setErrors(null);
    setStatus(null);
    dateRef.current?.focus();
  };

  const remove = (date: string) => {
    setDeleting(null);
    setFailure(null);
    setStatus(null);
    if (form.editing === date) setForm(blankForm(now()));
    log.remove(date).catch((error: unknown) => {
      const kind = reportStoreFailure("Deleting a body entry", error);
      setFailure(storeFailureMessage(t, kind, t.bodyRemoveFailed));
    });
  };

  const items = list.items ?? [];
  const measured = BODY_MEASURES.filter((measure) =>
    items.some((entry) => measureValue(entry, measure) !== undefined),
  );
  const measure = chosen !== null && measured.includes(chosen) ? chosen : measured[0];
  const points = measure === undefined ? [] : chartPoints(items, measure, units, range, time);
  const first = points[0];
  const last = points.at(-1);

  const dateError = errors?.date;
  const editing = form.editing !== null && form.editing === form.date ? form.editing : null;

  return (
    <main className={accountStyles.page}>
      <header className={accountStyles.header}>
        <div className={helpButtonClass.titleGroup}>
          <h1 className={accountStyles.title}>{t.myBody}</h1>
          <HelpButton topic="body" />
        </div>
        <button className={accountStyles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>

      <div className={styles.choices} role="group" aria-label={t.bodyUnits}>
        {(["metric", "imperial"] as const).map((option) => (
          <button
            key={option}
            type="button"
            className={styles.choice}
            aria-pressed={units === option}
            onClick={() => {
              switchUnits(option);
            }}
          >
            {t.bodyUnitOptions[option]}
          </button>
        ))}
      </div>

      {list.failed && (
        <div className={styles.failed}>
          <p className={accountStyles.error} role="alert">
            {storeFailureMessage(t, list.failure ?? "unknown", t.bodyLoadFailed)}
          </p>
          <button type="button" className={accountStyles.back} onClick={list.retry}>
            {t.tryAgain}
          </button>
        </div>
      )}
      {refused.map((date) => {
        const day = formatDay(date);
        return (
          <div key={date} className={styles.failed}>
            <p className={accountStyles.error} role="alert">
              {t.bodyRefused(day)}
            </p>
            <button
              type="button"
              className={accountStyles.back}
              aria-label={t.dismissBodyRefused(day)}
              onClick={() => {
                log.dismissRefused(date);
              }}
            >
              {t.bodyRefusedDismiss}
            </button>
          </div>
        );
      })}
      {!list.failed && list.items === null && <p className={styles.note}>{t.loading}</p>}
      {list.items !== null && list.items.length === 0 && (
        <p className={styles.note}>{t.bodyEmpty}</p>
      )}

      {measure !== undefined && (
        <section className={styles.panel} aria-labelledby={`${id}-chart`}>
          <h2 id={`${id}-chart`} className={styles.heading}>
            {t.bodyChart}
          </h2>
          <label className={fieldStyles.field}>
            <span className={fieldStyles.label}>{t.bodyMeasure}</span>
            <select
              className={fieldStyles.input}
              value={measure}
              onChange={(event) => {
                setChosen(event.target.value as BodyMeasure);
              }}
            >
              {measured.map((option) => (
                <option key={option} value={option}>
                  {t.bodyMeasures[option]}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.choices} role="group" aria-label={t.bodyPeriod}>
            {CHART_RANGES.map((option) => (
              <button
                key={option}
                type="button"
                className={styles.choice}
                aria-pressed={range === option}
                onClick={() => {
                  setRange(option);
                }}
              >
                {t.bodyRanges[option]}
              </button>
            ))}
          </div>
          {first !== undefined && last !== undefined && points.length > 1 && (
            <>
              <LineChart
                points={points}
                label={t.bodyChartSummary(
                  t.bodyMeasures[measure],
                  shown(measure, first.value),
                  shown(measure, last.value),
                  points.length,
                )}
                format={(value) => shown(measure, value)}
                day={(at) => shortDay.format(at)}
                spacing="time"
              />
              <p className={styles.last}>{t.bodyChartLast(shown(measure, last.value))}</p>
            </>
          )}
          {first !== undefined && points.length === 1 && (
            <p className={styles.note}>
              {t.bodyChartOne(shown(measure, first.value), shortDay.format(first.time))}
            </p>
          )}
          {points.length === 0 && <p className={styles.note}>{t.bodyChartNone}</p>}
        </section>
      )}

      <form className={styles.panel} aria-labelledby={`${id}-form`} noValidate onSubmit={save}>
        <h2 id={`${id}-form`} className={styles.heading}>
          {editing === null ? t.bodyNewEntry : t.bodyEditing(formatDay(editing))}
        </h2>
        <label className={fieldStyles.field}>
          <span className={fieldStyles.label}>{t.bodyDate}</span>
          <input
            ref={dateRef}
            type="date"
            className={fieldStyles.input}
            value={form.date}
            max={today}
            aria-invalid={dateError !== undefined}
            aria-describedby={dateError === undefined ? undefined : `${id}-date-error`}
            onChange={(event) => {
              setForm({ ...form, date: event.target.value });
            }}
          />
        </label>
        {dateError !== undefined && (
          <p id={`${id}-date-error`} className={fieldStyles.fieldError}>
            {dateError === "future" ? t.bodyDateFuture : t.bodyDateInvalid}
          </p>
        )}
        <div className={styles.fields}>
          {BODY_MEASURES.map((option) => {
            const error = errors?.fields[option];
            return (
              <div key={option} className={styles.measure}>
                <label className={fieldStyles.field}>
                  <span className={fieldStyles.label}>
                    {t.bodyField(t.bodyMeasures[option], unitOf(option, units))}
                  </span>
                  <input
                    className={fieldStyles.input}
                    inputMode="decimal"
                    autoComplete="off"
                    value={form.texts[option]}
                    aria-invalid={error !== undefined}
                    aria-describedby={error === undefined ? undefined : `${id}-${option}-error`}
                    onChange={(event) => {
                      setForm({ ...form, texts: { ...form.texts, [option]: event.target.value } });
                    }}
                  />
                </label>
                {error !== undefined && (
                  <p id={`${id}-${option}-error`} className={fieldStyles.fieldError}>
                    {error === "invalid" ? t.bodyInvalidValue : rangeText(option)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {errors?.empty && <p className={fieldStyles.fieldError}>{t.bodyNoValue}</p>}
        <button type="submit" className={styles.save}>
          {t.bodySave}
        </button>
        {status !== null && (
          <p className={styles.status} role="status">
            {status}
          </p>
        )}
      </form>

      {failure !== null && (
        <p className={accountStyles.error} role="alert">
          {failure}
        </p>
      )}

      {items.length > 0 && (
        <section className={styles.section} aria-labelledby={`${id}-entries`}>
          <h2 id={`${id}-entries`} className={styles.heading}>
            {t.bodyEntries}
          </h2>
          <ul className={styles.entries} aria-labelledby={`${id}-entries`}>
            {items.map((entry) => {
              const day = formatDay(entry.date);
              const values = BODY_MEASURES.flatMap((option) => {
                const value = measureValue(entry, option);
                return value === undefined
                  ? []
                  : [`${t.bodyMeasures[option]} ${stored(option, value)}`];
              });
              return (
                <li key={entry.date} className={styles.entry}>
                  <div className={styles.entryText}>
                    <span className={styles.entryDay}>{day}</span>
                    <span className={styles.entryValues}>{values.join(" · ")}</span>
                  </div>
                  <div className={styles.entryActions}>
                    <button
                      type="button"
                      className={styles.action}
                      aria-label={t.editBodyEntry(day)}
                      onClick={() => {
                        edit(entry);
                      }}
                    >
                      {t.edit}
                    </button>
                    <button
                      type="button"
                      className={styles.action}
                      aria-label={t.deleteBodyEntry(day)}
                      onClick={() => {
                        setDeleting(entry.date);
                      }}
                    >
                      {t.confirmDelete}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {deleting !== null && (
        <ConfirmDialog
          title={t.confirmDeleteBodyEntry(formatDay(deleting))}
          onConfirm={() => {
            remove(deleting);
          }}
          onCancel={() => {
            setDeleting(null);
          }}
        />
      )}
    </main>
  );
}
