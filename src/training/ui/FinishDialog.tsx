import { useEffect, useId, useRef } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import dialogStyles from "../../shared/ui/ConfirmDialog.module.css";
import styles from "./FinishDialog.module.css";

interface FinishDialogProps {
  /** The set typed but not logged, already written like "10 × 60 kg". */
  set: string;
  /** Logs that set, then finishes. */
  onLogAndFinish: () => void;
  /** Finishes with the sets already logged only. */
  onFinishWithout: () => void;
  onCancel: () => void;
}

/**
 * Asked before finishing a training with a set typed but not logged (T10, JD-B-006): log it and
 * finish, finish without it, or go back. Behaves like ConfirmDialog, which has room for one choice
 * only: focus starts on Cancel, Tab stays inside, Escape cancels, and closing gives focus back.
 */
export function FinishDialog({
  set,
  onLogAndFinish,
  onFinishWithout,
  onCancel,
}: FinishDialogProps) {
  const { t } = useI18n();
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const lastRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement;
    cancelRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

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
    <div className={dialogStyles.backdrop} onClick={onCancel}>
      <div
        className={dialogStyles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        onClick={(event) => {
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const first = cancelRef.current;
          const last = lastRef.current;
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
          {t.finishTrainingQuestion}
        </h2>
        <p id={messageId} className={dialogStyles.message}>
          {t.finishUnloggedSet(set)}
        </p>
        <div className={dialogStyles.actions}>
          <button ref={cancelRef} className={dialogStyles.cancel} onClick={onCancel}>
            {t.cancel}
          </button>
          <button className={dialogStyles.cancel} onClick={onFinishWithout}>
            {t.finishWithoutIt}
          </button>
          <button ref={lastRef} className={styles.confirm} onClick={onLogAndFinish}>
            {t.logAndFinish}
          </button>
        </div>
      </div>
    </div>
  );
}
