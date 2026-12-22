import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { Modal, modalClass } from "../../shared/ui/Modal";
import { markNewsSeen, newsToShow } from "../application/helpProgress";
import { NEWS, type NewsEntry } from "../domain/news";
import styles from "./HelpLists.module.css";
import { useHelpStore } from "./HelpStoreProvider";
import { NewsList } from "./NewsList";
import { useTopicHelp } from "./useTopicHelp";

interface WhatsNewProps {
  /**
   * A workout or a training is in progress, or the account's session is ending: the sheet waits
   * until it is not (D4).
   */
  paused: boolean;
}

/**
 * The one-time What's new sheet (D4): when the app starts, the entries this device has not seen,
 * shown once nothing is in progress; closing it marks them seen. A new install, or a device whose
 * record of the news is missing or broken, gets no sheet, and its entries are marked seen.
 */
export function WhatsNew({ paused }: WhatsNewProps) {
  const { t } = useI18n();
  const store = useHelpStore();
  // Read once per start. Marking a new install seen is done at most once in effect: a second read
  // (StrictMode) finds the entries seen and shows none either.
  const [entries, setEntries] = useState<readonly NewsEntry[]>(() => {
    const unseen = newsToShow(
      store,
      NEWS.map(({ id }) => id),
    );
    return NEWS.filter(({ id }) => unseen.includes(id));
  });
  const help = useTopicHelp();
  const closeRef = useRef<HTMLButtonElement>(null);

  if (paused || entries.length === 0) return null;

  const close = () => {
    markNewsSeen(
      store,
      entries.map(({ id }) => id),
    );
    setEntries([]);
  };

  return (
    <>
      {/* At the end of the page, over the tab bar, as the help is. */}
      {createPortal(
        <Modal
          title={t.help.whatsNew}
          description={t.help.whatsNewIntro}
          initialFocus={closeRef}
          // Escape closes the help opened over it, and only that.
          onClose={() => {
            if (!help.isOpen) close();
          }}
          className={styles.sheet}
        >
          <NewsList entries={entries} headingLevel={3} onOpen={help.open} />
          <div className={modalClass.actions}>
            <button ref={closeRef} type="button" className={modalClass.button} onClick={close}>
              {t.help.close}
            </button>
          </div>
        </Modal>,
        document.body,
      )}
      {help.dialog}
    </>
  );
}
