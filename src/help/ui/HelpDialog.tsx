import { useRef } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { Modal, modalClass } from "../../shared/ui/Modal";
import type { HelpTopic } from "../domain/helpTopic";
import styles from "./HelpDialog.module.css";

interface HelpDialogProps {
  topic: HelpTopic;
  onClose: () => void;
}

/**
 * A topic's help (feature-help D1, D2): its title, summary, steps and example from the catalogue.
 * The Modal shell closes it on Escape and gives focus back to whatever opened it. It goes at the
 * end of the page, so it covers the tab bar wherever its "?" is: on a short phone the help is tall
 * enough to reach down to it, and the tab bar, drawn later, would cover its Close.
 */
export function HelpDialog({ topic, onClose }: HelpDialogProps) {
  const { t } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);
  const help = t.help.topics[topic];

  return createPortal(
    <Modal
      title={help.title}
      description={help.summary}
      initialFocus={closeRef}
      onClose={onClose}
      className={styles.dialog}
    >
      <ol className={styles.steps}>
        {help.steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>
      <p className={styles.example}>
        <strong className={styles.exampleLabel}>{t.help.exampleLabel}</strong> {help.example}
      </p>
      <div className={modalClass.actions}>
        <button ref={closeRef} type="button" className={modalClass.button} onClick={onClose}>
          {t.help.close}
        </button>
      </div>
    </Modal>,
    document.body,
  );
}
