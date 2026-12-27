import { useRef } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { Modal, modalClass } from "../../shared/ui/Modal";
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
 * finish, finish without it, or go back. Like ConfirmDialog, which has room for one choice only,
 * focus starts on Cancel; the Modal shell keeps Tab inside, closes on Escape, and gives focus back.
 */
export function FinishDialog({
  set,
  onLogAndFinish,
  onFinishWithout,
  onCancel,
}: FinishDialogProps) {
  const { t } = useI18n();
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      role="alertdialog"
      title={t.finishTrainingQuestion}
      description={t.finishUnloggedSet(set)}
      initialFocus={cancelRef}
      opensAtStart
      onClose={onCancel}
    >
      <div className={modalClass.actions}>
        <button ref={cancelRef} className={modalClass.button} onClick={onCancel}>
          {t.cancel}
        </button>
        <button className={modalClass.button} onClick={onFinishWithout}>
          {t.finishWithoutIt}
        </button>
        <button className={styles.confirm} onClick={onLogAndFinish}>
          {t.logAndFinish}
        </button>
      </div>
    </Modal>
  );
}
