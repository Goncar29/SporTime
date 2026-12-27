import { useId, useState, type FormEvent } from "react";
import { isolate } from "../../../i18n/messages/isolate";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import { WEIGHT_UNITS, type WeightUnit } from "../../../routines/domain/routine";
import fieldStyles from "../../../shared/ui/Field.module.css";
import { Modal, modalClass } from "../../../shared/ui/Modal";
import {
  MAX_WEIGHT_STEP,
  ownWeightStep,
  parseStepInput,
  weightStepFor,
  type StepAmount,
} from "../../domain/weightStep";
import {
  SettingDialog,
  sheetClass,
  UnreadSheet,
  type FocusStart,
} from "../exerciseSettings/SettingSheet";
import type { ExerciseWeightSteps } from "../useWeightSteps";
import { stepFormat } from "./stepFormat";
import { TapShield } from "../../../shared/ui/TapShield";
import styles from "./WeightStepDialog.module.css";

interface WeightStepDialogProps {
  /** The exercise's name, one whose key is not empty: the others cannot be edited (D7). */
  name: string;
  /** The unit of the weight suggested; without it, the one of the user's own step, or kg. */
  unit?: WeightUnit;
  steps: ExerciseWeightSteps;
  onClose: () => void;
}

/**
 * The sheet to edit how much weight an exercise goes up by (next-weight D4, D11), the same from
 * training and from My exercises. It closes as soon as something is saved, which is never waited
 * for: a refusal is told where it was opened.
 */
export function WeightStepDialog({ name, unit, steps, onClose }: WeightStepDialogProps) {
  // Escape is heard by the whole page, so the shell still asks to close while it is blocked.
  const close = () => {
    if (!steps.blocked) onClose();
  };
  return (
    <SettingDialog blocked={steps.blocked}>
      {(start) => (
        <>
          <WeightStepSheet name={name} unit={unit} steps={steps} start={start} onClose={close} />
          <TapShield />
        </>
      )}
    </SettingDialog>
  );
}

/**
 * An amount and its unit. What the user has not touched is what applies now, and follows it while
 * the sheet is open; what was touched stays, and the sheet says when saving would replace a change
 * that arrived meanwhile. Until the steps are read there is nothing to edit, as the default could
 * hide a stored one (muscle-map D12 a, as MuscleSheet).
 */
function WeightStepSheet({
  name,
  unit: given,
  steps,
  start,
  onClose,
}: WeightStepDialogProps & { start: FocusStart }) {
  const { t, language } = useI18n();
  const id = useId();
  /** The amount as typed and the unit as chosen; null until touched. */
  const [typed, setTyped] = useState<string | null>(null);
  const [chosen, setChosen] = useState<WeightUnit | null>(null);
  /** The user's own step when the first of them was touched. */
  const [touchedOver, setTouchedOver] = useState<string | null>(null);
  /** An amount that cannot be saved was tried. */
  const [refused, setRefused] = useState(false);

  const { state, list } = steps;
  const own = ownWeightStep(name, list);
  const unit = chosen ?? given ?? own?.unit ?? "kg";
  const inUse = weightStepFor(name, unit, list);
  const { number, write } = stepFormat(language);
  const text = typed ?? number(inUse.step);
  const step = parseStepInput(text);
  // An empty amount is still to be typed, so it is an error only once it is saved.
  const invalid = step === null && (refused || text.trim() !== "");
  const stored = own === undefined ? "" : `${own.step} ${own.unit}`;
  const changedMeanwhile = touchedOver !== null && touchedOver !== stored;
  /** This device knows of no step of their own, but the server was not asked. */
  const unchecked = state === "cached" && own === undefined;

  if (state === "loading" || state === "failed") {
    return (
      <UnreadSheet
        key={state}
        title={t.weightStepOf(isolate(name))}
        start={start}
        failed={state === "failed"}
        texts={{ loading: t.weightStepsLoading, failed: t.weightStepLoadFailed }}
        leaveLabel={t.cancel}
        onRetry={steps.retry}
        onLeave={onClose}
      />
    );
  }

  const touch = () => {
    setTouchedOver(touchedOver ?? stored);
    setRefused(false);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (step === null) {
      setRefused(true);
      start.ref.current?.focus();
      return;
    }
    const amount: StepAmount = { step, unit };
    steps.save(name, amount);
    onClose();
  };

  return (
    <Modal
      title={t.weightStepOf(isolate(name))}
      description={t.weightStepSheetNote}
      initialFocus={start.ref}
      onClose={onClose}
      className={sheetClass.scroll}
    >
      <form className={sheetClass.sheet} noValidate onSubmit={save}>
        {unchecked && (
          <p id={`${id}-unchecked`} className={sheetClass.notice}>
            {t.weightStepUnchecked}
          </p>
        )}
        <p id={`${id}-in-use`} className={styles.inUse} aria-live="polite">
          {own !== undefined && !inUse.own
            ? t.weightStepOtherUnit(unit, write(inUse), write(own))
            : t.weightStepNow(unit, write(inUse), inUse.own)}
        </p>
        {own !== undefined && (
          <button
            type="button"
            className={`${modalClass.button} ${sheetClass.restore}`}
            onClick={() => {
              steps.restoreDefault(name);
              onClose();
            }}
          >
            {t.useDefaultWeightStep}
          </button>
        )}
        <div className={styles.fields}>
          <label className={`${fieldStyles.field} ${styles.amount}`}>
            <span className={fieldStyles.label}>{t.weightStepAmount}</span>
            <input
              ref={start.set}
              className={fieldStyles.input}
              inputMode="decimal"
              autoComplete="off"
              value={text}
              aria-invalid={invalid}
              aria-describedby={invalid ? `${id}-invalid` : `${id}-in-use`}
              onChange={(event) => {
                setTyped(event.target.value);
                // The amount is in the unit shown: another device's step must not change it.
                setChosen(unit);
                touch();
              }}
            />
          </label>
          <label className={`${fieldStyles.field} ${styles.unit}`}>
            <span className={fieldStyles.label}>{t.weightUnit}</span>
            <select
              className={fieldStyles.input}
              value={unit}
              onChange={(event) => {
                setChosen(event.target.value === "lb" ? "lb" : "kg");
                touch();
              }}
            >
              {WEIGHT_UNITS.map((each) => (
                <option key={each} value={each}>
                  {each}
                </option>
              ))}
            </select>
          </label>
        </div>
        {invalid && (
          // Said aloud when saving was tried, not with every key typed.
          <p
            key={refused ? "refused" : "typed"}
            id={`${id}-invalid`}
            className={fieldStyles.fieldError}
            role={refused ? "alert" : undefined}
          >
            {t.invalidWeightStep(MAX_WEIGHT_STEP)}
          </p>
        )}
        <div className={sheetClass.actions}>
          {changedMeanwhile && (
            <p className={sheetClass.notice} role="alert">
              {t.weightStepChangedMeanwhile}
            </p>
          )}
          <div className={modalClass.actions}>
            <button type="button" className={modalClass.button} onClick={onClose}>
              {t.cancel}
            </button>
            <button
              type="submit"
              className={`${modalClass.button} ${sheetClass.save}`}
              aria-describedby={unchecked ? `${id}-unchecked` : undefined}
            >
              {t.musclesSave}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
