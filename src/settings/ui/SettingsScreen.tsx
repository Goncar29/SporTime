import { useId } from "react";
import accountStyles from "../../account/ui/AccountScreens.module.css";
import { FeedbackSection } from "../../feedback/ui/FeedbackSection";
import { HelpButton } from "../../help/ui/HelpButton";
import { useI18n } from "../../i18n/ui/I18nProvider";
import {
  SOUND_SETTINGS_KEYS,
  type SoundSettings,
  type SoundSwitch,
} from "../../timer/domain/soundSettings";
import styles from "./SettingsScreen.module.css";

const NEEDS_VOICE: ReadonlySet<SoundSwitch> = new Set([
  "beforeVoice",
  "tenSecondsLeft",
  "halfway",
  "intervalName",
]);

interface SettingsScreenProps {
  sound: SoundSettings;
  voiceAvailable: boolean;
  onChangeSound: (next: SoundSettings) => void;
  onBack: () => void;
}

export function SettingsScreen({
  sound,
  voiceAvailable,
  onChangeSound,
  onBack,
}: SettingsScreenProps) {
  const { t } = useI18n();
  const volumeId = useId();
  return (
    <main className={accountStyles.page}>
      <header className={accountStyles.header}>
        <h1 className={accountStyles.title}>{t.settings}</h1>
        <button className={accountStyles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>
      <section className={accountStyles.section}>
        <div className={styles.sectionHeading}>
          <h2 className={accountStyles.heading}>{t.soundSettings}</h2>
          <HelpButton topic="sound" />
        </div>
        {SOUND_SETTINGS_KEYS.map((key) => (
          <label key={key} className={styles.option}>
            {t.soundOptions[key]}
            <input
              className={styles.switch}
              type="checkbox"
              role="switch"
              checked={sound[key]}
              disabled={NEEDS_VOICE.has(key) && !sound.voice}
              onChange={(event) => {
                onChangeSound({ ...sound, [key]: event.target.checked });
              }}
            />
          </label>
        ))}
        <div className={styles.volume}>
          <span className={styles.volumeLabel}>
            <label htmlFor={volumeId}>{t.soundVolume}</label>
            {/* Shown, not announced: the slider itself says its value. */}
            <span aria-hidden="true">{sound.volume}%</span>
          </span>
          <input
            id={volumeId}
            className={styles.slider}
            type="range"
            min={0}
            max={100}
            step={10}
            value={sound.volume}
            aria-valuetext={`${sound.volume}%`}
            onChange={(event) => {
              onChangeSound({ ...sound, volume: Number(event.target.value) });
            }}
          />
        </div>
        <p className={styles.note}>{t.voiceNote}</p>
        {sound.voice && !voiceAvailable && (
          <p className={accountStyles.error} role="status">
            {t.voiceUnavailable}
          </p>
        )}
      </section>
      <FeedbackSection />
    </main>
  );
}
