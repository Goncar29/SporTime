import { useState } from "react";
import screenStyles from "../../account/ui/AccountScreens.module.css";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { copyToClipboard, type CopyText } from "../../shared/ui/copyText";
import type { Device } from "../domain/feedback";
import { readBrowserDevice } from "../infrastructure/browserDevice";
import { FeedbackDialog } from "./FeedbackDialog";
import styles from "./Feedback.module.css";

interface FeedbackSectionProps {
  readDevice?: () => Device;
  copyText?: CopyText;
}

/** The end of Settings and of How to use (feedback S3): what feedback is for, and its button. */
export function FeedbackSection({
  readDevice = readBrowserDevice,
  copyText = copyToClipboard,
}: FeedbackSectionProps) {
  const { t } = useI18n();
  const [device, setDevice] = useState<Device | null>(null);
  return (
    <section className={styles.section}>
      <h2 className={screenStyles.heading}>{t.feedback.heading}</h2>
      <p className={styles.intro}>{t.feedback.intro}</p>
      <button
        type="button"
        className={styles.send}
        aria-haspopup="dialog"
        onClick={(event) => {
          // A click does not focus a button in Safari; the dialog gives the focus back to it.
          event.currentTarget.focus();
          setDevice(readDevice());
        }}
      >
        {t.feedback.send}
      </button>
      {device && (
        <FeedbackDialog
          device={device}
          copyText={copyText}
          onClose={() => {
            setDevice(null);
          }}
        />
      )}
    </section>
  );
}
