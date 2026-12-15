import { useRef } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import styles from "./ConfirmDialog.module.css";
import { Modal, modalClass } from "./Modal";

interface ConfirmDialogProps {
  title: string;
  /** Defaults to saying it cannot be undone. */
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before an irreversible deletion. Focus starts on Cancel, so a stray Enter keeps the data;
 * the Modal shell keeps Tab inside and gives focus back to whatever opened the dialog.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      role="alertdialog"
      title={title}
      description={message ?? t.cannotBeUndone}
      initialFocus={cancelRef}
      onClose={onCancel}
    >
      <div className={modalClass.actions}>
        <button ref={cancelRef} className={modalClass.button} onClick={onCancel}>
          {cancelLabel ?? t.cancel}
        </button>
        <button className={`${modalClass.button} ${styles.danger}`} onClick={onConfirm}>
          {confirmLabel ?? t.confirmDelete}
        </button>
      </div>
    </Modal>
  );
}
