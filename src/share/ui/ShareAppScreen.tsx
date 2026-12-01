import { useI18n } from "../../i18n/ui/I18nProvider";
import styles from "../../account/ui/AccountScreens.module.css";
import { QrCode } from "./QrCode";
import share from "./ShareScreens.module.css";

interface ShareAppScreenProps {
  /** SporTime's address, as this copy of the app is served. */
  address: string;
  onBack: () => void;
}

/** A QR code someone can scan with their phone's camera to open SporTime. */
export function ShareAppScreen({ address, onBack }: ShareAppScreenProps) {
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
      <p className={share.address}>{address}</p>
    </main>
  );
}
