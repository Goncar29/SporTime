import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { Modal, modalClass } from "../../shared/ui/Modal";
import { TapShield } from "../../shared/ui/TapShield";
import { TOUR_STEPS } from "../domain/welcomeTour";
import { TourDrawing } from "./TourDrawing";
import styles from "./WelcomeTour.module.css";

interface WelcomeTourProps {
  /** The account's session is ending: the tour goes meanwhile, and comes back on its step (D5). */
  paused: boolean;
  /** Finished, skipped or closed with Escape: the caller marks it seen and stops showing it. */
  onClose: () => void;
  /** Leaves the tour for the editor of a new routine (S4); without it, that is not offered. */
  onCreateRoutine?: () => void;
}

/**
 * The welcome tour (welcome-tour D1, D2, D6, D8): what the app is, the timers, the routines and the
 * history, a step at a time, in the words of the help catalogue. It is one dialog throughout: each
 * step names it, and takes the focus to its title, which says which step it is.
 */
export function WelcomeTour({ paused, onClose, onCreateRoutine }: WelcomeTourProps) {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownIndex = useRef(index);
  useEffect(() => {
    // The first step gets it from the dialog, as it opens.
    if (shownIndex.current === index) return;
    shownIndex.current = index;
    titleRef.current?.focus();
  }, [index]);

  if (paused) return null;

  const { id, topics } = TOUR_STEPS[index]!;
  const help = topics.map((topic) => t.help.topics[topic]);
  const last = index === TOUR_STEPS.length - 1;
  const primary = `${modalClass.button} ${styles.primary}`;

  // At the end of the page, over the tab bar, as the help is.
  return createPortal(
    <>
      <Modal
        title={help[0]?.title ?? t.help.tour.welcome}
        description={t.help.tour.step(index + 1, TOUR_STEPS.length)}
        initialFocus={titleRef}
        titleRef={titleRef}
        onClose={onClose}
        className={styles.tour}
      >
        <TourDrawing step={id} />
        {(help.length > 0 ? help.map(({ summary }) => summary) : [t.help.tour.welcomeText]).map(
          (text) => (
            <p key={text} className={styles.text}>
              {text}
            </p>
          ),
        )}
        <div className={`${modalClass.actions} ${styles.actions}`}>
          {!last && (
            <button
              type="button"
              className={`${modalClass.button} ${styles.skip}`}
              onClick={onClose}
            >
              {t.skip}
            </button>
          )}
          {index > 0 && (
            <button
              type="button"
              className={modalClass.button}
              onClick={() => {
                setIndex(index - 1);
              }}
            >
              {t.help.tour.back}
            </button>
          )}
          {!last && (
            <button
              type="button"
              className={primary}
              onClick={() => {
                setIndex(index + 1);
              }}
            >
              {t.help.tour.next}
            </button>
          )}
          {last && (
            <button
              type="button"
              className={onCreateRoutine ? modalClass.button : primary}
              onClick={onClose}
            >
              {t.help.tour.goToApp}
            </button>
          )}
          {last && onCreateRoutine && (
            <button type="button" className={primary} onClick={onCreateRoutine}>
              {t.help.tour.createRoutine}
            </button>
          )}
        </div>
      </Modal>
      {/* Its buttons leave the tour, where Next was: a double tap on that one must not. */}
      {last && <TapShield />}
    </>,
    document.body,
  );
}
