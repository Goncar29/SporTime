import { useState } from "react";
import { useHeadingFocus } from "../../shared/ui/useHeadingFocus";
import type { Messages } from "../../i18n/messages/types";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { Phase, Timeline } from "../../workouts/domain/timeline";
import { MARK_KINDS, type WorkoutMode } from "../../workouts/domain/workout";
import type { TimerController, TimerView } from "../application/timerController";
import { formatClock } from "../domain/format";
import { GymLock } from "./GymLock";
import { GymModeButtons, type GymMode } from "./GymModeButtons";
import { phaseLabel } from "./phaseLabel";
import styles from "./TimerScreen.module.css";
import { useTimerView } from "./useTimerView";

const FINAL_COUNTDOWN_MS = 3_000;

interface TimerScreenProps {
  mode: WorkoutMode;
  timeline: Timeline;
  controller: TimerController;
  /** Whether it opens in gym mode (gym-mode S7); without it, none is offered. */
  gymMode?: GymMode | undefined;
  onExit: () => void;
}

/** What is shown of the phase, on the usual screen and on the gym mode's. */
function phaseTexts(t: Messages, mode: WorkoutMode, next: Phase | undefined, view: TimerView) {
  const { phase, phaseElapsedMs, phaseRemainingMs, marks } = view;
  const markKind = MARK_KINDS[mode];
  return {
    label: phaseLabel(t, phase),
    counters: [
      ...(phase.totalRounds > 1 ? [t.round(phase.round, phase.totalRounds)] : []),
      ...(phase.totalSets > 1 ? [t.set(phase.set, phase.totalSets)] : []),
      ...(markKind && marks.length > 0 ? [t[markKind].count(marks.length)] : []),
    ],
    clock:
      phase.display === "countdown"
        ? formatClock(phaseRemainingMs ?? 0, "ceil")
        : formatClock(phaseElapsedMs),
    next:
      next &&
      t.next(
        next.durationMs
          ? `${phaseLabel(t, next)} ${formatClock(next.durationMs)}`
          : phaseLabel(t, next),
      ),
  };
}

export function TimerScreen({ mode, timeline, controller, gymMode, onExit }: TimerScreenProps) {
  const { t } = useI18n();
  const view = useTimerView(controller);
  /** Held to unlock it: until it is locked, resumed or started again (gym-mode S8). */
  const [unlocked, setUnlocked] = useState(false);
  const lock = () => {
    setUnlocked(false);
  };
  const running = view.status === "running";
  const locked = gymMode?.on === true && running && !unlocked;
  const next = timeline.phases[view.phaseIndex + 1];
  const texts = locked ? phaseTexts(t, mode, next, view) : null;
  // The summary replaces the running timer, even when it finishes by itself: the focus on its
  // buttons goes to the summary's heading, and back to the timer's on Go again (T9 B4).
  useHeadingFocus(view.status === "finished" ? "finished" : locked ? "locked" : "running");

  return (
    <>
      {view.status === "finished" ? (
        <FinishedSummary
          mode={mode}
          timeline={timeline}
          view={view}
          onAgain={() => {
            lock();
            controller.reset();
            controller.start();
          }}
          onExit={onExit}
        />
      ) : (
        !locked && (
          <ActiveTimer
            mode={mode}
            next={next}
            view={view}
            gymMode={gymMode}
            onLock={running ? lock : undefined}
            onPause={controller.pause}
            onResume={() => {
              lock();
              controller.resume();
            }}
            onSkip={controller.skip}
            onMark={controller.mark}
            onExit={onExit}
          />
        )
      )}
      <GymLock
        as="main"
        face={
          texts && {
            phase: view.phase.kind,
            name: texts.label,
            counters: texts.counters,
            clock: texts.clock,
            next: texts.next,
            positionMs: view.positionMs,
          }
        }
        onUnlock={() => {
          setUnlocked(true);
        }}
      />
    </>
  );
}

interface ActiveTimerProps {
  mode: WorkoutMode;
  next: Phase | undefined;
  view: TimerView;
  gymMode: GymMode | undefined;
  onLock: (() => void) | undefined;
  onPause: () => void;
  onResume: () => void;
  onSkip: () => void;
  onMark: () => void;
  onExit: () => void;
}

