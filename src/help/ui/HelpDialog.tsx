import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { HelpTopicMessages } from "../../i18n/messages/types";
import { Modal, modalClass } from "../../shared/ui/Modal";
import type { HelpTopic } from "../domain/helpTopic";
import styles from "./HelpDialog.module.css";

interface HelpDialogProps {
  /** One topic, or several shown one after another (D8); never empty. */
  topics: readonly HelpTopic[];
  onClose: () => void;
}

/** A topic's numbered steps and its example. */
function StepsAndExample({
  help,
  exampleLabel,
}: {
  help: HelpTopicMessages;
  exampleLabel: string;
}) {
  return (
    <>
      <ol className={styles.steps}>
        {help.steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>
      <p className={styles.example}>
        <strong className={styles.exampleLabel}>{exampleLabel}</strong> {help.example}
      </p>
    </>
  );
}

/**
 * A topic's help (feature-help D1, D2): its title, summary, steps and example from the catalogue.
 * With several topics (D8) it is titled Help, and each topic has a section of its own, headed by
 * its title. The Modal shell closes it on Escape and gives focus back to whatever opened it. It
 * goes at the end of the page, so it covers the tab bar wherever its "?" is: on a short phone the
 * help is tall enough to reach down to it, and the tab bar, drawn later, would cover its Close.
 */
export function HelpDialog({ topics, onClose }: HelpDialogProps) {
  const { t } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);
  const sectionId = useId();
  const single = topics.length === 1 ? t.help.topics[topics[0]!] : null;

  return createPortal(
    <Modal
      title={single ? single.title : t.help.title}
      description={single?.summary}
      initialFocus={closeRef}
      onClose={onClose}
      className={styles.dialog}
    >
      {single ? (
        <StepsAndExample help={single} exampleLabel={t.help.exampleLabel} />
      ) : (
        topics.map((topic) => {
          const help = t.help.topics[topic];
          const headingId = `${sectionId}-${topic}`;
          return (
            <section key={topic} className={styles.section} aria-labelledby={headingId}>
              <h3 id={headingId} className={styles.sectionTitle}>
                {help.title}
              </h3>
              <p className={modalClass.message}>{help.summary}</p>
              <StepsAndExample help={help} exampleLabel={t.help.exampleLabel} />
            </section>
          );
        })
      )}
      <div className={modalClass.actions}>
        <button ref={closeRef} type="button" className={modalClass.button} onClick={onClose}>
          {t.help.close}
        </button>
      </div>
    </Modal>,
    document.body,
  );
}
