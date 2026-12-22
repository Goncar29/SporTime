import { useEffect, useState } from "react";
import styles from "../../account/ui/AccountScreens.module.css";
import type { DirectoryListing } from "../../directory/application/ports";
import { HelpButton, helpButtonClass } from "../../help/ui/HelpButton";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { CopyableText } from "../../shared/ui/CopyableText";
import { copyToClipboard, type CopyText } from "../../shared/ui/copyText";
import { reportStoreFailure } from "../../shared/ui/storeFailure";
import { appAddress } from "../domain/appAddress";
import { contactLink } from "../domain/contactLink";
import { QrCode } from "./QrCode";
import share from "./ShareScreens.module.css";

interface ShareContactScreenProps {
  email: string;
  listing: DirectoryListing;
  onBack: () => void;
  /** Copies the email; the browser's clipboard unless a test passes another. */
  copyText?: CopyText;
}

/**
 * A QR code with a link that offers to add me as a contact. Adding finds me through the
 * directory, so the code is shown only while people can find me by email; otherwise the screen
 * explains that and offers to turn it on. The email under the code is a button that copies it (S9).
 */
export function ShareContactScreen({
  email,
  listing,
  onBack,
  copyText = copyToClipboard,
}: ShareContactScreenProps) {
  const { t } = useI18n();
  /** Null until the directory answers. */
  const [listed, setListed] = useState<boolean | null>(null);
  const [failure, setFailure] = useState<"change" | "load" | null>(null);

  useEffect(
    () =>
      listing.subscribe(
        (now) => {
          setListed(now);
          setFailure((current) => (current === "load" ? null : current));
        },
        (error: unknown) => {
          reportStoreFailure("Reading the directory entry", error);
          setFailure("load");
        },
      ),
    [listing],
  );

  const letFind = () => {
    setFailure(null);
    // Not awaited: the server never answers offline, and the change already shows from this device.
    listing.list().catch((error: unknown) => {
      reportStoreFailure("Listing in the directory", error);
      setFailure("change");
    });
  };

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={helpButtonClass.titleGroup}>
          <h1 className={styles.title}>{t.shareContact}</h1>
          <HelpButton topic="contacts" />
        </div>
        <button className={styles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>
      {listed === true && (
        <>
          <p className={styles.body}>{t.shareContactHint}</p>
          <QrCode value={new URL(contactLink(email), appAddress()).href} />
          <CopyableText text={email} copyText={copyText} />
        </>
      )}
      {listed === false && (
        <>
          <p className={styles.body}>{t.shareContactNeedsListing}</p>
          <div className={styles.actions}>
            <button className={share.primary} onClick={letFind}>
              {t.shareContactLetFind}
            </button>
          </div>
        </>
      )}
      {failure && (
        <p className={styles.error} role="alert">
          {failure === "change" ? t.findByEmailChangeFailed : t.findByEmailLoadFailed}
        </p>
      )}
    </main>
  );
}
