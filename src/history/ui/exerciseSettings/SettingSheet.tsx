import { useCallback, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import { Modal, modalClass } from "../../../shared/ui/Modal";
import styles from "./SettingSheet.module.css";

/** What the dialogs that change an exercise's setting share: its muscles, or its weight step. */

/** The classes of their parts, so they all look the same. */
export const sheetClass = {
  /** The dialog, which scrolls when it is taller than the phone. */
  scroll: styles.scroll,
  /** The row of buttons, always in sight. */
  actions: styles.actions,
  /** The form. */
  sheet: styles.sheet,
  /** The button that goes back to what the app uses by itself. */
  restore: styles.restore,
  error: styles.error,
  /** What saving would replace. */
  notice: styles.notice,
  save: styles.save,
} as const;

/** The control the focus starts at in the view shown, which each view sets with `set`. */
export interface FocusStart {
  ref: RefObject<HTMLElement | null>;
  set: (control: HTMLElement | null) => void;
}

interface SettingDialogProps {
  /** The account's session is ending: nothing here can be used. */
  blocked: boolean;
  /** The Modal shown. Escape is heard by the whole page, so it must not close while blocked. */
  children: (start: FocusStart) => ReactNode;
}

/**
 * Holds a dialog at the end of the page, so the tab bar never covers it (as HelpDialog) and its
 * form is in no other. That is outside what the App blocks while the account's session ends, so it
 * is blocked here (muscle-map D12 f), and stays as it was in case the session does not end.
 */
export function SettingDialog({ blocked, children }: SettingDialogProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLElement>(null);
  const setStart = useCallback((control: HTMLElement | null) => {
    startRef.current = control;
  }, []);
  const wasBlocked = useRef(false);
  /** What had the focus when the dialog was blocked, which the browser takes it from. */
  const focusedBefore = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (blocked) {
      wasBlocked.current = true;
      focusedBefore.current = document.activeElement;
      return;
    }
    if (!wasBlocked.current) return;
    wasBlocked.current = false;
    const focused = focusedBefore.current;
    focusedBefore.current = null;
    // The settings may have arrived or failed meanwhile, which replaces the sheet's content.
    if (focused instanceof HTMLElement && rootRef.current?.contains(focused)) focused.focus();
    else startRef.current?.focus();
  }, [blocked]);

  return createPortal(
    <div ref={rootRef} inert={blocked}>
      {children({ ref: startRef, set: setStart })}
    </div>,
    document.body,
  );
}

interface UnreadSheetProps {
  title: string;
  start: FocusStart;
  failed: boolean;
  /** Said while the settings are being read, and once they could not be. */
  texts: { loading: string; failed: string };
  leaveLabel: string;
  /** Reads the settings again after a failed read. */
  onRetry: () => void;
  onLeave: () => void;
}

/**
 * A sheet while the settings are not read (muscle-map D12 a): it says so, and there is nothing to
 * save. Key it by the state, so each is announced and gives the focus on its own.
 */
export function UnreadSheet({
  title,
  start,
  failed,
  texts,
  leaveLabel,
  onRetry,
  onLeave,
}: UnreadSheetProps) {
  const { t } = useI18n();
  const messageId = useId();
  return (
    <Modal title={title} initialFocus={start.ref} onClose={onLeave} className={styles.scroll}>
      <p
        id={messageId}
        className={failed ? styles.error : modalClass.message}
        role={failed ? "alert" : "status"}
      >
        {failed ? texts.failed : texts.loading}
      </p>
      <div className={modalClass.actions}>
        <button
          ref={failed ? undefined : start.set}
          type="button"
          className={modalClass.button}
          aria-describedby={failed ? undefined : messageId}
          onClick={onLeave}
        >
          {leaveLabel}
        </button>
        {failed && (
          <button
            ref={start.set}
            type="button"
            className={`${modalClass.button} ${styles.save}`}
            onClick={onRetry}
          >
            {t.tryAgain}
          </button>
        )}
      </div>
    </Modal>
  );
}
