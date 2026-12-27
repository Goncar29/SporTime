import { useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import { isModalOpen } from "../../../shared/ui/openModals";
import { focusIsLost } from "../../../shared/ui/useHeadingFocus";
import { HISTORY_WINDOW } from "../../application/ports";
import { isRoutineSession, type HistoryEntry } from "../../domain/historyEntry";
import { sessionMuscleLoad } from "../../domain/muscles/muscleLoad";
import { compareMuscles, firstWeek, muscleWeek } from "../../domain/muscles/muscleWeek";
import { weekStart } from "../../domain/progress";
import type { ExerciseCorrections } from "./useExerciseCorrections";
import styles from "./WeeklyMuscles.module.css";
import { useMuscleResolver, useWrittenSets, WorkedMuscles } from "./WorkedMuscles";

/** How many muscles are listed until the rest are asked for (D10). */
const FIRST_MUSCLES = 5;

interface WeeklyMusclesProps {
  /** The loaded history, newest first. */
  entries: readonly HistoryEntry[];
  now: () => number;
  /** Where the loaded sessions start when older ones were left out (`loadedSince`), or null. */
  since: number | null;
  /** The muscles the user set, which replace the guesses (D2); without it, none can be set. */
  corrections?: ExerciseCorrections | undefined;
}

/**
 * The start of this week, which moves on by itself when the week ends with the screen open. A
 * device that slept through midnight may be late with its timers, so it is also looked at when the
 * app is shown again.
 */
function useCurrentWeek(now: () => number): number {
  const [, renderAgain] = useReducer((times: number) => times + 1, 0);
  const current = weekStart(now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer);
      const time = now();
      if (weekStart(time) !== current) renderAgain();
      // A timer may be a little early: then this looks again.
      else timer = setTimeout(look, Math.max(1, weekStart(current, 1) - time));
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [now, current]);
  return current;
}

/**
 * The week's days, like "Dec 21 – 27", with the year when it is not this one; a week in two years
 * is always written with both.
 */
function writtenWeek(start: number, now: number, language: string): string {
  const sunday = weekStart(start, 1) - 1;
  const year = (time: number) => new Date(time).getFullYear();
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    ...(year(sunday) !== year(now) && { year: "numeric" }),
  }).formatRange(start, sunday);
}

/**
 * The sets each muscle got in a week, on the body and as a list beside those of the week before
 * (weekly-muscles T1, S1-S4, D1-D7): the week's sessions as `WorkedMuscles` shows a session's.
 * It opens on this week, and the arrows go back to the oldest one with loaded sessions. Nothing
 * without any routine session (D8).
 */
