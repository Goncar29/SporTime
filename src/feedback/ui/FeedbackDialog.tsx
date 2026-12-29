import { useRef } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { CONTACT_EMAIL } from "../../shared/domain/contactEmail";
import { CopyableText } from "../../shared/ui/CopyableText";
import type { CopyText } from "../../shared/ui/copyText";
import { Modal, modalClass } from "../../shared/ui/Modal";
import { feedbackDetails, feedbackMailto, type Device } from "../domain/feedback";
import styles from "./Feedback.module.css";

interface FeedbackDialogProps {
  device: Device;
  copyText: CopyText;
  onClose: () => void;
}

/**
 * Opens the email, or gives what to copy into one (feedback S5): a mailto link does nothing, and
 * tells nobody, where there is no email app. At the end of the page, to cover the tab bar.
 */
export function FeedbackDialog({ device, copyText, onClose }: FeedbackDialogProps) {
  const { t, language } = useI18n();
  const openRef = useRef<HTMLAnchorElement>(null);
  const details = feedbackDetails(device, language, t.feedback);
  return createPortal(
    <Modal
      title={t.feedback.send}
      description={t.feedback.explanation}
      initialFocus={openRef}
      onClose={onClose}
    >
      <a
        ref={openRef}
        className={styles.open}
        href={feedbackMailto(CONTACT_EMAIL, t.feedback.subject, details)}
      >
        {t.feedback.openEmail}
      </a>
      <p className={modalClass.message}>{t.feedback.otherwise}</p>
      <div className={styles.copy}>
        <CopyableText text={`${CONTACT_EMAIL}\n\n${details}`} copyText={copyText} />
      </div>
      <div className={modalClass.actions}>
        <button type="button" className={modalClass.button} onClick={onClose}>
          {t.help.close}
        </button>
      </div>
    </Modal>,
    document.body,
  );
}
