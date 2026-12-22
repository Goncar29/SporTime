import { useState } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { dismissTip, isTipDismissed } from "../application/helpProgress";
import styles from "./Tip.module.css";
import { useHelpStore } from "./HelpStoreProvider";

interface TipProps {
  /** Names the tip in what this device remembers (D6). */
  id: string;
  /** One line. */
  text: string;
  /** Called once it is dismissed, for instance to move focus on, since its × goes with it. */
  onDismiss?: () => void;
}

/**
 * A one-line tip in context (feature-help D3): shown until its × is pressed, and then never again
 * on this device.
 */
export function Tip({ id, text, onDismiss }: TipProps) {
  const { t } = useI18n();
  const store = useHelpStore();
  const [dismissed, setDismissed] = useState(() => isTipDismissed(store, id));

  if (dismissed) return null;

  return (
    <div role="note" className={styles.tip}>
      <p className={styles.text}>{text}</p>
      <button
        type="button"
        className={styles.dismiss}
        aria-label={t.help.dismissTip}
        onClick={() => {
          dismissTip(store, id);
          setDismissed(true);
          onDismiss?.();
        }}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