export function WeeklyMuscles({ entries, now, since, corrections }: WeeklyMusclesProps) {
  const { t, language } = useI18n();
  const texts = t.muscleWeek;
  const { sets, number } = useWrittenSets();
  const id = useId();
  const current = useCurrentWeek(now);
  /** The week gone back to; null is this week, whichever it is by now. */
  const [chosen, setChosen] = useState<number | null>(null);
  const [showsAll, setShowsAll] = useState(false);
  const first = useMemo(() => firstWeek(entries, current), [entries, current]);
  // The oldest session may go while its week is shown.
  const start = chosen === null ? current : Math.min(current, Math.max(first, chosen));
  const week = useMemo(() => muscleWeek(entries, start, since), [entries, start, since]);
  const resolve = useMuscleResolver(corrections);
  const load = useMemo(() => sessionMuscleLoad(week.exercises, resolve), [week, resolve]);
  const { worked, unworked } = useMemo(
    () => compareMuscles(load, week.before && sessionMuscleLoad(week.before, resolve)),
    [load, week, resolve],
  );

  // A button in place of a single muscle would save nothing.
  const isLong = worked.length > FIRST_MUSCLES + 1;

  const weekRef = useRef<HTMLHeadingElement>(null);
  const previousRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    // An arrow that can go no further gives the focus to the other, before the browser drops it.
    const arrows = [previousRef.current, nextRef.current];
    const stopped = arrows.find((arrow) => arrow?.disabled && arrow === document.activeElement);
    if (stopped) (arrows.find((arrow) => arrow?.disabled === false) ?? weekRef.current)?.focus();
  });
  /** What had the focus here last. */
  const focused = useRef<Element | null>(null);
  useEffect(() => {
    // It may go with its week, which ends or whose session is deleted elsewhere.
    if (focused.current === null || focused.current.isConnected) return;
    // An open dialog has it, and gives it back when it closes.
    if (isModalOpen()) return;
    focused.current = null;
    if (focusIsLost()) weekRef.current?.focus({ preventScroll: true });
  });

  if (!entries.some((entry) => isRoutineSession(entry))) return null;

  const show = (weeks: number) => {
    const next = weekStart(start, weeks);
    setChosen(next >= current ? null : next);
  };
  const dates = writtenWeek(start, now(), language);
  const unworkedNames = unworked.map((group) => t.muscleGroups[group]).join(", ");

  return (
    <section
      className={styles.section}
      aria-labelledby={`${id}-title`}
      onFocus={({ target }) => {
        focused.current = target;
      }}
    >
      <h2 id={`${id}-title`} className={styles.title}>
        {texts.title}
      </h2>
      <div className={styles.weeks}>
        <button
          ref={previousRef}
          type="button"
          className={styles.move}
          aria-label={texts.previous}
          disabled={start <= first}
          onClick={() => {
            show(-1);
          }}
        >
          ‹
        </button>
        {/* Focusable from code only, for when nothing else here can take the focus. */}
        <h3 ref={weekRef} className={styles.week} aria-live="polite" tabIndex={-1}>
          {start === current ? texts.current(dates) : dates}
        </h3>
        <button
          ref={nextRef}
          type="button"
          className={styles.move}
          aria-label={texts.next}
          disabled={start === current}
          onClick={() => {
            show(1);
          }}
        >
          ›
        </button>
      </div>
      <div className={styles.notes} aria-live="polite">
        {week.exercises.length === 0 && (
          <p className={styles.said}>{week.sessions === 0 ? texts.empty : texts.unnamed}</p>
        )}
        {week.partial && <p className={styles.note}>{texts.partial(HISTORY_WINDOW)}</p>}
      </div>
      <WorkedMuscles
        exercises={week.exercises}
        resolve={resolve}
        load={load}
        corrections={corrections}
        texts={texts}
        drawingRole="presentation"
        fallback={weekRef}
        summary={
          worked.length > 0 && (
            <>
              <ul id={`${id}-muscles`} className={styles.muscles}>
                {(isLong && !showsAll ? worked.slice(0, FIRST_MUSCLES) : worked).map(
                  ({ group, sets: count, before }) => (
                    <li key={group} className={styles.muscle}>
                      <span>
                        {t.muscleGroups[group]}: {sets(count)}
                      </span>
                      {before !== null && (
                        <>
                          {" "}
                          <span className={styles.before}>{texts.before(number(before))}</span>
                        </>
                      )}
                    </li>
                  ),
                )}
              </ul>
              {isLong && (
                <button
                  type="button"
                  className={styles.more}
                  aria-expanded={showsAll}
                  aria-controls={`${id}-muscles`}
                  onClick={() => {
                    setShowsAll(!showsAll);
                  }}
                >
                  {showsAll ? texts.showFewer : texts.showAll(worked.length)}
                </button>
              )}
              {week.before === null && !week.partial && (
                <p className={styles.note}>{texts.notCompared}</p>
              )}
              {unworked.length > 0 && (
                <p className={styles.note}>
                  {week.before === null
                    ? texts.unworked(unworkedNames)
                    : texts.unworkedEither(unworkedNames)}
                </p>
              )}
            </>
          )
        }
      />
    </section>
  );
}
