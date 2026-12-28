import { useEffect, useId, useMemo, useState, type Ref } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
// One look for what is offered back when the app starts.
import styles from "../../training/ui/ResumeTrainingOffer.module.css";
import { buildTimeline } from "../../workouts/domain/timeline";
import type { Clock } from "../application/ports";
import { formatClock } from "../domain/format";
import { hasEnded, keptEnd, type KeptTimer } from "../domain/keptTimer";
import { activeElapsedMs } from "../domain/session";

const TICK_MS = 1_000;

interface ResumeTimerOfferProps {
  /** The whole offer, to give it the focus. */
  ref?: Ref<HTMLElement>;
  timer: KeptTimer;
  clock: Clock;
  /** Each answer is told of the timer offered. */
  onResume: (timer: KeptTimer) => void;
  /** Keeps in the history the one that ended while the app was closed. */
  onSave: (timer: KeptTimer) => void;
  /** The timer is then lost: confirmed by the user, or the answer to whether to save it. */
  onDiscard: (timer: KeptTimer) => void;
}

/**
 * Offers back a timer kept on the device when the app starts (gym-mode S10, D2), never opening it
 * by itself: sound needs a tap. One that ended meanwhile is asked about instead (S6), with the time
 * it ended. Discarding one that can go on asks first, as with a training.
 */
export function ResumeTimerOffer({
  ref,
  timer,
  clock,
  onResume,
  onSave,
  onDiscard,
}: ResumeTimerOfferProps) {
  const { t, language } = useI18n();
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const [at, setAt] = useState(() => clock.now());
  const { config, session } = timer;
  const timeline = useMemo(() => buildTimeline(config), [config]);
  const running = session.status === "running";
  // Its time goes on while it is offered, and may run out.
  useEffect(() => {
    if (!running) return undefined;
    const interval = setInterval(() => {
      setAt(clock.now());
    }, TICK_MS);
    return () => {
      clearInterval(interval);
    };
  }, [running, clock]);

  const name = t.timerNames[config.mode];
  const end = keptEnd(timer);
  const ended = hasEnded(timer, at);

  const endedText = (endedAt: number) => {
    const time = new Intl.DateTimeFormat(language, { timeStyle: "short" }).format(endedAt);
    const day = new Date(endedAt);
    const today = new Date(at);
    if (day.toDateString() === today.toDateString()) return t.timerEndedOffer(name, time);
    const date = new Intl.DateTimeFormat(language, {
      month: "long",
      day: "numeric",
      ...(day.getFullYear() !== today.getFullYear() && { year: "numeric" }),
    }).format(day);
    return t.timerEndedOffer(name, time, date);
  };
  const reached = formatClock(activeElapsedMs(session, timeline, at));
  const text =
    ended && end !== null
      ? endedText(end)
      : running
        ? t.resumeTimerOffer(name, reached)
        : t.resumePausedTimerOffer(name, reached);

  return (
    <section ref={ref} tabIndex={-1} className={styles.offer} aria-labelledby={`${id}-text`}>
      <p id={`${id}-text`} className={styles.text}>
        {text}
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            // Whether to save it is already the question, so its answer is not asked again.
            if (ended) onDiscard(timer);
            else setConfirming(true);
          }}
        >
          {ended ? t.dontSaveTimer : t.discard}
        </button>
        <button
          type="button"
          className={styles.primary}
          onClick={() => {
            if (ended) {
              onSave(timer);
              return;
            }
            // It may have run out since the last second shown: then it is asked about.
            const tapped = clock.now();
            if (hasEnded(timer, tapped)) setAt(tapped);
            else onResume(timer);
          }}
        >
          {ended ? t.saveWorkout : t.resume}
        </button>
      </div>
      {confirming && !ended && (
        <ConfirmDialog
          title={t.discardTimer}
          message={t.discardTimerNote}
          confirmLabel={t.discard}
          onConfirm={() => {
            setConfirming(false);
            onDiscard(timer);
          }}
          onCancel={() => {
            setConfirming(false);
          }}
        />
      )}
    </section>
  );
}
