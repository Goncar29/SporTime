import { useId, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { PlateSettingsStore } from "../../plates/application/ports";
import { solvePlates } from "../../plates/domain/plates";
import { parsePlateSettings } from "../../plates/domain/plateSettings";
import { PlateLoadResult } from "../../plates/ui/PlateLoadResult";
import { plateNumberFormat } from "../../plates/ui/plateFormat";
import { parseWeightInput, type WeightUnit } from "../../routines/domain/routine";
import fieldStyles from "../../shared/ui/Field.module.css";
import { Modal, modalClass } from "../../shared/ui/Modal";
import styles from "./PlateDialog.module.css";

interface PlateDialogProps {
  /** Names the set it is for, like "Plates for set 2 of Squat". */
  title: string;
  /** The set's weight as typed, which the target starts with. */
  weight: string;
  /** The set's unit: the bar and plates saved for it are used. */
  unit: WeightUnit;
  /** Where the bar and plates are kept; only read here, they are changed in Profile (D4). */
  store: PlateSettingsStore;
  /** Fills the set with a load's total. */
  onUse: (total: number) => void;
  onCancel: () => void;
}

/**
 * The plates for the set being typed (plate calculator T3, S7, D4). Focus starts in the target
 * field; the Modal shell keeps Tab inside, cancels on Escape or a click on the backdrop (unless
 * the press began inside, like dragging out of the field), and gives focus back to what opened it.
 */
export function PlateDialog({ title, weight, unit, store, onUse, onCancel }: PlateDialogProps) {
  const { t, language } = useI18n();
  const format = plateNumberFormat(language);
  const errorId = useId();
  const targetRef = useRef<HTMLInputElement>(null);
  const [{ bar, plates }] = useState(() => parsePlateSettings(store.get())[unit]);
  const [text, setText] = useState(weight);
  // parseWeightInput: a number is a valid weight, undefined is empty (not an error), null is invalid.
  const target = parseWeightInput(text);
  const result = useMemo(
    () => (typeof target === "number" ? solvePlates({ target, bar, plates }) : null),
    [target, bar, plates],
  );

  return (
    <Modal title={title} initialFocus={targetRef} onClose={onCancel} className={styles.scroll}>
      <p className={modalClass.message}>{t.plateBarUsed(format.weight(bar, unit))}</p>
      <label className={fieldStyles.field}>
        <span className={fieldStyles.label}>{t.plateTarget}</span>
        <input
          ref={targetRef}
          className={fieldStyles.input}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={target === null}
          aria-describedby={target === null ? errorId : undefined}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </label>
      {target === null && (
        <p id={errorId} className={fieldStyles.fieldError}>
          {t.invalidWeight}
        </p>
      )}
      <div aria-live="polite">
        {result && <PlateLoadResult result={result} unit={unit} onUse={onUse} />}
      </div>
      <div className={modalClass.actions}>
        <button type="button" className={modalClass.button} onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </Modal>
  );
}
