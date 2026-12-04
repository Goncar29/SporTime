import { isolate } from "../../i18n/messages/isolate";
import { useI18n } from "../../i18n/ui/I18nProvider";
import styles from "../../account/ui/AccountScreens.module.css";
import { CopyableText } from "../../shared/ui/CopyableText";
import { copyToClipboard, type CopyText } from "../../shared/ui/copyText";
import { QrCode } from "./QrCode";

interface ShareAppScreenProps {
  /** SporTime's address, as this copy of the app is served. */
  address: string;
  onBack: () => void;
  /** Copies the address; the browser's clipboard unless a test passes another. */
  copyText?: CopyText;
}

/**
 * A QR code someone can scan with their phone's camera to open SporTime, and the address as a
 * button that copies it, to send it in a message (S9).
 */
export function ShareAppScreen({
  address,
  onBack,
  copyText = copyToClipboard,
}: ShareAppScreenProps) {
  const { t } = useI18n();
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.shareApp}</h1>
        <button className={styles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>
      <p className={styles.body}>{t.shareAppHint}</p>
      <QrCode value={address} />
      <CopyableText text={address} label={t.copyAddress(isolate(address))} copyText={copyText} />
    </main>
  );
}
