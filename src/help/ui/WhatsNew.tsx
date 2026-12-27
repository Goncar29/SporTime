import { useEffect, useRef, useState } from "react";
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
  /**
   * When the signed-in account was created, in milliseconds, or null while unknown (D7): only an
   * account created before an entry shipped is shown it, and none is shown while it is unknown.
   */
  accountCreatedAt: number | null;
}

/**
 * The one-time What's new sheet (D4, D7): when the app starts, the entries this device has not
 * seen that shipped after the account was created, shown once nothing is in progress; closing it
 * marks them seen. An account created after them, or one whose creation time is unknown, gets no
 * sheet, and nothing is marked.
 */
export function WhatsNew({ paused, accountCreatedAt }: WhatsNewProps) {
  const { t } = useI18n();
  const store = useHelpStore();
  // Read once per start, as soon as the creation time is known: a session kept on this device is
  // shown before the provider confirms it, with no creation time yet. Reading writes the value back
  // (to learn whether it is kept), so it runs in an effect, never while rendering. It marks nothing,
  // so a second read (StrictMode) finds the same entries.
  const [entries, setEntries] = useState<readonly NewsEntry[] | null>(null);
  useEffect(() => {
    if (entries !== null || accountCreatedAt === null) return;
    const shown = newsToShow(store, NEWS, accountCreatedAt);
    setEntries(NEWS.filter(({ id }) => shown.includes(id)));
  }, [entries, accountCreatedAt, store]);
  const help = useTopicHelp();
  const closeRef = useRef<HTMLButtonElement>(null);

  if (paused || entries === null || entries.length === 0) return null;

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
          opensAtStart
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
