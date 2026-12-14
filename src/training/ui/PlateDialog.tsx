import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { PlateSettingsStore } from "../../plates/application/ports";
import { solvePlates } from "../../plates/domain/plates";
import { parsePlateSettings } from "../../plates/domain/plateSettings";
import plateStyles from "../../plates/ui/PlateCalculator.module.css";
import { PlateLoadResult } from "../../plates/ui/PlateLoadResult";
import { plateNumberFormat } from "../../plates/ui/plateFormat";
import { parseWeightInput, type WeightUnit } from "../../routines/domain/routine";
import dialogStyles from "../../shared/ui/ConfirmDialog.module.css";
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
 * The plates for the set being typed (plate calculator T3, S7, D4). Behaves like ConfirmDialog:
 * focus starts in the dialog, Tab stays inside, Escape or a click outside cancels, and closing
 * gives focus back to what opened it.
 */
export function PlateDialog({ title, weight, unit, store, onUse, onCancel }: PlateDialogProps) {
  const { t, language } = useI18n();
  const format = plateNumberFormat(language);
  const titleId = useId();
  const errorId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLInputElement>(null);
  const [{ bar, plates }] = useState(() => parsePlateSettings(store.get())[unit]);
  const [text, setText] = useState(weight);
  // parseWeightInput: a number is a valid weight, undefined is empty (not an error), null is invalid.
  const target = parseWeightInput(text);
  const result = useMemo(
    () => (typeof target === "number" ? solvePlates({ target, bar, plates }) : null),
    [target, bar, plates],
  );

  useEffect(() => {
    const opener = document.activeElement;
    targetRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  /** Whether the current press began on the backdrop, so only a whole click outside closes. */
  const pressedOutside = useRef(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onCancel]);

  return (
    <div
      className={dialogStyles.backdrop}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // Only a press that also began outside closes: dragging out of the field keeps the dialog.
        if (event.target === event.currentTarget && pressedOutside.current) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className={`${dialogStyles.dialog} ${styles.scroll}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          // The Use buttons come and go with the target, so the ends are looked up each time.
          const focusable = dialogRef.current?.querySelectorAll<HTMLElement>("input, button");
          const first = focusable?.[0];
          const last = focusable?.[focusable.length - 1];
          const active = document.activeElement;
          if (event.shiftKey && active === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        <h2 id={titleId} className={dialogStyles.title}>
          {title}
        </h2>
        <p className={dialogStyles.message}>{t.plateBarUsed(format.weight(bar, unit))}</p>
        <label className={plateStyles.field}>
          <span className={plateStyles.label}>{t.plateTarget}</span>
          <input
            ref={targetRef}
            className={plateStyles.input}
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
          <p id={errorId} className={plateStyles.fieldError}>
            {t.invalidWeight}
          </p>
        )}
        <div aria-live="polite">
          {result && <PlateLoadResult result={result} unit={unit} onUse={onUse} />}
        </div>
        <div className={dialogStyles.actions}>
          <button type="button" className={dialogStyles.cancel} onClick={onCancel}>
            {t.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}
