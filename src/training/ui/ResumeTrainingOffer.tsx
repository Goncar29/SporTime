import { useId, useState } from "react";
import { isolate } from "../../i18n/messages/isolate";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import type { Training } from "../domain/training";
import styles from "./ResumeTrainingOffer.module.css";

interface ResumeTrainingOfferProps {
  training: Training;
  onResume: () => void;
  /** Called once the user confirmed it: the training is then lost. */
  onDiscard: () => void;
}

/**
 * Offers back a training kept on the device when the app starts (T11, S13), never opening it by
 * itself. Discarding it asks first, as leaving a training does.
 */
export function ResumeTrainingOffer({ training, onResume, onDiscard }: ResumeTrainingOfferProps) {
  const { t } = useI18n();
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  return (
    <section className={styles.offer} aria-labelledby={`${id}-text`}>
      <p id={`${id}-text`} className={styles.text}>
        {t.resumeTrainingOffer(isolate(training.routine))}
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            setConfirming(true);
          }}
        >
          {t.discard}
        </button>
        <button type="button" className={styles.primary} onClick={onResume}>
          {t.resume}
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={t.discardTraining}
          message={t.discardTrainingNote}
          confirmLabel={t.discard}
          onConfirm={() => {
            setConfirming(false);
            onDiscard();
          }}
          onCancel={() => {
            setConfirming(false);
          }}
        />
      )}
    </section>
  );
}
