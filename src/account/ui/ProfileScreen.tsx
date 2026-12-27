import type { ReactNode } from "react";
import { HelpButton, helpButtonClass } from "../../help/ui/HelpButton";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { LanguageSwitcher } from "../../i18n/ui/LanguageSwitcher";
import { InstallOption } from "../../install/ui/InstallBanner";
import styles from "./AccountScreens.module.css";
import { DeleteAccountControl } from "./DeleteAccountControl";
import profile from "./ProfileScreen.module.css";
import type { AccountDeletion } from "./useAccountDeletion";

interface ProfileScreenProps {
  /** Who is signed in, with the sign-out button. */
  account?: ReactNode;
  deletion: AccountDeletion;
  onOpenSettings: () => void;
  /** Without it, the How to use guide is not offered (feature-help D5). */
  onOpenGuide?: () => void;
  /**
   * Without it, seeing the welcome tour again is not offered (welcome-tour D7). Given what opened
   * it, which gets the focus back.
   */
  onOpenTour?: (opener: HTMLElement) => void;
  /** Without it, the list of What's new entries is not offered (feature-help D4). */
  onOpenNews?: () => void;
  onOpenPrivacy: () => void;
  /** Without it, exporting the history is not offered. */
  onOpenExport?: () => void;
  /** Without it, the plate calculator is not offered. */
  onOpenPlates?: () => void;
  /** Without it, the body log (My body) is not offered. */
  onOpenBody?: () => void;
  onOpenShareApp: () => void;
  /** Without it, no contact QR is offered. */
  onOpenShareContact?: () => void;
  /** Without it, the Routines section is not offered. */
  onOpenRoutines?: () => void;
  /** How many received routines are new (T27); none is shown while unknown (null) or zero. */
  newRoutineCount?: number | null;
  /** Without it, the user's exercises and their muscles are not offered (muscle-map D13). */
  onOpenExercises?: () => void;
  /** Without it, the Contacts section is not offered. */
  onOpenContacts?: () => void;
  /** How many contacts there are; null while unknown, so none is shown. */
  contactCount?: number | null;
  /** The switch to be found by email; without it, none is offered. */
  findByEmail?: ReactNode;
}

/** Everything about the user and the app itself, kept off the timer so it stays uncluttered. */
export function ProfileScreen({
  account,
  deletion,
  onOpenSettings,
  onOpenGuide,
  onOpenTour,
  onOpenNews,
  onOpenPrivacy,
  onOpenExport,
  onOpenPlates,
  onOpenBody,
  onOpenShareApp,
  onOpenShareContact,
  onOpenRoutines,
  newRoutineCount = null,
  onOpenExercises,
  onOpenContacts,
  contactCount = null,
  findByEmail,
}: ProfileScreenProps) {
  const { t } = useI18n();

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={helpButtonClass.titleGroup}>
          <h1 className={styles.title}>{t.profile}</h1>
          {/* Export, offline, installing, signing out and deleting the account (feature-help T4). */}
          <HelpButton topic="data" />
        </div>
      </header>

      {account}

      <div className={profile.row}>
        <span className={profile.rowLabel}>{t.language}</span>
        <LanguageSwitcher />
      </div>

      {findByEmail}

      <div className={profile.menu}>
        {onOpenRoutines && (
          <button
            className={profile.item}
            onClick={onOpenRoutines}
            aria-label={newRoutineCount ? t.routinesMenuLabel(newRoutineCount) : undefined}
          >
            {newRoutineCount ? t.routinesMenuItem(newRoutineCount) : t.routines}
            <Chevron />
          </button>
        )}
        {onOpenExercises && (
          <button className={profile.item} onClick={onOpenExercises}>
            {t.myExercises}
            <Chevron />
          </button>
        )}
        {onOpenContacts && (
          <button
            className={profile.item}
            onClick={onOpenContacts}
            aria-label={contactCount === null ? undefined : t.contactsMenuLabel(contactCount)}
          >
            {contactCount === null ? t.contacts : t.contactsMenuItem(contactCount)}
            <Chevron />
          </button>
        )}
        {onOpenShareContact && (
          <button className={profile.item} onClick={onOpenShareContact}>
            {t.shareContact}
            <Chevron />
          </button>
        )}
        <button className={profile.item} onClick={onOpenShareApp}>
          {t.shareApp}
          <Chevron />
        </button>
        <button className={profile.item} onClick={onOpenSettings}>
          {t.settings}
          <Chevron />
        </button>
        {onOpenGuide && (
          <button className={profile.item} onClick={onOpenGuide}>
            {t.help.guide}
            <Chevron />
          </button>
        )}
        {onOpenTour && (
          <button
            className={profile.item}
            aria-haspopup="dialog"
            onClick={(event) => {
              onOpenTour(event.currentTarget);
            }}
          >
            {t.help.tour.title}
            <Chevron />
          </button>
        )}
        {onOpenNews && (
          <button className={profile.item} onClick={onOpenNews}>
            {t.help.whatsNew}
            <Chevron />
          </button>
        )}
        <button className={profile.item} onClick={onOpenPrivacy}>
          {t.privacy}
          <Chevron />
        </button>
        {onOpenExport && (
          <button className={profile.item} onClick={onOpenExport}>
            {t.exportData}
            <Chevron />
          </button>
        )}
        {onOpenPlates && (
          <button className={profile.item} onClick={onOpenPlates}>
            {t.plateCalculator}
            <Chevron />
          </button>
        )}
        {onOpenBody && (
          <button className={profile.item} onClick={onOpenBody}>
            {t.myBody}
            <Chevron />
          </button>
        )}
        <InstallOption className={profile.item} />
      </div>

      <div className={profile.danger}>
        <DeleteAccountControl className={profile.deleteAccount} deletion={deletion} />
      </div>
    </main>
  );
}

function Chevron() {
  return (
    <svg
      className={profile.chevron}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}
