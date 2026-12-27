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
  /**
   * `danger` (the default) for a deletion; `primary` for a change that is not one, such as saving
   * edits, which then needs its own `message` and `confirmLabel`.
   */
  tone?: "danger" | "primary";
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before an irreversible deletion (or, with `tone="primary"`, another change). Focus starts on Cancel, so a stray Enter keeps the data;
 * the Modal shell keeps Tab inside and gives focus back to whatever opened the dialog.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = "danger",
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
      opensAtStart
      onClose={onCancel}
    >
      <div className={modalClass.actions}>
        <button ref={cancelRef} className={modalClass.button} onClick={onCancel}>
          {cancelLabel ?? t.cancel}
        </button>
        <button
          className={`${modalClass.button} ${tone === "danger" ? styles.danger : styles.primary}`}
          onClick={onConfirm}
        >
          {confirmLabel ?? t.confirmDelete}
        </button>
      </div>
    </Modal>
  );
}
