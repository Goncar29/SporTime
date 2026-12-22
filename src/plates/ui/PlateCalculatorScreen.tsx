import { useId, useMemo, useState } from "react";
import accountStyles from "../../account/ui/AccountScreens.module.css";
import { HelpButton, helpButtonClass } from "../../help/ui/HelpButton";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { WEIGHT_UNITS, parseWeightInput, type WeightUnit } from "../../routines/domain/routine";
import fieldStyles from "../../shared/ui/Field.module.css";
import type { PlateSettingsStore } from "../application/ports";
import { BARS, STANDARD_PLATES, solvePlates } from "../domain/plates";
import { parsePlateSettings, togglePlate, type PlateSettings } from "../domain/plateSettings";
import styles from "./PlateCalculator.module.css";
import { PlateLoadResult } from "./PlateLoadResult";
import { plateNumberFormat } from "./plateFormat";

interface PlateCalculatorScreenProps {
  /** Where the bar and the marked plates are kept on this device (D3). */
  store: PlateSettingsStore;
  onBack: () => void;
}

/** Which plates go on each side for a total weight (S1-S4, S8, D4), opened from Profile. */
export function PlateCalculatorScreen({ store, onBack }: PlateCalculatorScreenProps) {
  const { t, language } = useI18n();
  const format = plateNumberFormat(language);
  const id = useId();
  const [settings, setSettings] = useState(() => parsePlateSettings(store.get()));
  const [unit, setUnit] = useState<WeightUnit>("kg");
  const [text, setText] = useState("");
  const target = parseWeightInput(text);
  const { bar, plates } = settings[unit];
  const result = useMemo(
    () => (typeof target === "number" ? solvePlates({ target, bar, plates }) : null),
    [target, bar, plates],
  );

  const change = (next: PlateSettings) => {
    setSettings(next);
    store.set(next);
  };
  const onlyOne = plates.length === 1;

  return (
    <main className={accountStyles.page}>
      <header className={accountStyles.header}>
        <div className={helpButtonClass.titleGroup}>
          <h1 className={accountStyles.title}>{t.plateCalculator}</h1>
          <HelpButton topic="plates" />
        </div>
        <button className={accountStyles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>

      <div className={styles.units} role="group" aria-label={t.weightUnit}>
        {WEIGHT_UNITS.map((option) => (
          <button
            key={option}
            type="button"
            className={styles.unit}
            aria-pressed={unit === option}
            onClick={() => {
              setUnit(option);
            }}
          >
            {option}
          </button>
        ))}
      </div>

      <label className={fieldStyles.field}>
        <span className={fieldStyles.label}>{t.plateTarget}</span>
        <input
          className={fieldStyles.input}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={target === null}
          aria-describedby={target === null ? `${id}-target` : undefined}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </label>
      {target === null && (
        <p id={`${id}-target`} className={fieldStyles.fieldError}>
          {t.invalidWeight}
        </p>
      )}

      <div aria-live="polite">{result && <PlateLoadResult result={result} unit={unit} />}</div>

      <fieldset className={styles.group}>
        <legend className={accountStyles.heading}>{t.plateBar}</legend>
        <div className={styles.choices}>
          {BARS[unit].map((option) => (
            <label key={option} className={styles.choice}>
              <input
                type="radio"
                name={`${id}-bar`}
                className={styles.mark}
                checked={bar === option}
                onChange={() => {
                  change({ ...settings, [unit]: { ...settings[unit], bar: option } });
                }}
              />
              {format.weight(option, unit)}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={accountStyles.heading}>{t.plateOptions}</legend>
        <div className={styles.choices}>
          {STANDARD_PLATES[unit].map((plate) => {
            const marked = plates.includes(plate);
            return (
              <label key={plate} className={styles.choice}>
                <input
                  type="checkbox"
                  className={styles.mark}
                  checked={marked}
                  disabled={marked && onlyOne}
                  onChange={() => {
                    const next = togglePlate(settings, unit, plate);
                    if (next !== settings) change(next);
                  }}
                />
                {format.weight(plate, unit)}
              </label>
            );
          })}
        </div>
        {onlyOne && <p className={styles.note}>{t.lastPlateNote}</p>}
      </fieldset>
    </main>
  );
}