function ActiveTimer({
  mode,
  next,
  view,
  gymMode,
  onLock,
  onPause,
  onResume,
  onSkip,
  onMark,
  onExit,
}: ActiveTimerProps) {
  const { t } = useI18n();
  const { phase, phaseElapsedMs, phaseRemainingMs, status } = view;
  const paused = status === "paused";
  const markKind = MARK_KINDS[mode];
  const mark = markKind && t[markKind];
  const openEnded = phase.durationMs === null;
  const { label, counters, clock, next: nextLabel } = phaseTexts(t, mode, next, view);
  const progress = phase.durationMs ? Math.min(1, phaseElapsedMs / phase.durationMs) : 0;
  const finalSeconds =
    !paused && phaseRemainingMs !== null && phaseRemainingMs <= FINAL_COUNTDOWN_MS
      ? Math.ceil(phaseRemainingMs / 1_000)
      : null;

  return (
    <main className={styles.screen} data-phase={phase.kind} data-paused={paused}>
      {/* Remounting per phase restarts the entrance flash and resets the bar without animating it backwards. */}
      <div key={view.phaseIndex} className={styles.phaseLayer} aria-hidden="true">
        {!openEnded && (
          <div className={styles.progress} style={{ transform: `scaleX(${progress})` }} />
        )}
        <div className={styles.flash} />
      </div>

      <header className={styles.header}>
        <h1 className={styles.phaseLabel}>{paused ? t.paused : label}</h1>
        {paused && <span className={styles.visuallyHidden}>{label}</span>}
        <p className={styles.counters}>
          {counters.map((counter) => (
            <span key={counter}>{counter}</span>
          ))}
        </p>
      </header>

      <div className={styles.clockArea}>
        <div
          key={finalSeconds ?? "steady"}
          role="timer"
          className={`${styles.clock} ${clock.length > 5 ? styles.clockLong : ""} ${finalSeconds ? styles.pulse : ""}`}
        >
          {clock}
        </div>
        {nextLabel && <p className={styles.next}>{nextLabel}</p>}
      </div>

      <footer className={styles.controls}>
        {/* One button that turns from Pause to Resume and back, so the focus stays on it (T9 B4). */}
        <button className={styles.primary} onClick={paused ? onResume : onPause}>
          {paused ? t.resume : t.pause}
        </button>
        {paused && (
          <button className={styles.secondary} onClick={onExit}>
            {t.exit}
          </button>
        )}
        {mark && phase.kind === "work" && !paused && (
          <button className={styles.secondary} onClick={onMark}>
            {mark.action}
          </button>
        )}
        <button className={styles.secondary} onClick={onSkip}>
          {phase.display === "countup" ? t.finish : t.skip}
        </button>
        {gymMode && (
          <div className={styles.gym}>
            <GymModeButtons mode={gymMode} onLock={onLock} className={styles.gymButton} />
          </div>
        )}
      </footer>
    </main>
  );
}

interface FinishedSummaryProps {
  mode: WorkoutMode;
  timeline: Timeline;
  view: TimerView;
  onAgain: () => void;
  onExit: () => void;
}

function FinishedSummary({ mode, timeline, view, onAgain, onExit }: FinishedSummaryProps) {
  const { t } = useI18n();
  const markKind = MARK_KINDS[mode];
  const mark = markKind && t[markKind];

  return (
    <main className={styles.screen} data-phase="finished">
      <section className={styles.summary} aria-label={t.workoutComplete}>
        <h1 className={styles.summaryTitle}>{t.done}</h1>
        <p className={styles.summaryCaption}>{t.totalTime}</p>
        <p className={`${styles.clock} ${styles.summaryClock}`}>
          {formatClock(view.activeElapsedMs)}
        </p>
        {mark && <p className={styles.summaryStat}>{mark.count(view.marks.length)}</p>}
        {mode === "forTime" && view.marks.length > 0 && (
          <ul className={styles.summaryList}>
            {view.marks.map((result) => {
              const set = timeline.phases[result.phaseIndex]?.set ?? 1;
              return (
                <li key={result.phaseIndex}>
                  {t.setResult(set, formatClock(result.phaseElapsedMs))}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <footer className={styles.controls}>
        <button className={styles.primary} onClick={onAgain}>
          {t.goAgain}
        </button>
        <button className={styles.secondary} onClick={onExit}>
          {t.newWorkout}
        </button>
      </footer>
    </main>
  );
}
