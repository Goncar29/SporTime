import { useEffect, useState } from "react";
import styles from "../../account/ui/AccountScreens.module.css";
import type { AddedContact, ContactStore } from "../../contacts/application/ports";
import { ContactRefused, type Contact, type ContactRefusal } from "../../contacts/domain/contact";
import { ContactAvatar, shownName } from "../../contacts/ui/ContactAvatar";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { reportStoreFailure } from "../../shared/ui/storeFailure";
import share from "./ShareScreens.module.css";

interface AddContactScreenProps {
  /** The email a contact QR carried. */
  email: string;
  contactStore: ContactStore;
  onAdded: (added: AddedContact) => void;
  onCancel: () => void;
}

type State =
  | { kind: "finding" }
  | { kind: "found"; contact: Contact }
  | { kind: "adding"; contact: Contact }
  /** Why they cannot be added, or "failed" for a reason no refusal explains. */
  | { kind: "refused"; why: ContactRefusal | "failed" };

/** The refusal an error stands for; any other failure is reported to the developer's log. */
function refusalOf(operation: string, error: unknown): ContactRefusal | "failed" {
  if (error instanceof ContactRefused) return error.kind;
  reportStoreFailure(operation, error);
  return "failed";
}

/** Shows who a contact QR stands for and adds them only once confirmed. */
export function AddContactScreen({
  email,
  contactStore,
  onAdded,
  onCancel,
}: AddContactScreenProps) {
  const { t } = useI18n();
  const [state, setState] = useState<State>({ kind: "finding" });

  useEffect(() => {
    let current = true;
    contactStore.find(email).then(
      (contact) => {
        if (current) setState({ kind: "found", contact });
      },
      (error: unknown) => {
        if (current) setState({ kind: "refused", why: refusalOf("Finding a contact", error) });
      },
    );
    return () => {
      current = false;
    };
  }, [contactStore, email]);

  const add = (contact: Contact) => {
    setState({ kind: "adding", contact });
    contactStore.add(email).then(onAdded, (error: unknown) => {
      setState({ kind: "refused", why: refusalOf("Adding a contact", error) });
    });
  };

  const shown = state.kind === "found" || state.kind === "adding" ? state.contact : null;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.addFromQr}</h1>
      </header>
      {state.kind === "finding" && <p className={styles.body}>{t.addFromQrFinding}</p>}
      {shown && (
        <div className={share.person}>
          <ContactAvatar contact={shown} className={share.avatar} />
          <p className={share.name}>
            <bdi>{shownName(shown)}</bdi>
          </p>
          <p className={share.email}>
            <bdi>{shown.email}</bdi>
          </p>
        </div>
      )}
      {state.kind === "refused" && (
        <p className={styles.error} role="alert">
          {state.why === "failed" ? t.addContactFailed : t.contactRefusals[state.why]}
        </p>
      )}
      <div className={styles.actions}>
        {shown && (
          <button
            className={share.primary}
            disabled={state.kind === "adding"}
            onClick={() => {
              add(shown);
            }}
          >
            {t.addFromQrConfirm}
          </button>
        )}
        <button className={styles.back} onClick={onCancel}>
          {state.kind === "refused" ? t.back : t.cancel}
        </button>
      </div>
    </main>
  );
}
