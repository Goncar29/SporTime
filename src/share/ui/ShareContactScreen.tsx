import { useEffect, useState } from "react";
import styles from "../../account/ui/AccountScreens.module.css";
import type { DirectoryListing } from "../../directory/application/ports";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { reportStoreFailure } from "../../shared/ui/storeFailure";
import { appAddress } from "../domain/appAddress";
import { contactLink } from "../domain/contactLink";
import { QrCode } from "./QrCode";
import share from "./ShareScreens.module.css";

interface ShareContactScreenProps {
  email: string;
  listing: DirectoryListing;
  onBack: () => void;
}

/**
 * A QR code with a link that offers to add me as a contact. Adding finds me through the
 * directory, so the code is shown only while people can find me by email; otherwise the screen
 * explains that and offers to turn it on.
 */
export function ShareContactScreen({ email, listing, onBack }: ShareContactScreenProps) {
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
        <h1 className={styles.title}>{t.shareContact}</h1>
        <button className={styles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>
      {listed === true && (
        <>
          <p className={styles.body}>{t.shareContactHint}</p>
          <QrCode value={new URL(contactLink(email), appAddress()).href} />
          <p className={share.address}>
            <bdi>{email}</bdi>
          </p>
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
