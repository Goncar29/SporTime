import { useId, useMemo, useRef } from "react";
import { HelpButton } from "../../../help/ui/HelpButton";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import routineStyles from "../../../routines/ui/RoutineView.module.css";
import { MUSCLE_GROUPS } from "../../domain/muscles/muscleGroups";
import { exercisesOfSession, sessionMuscleLoad } from "../../domain/muscles/muscleLoad";
import type { RoutineSessionDraft } from "../../domain/routineSession";
import type { ExerciseCorrections } from "./useExerciseCorrections";
import { useMuscleResolver, useWrittenSets, WorkedMuscles } from "./WorkedMuscles";
import styles from "./SessionMuscles.module.css";

interface SessionMusclesProps {
  session: Pick<RoutineSessionDraft, "exercises">;
  /** The muscles the user set, which replace the guesses (D9); without it, none can be set. */
  corrections?: ExerciseCorrections | undefined;
}

/**
 * The muscles a routine session worked (muscle-map T3; S1-S3, D3-D5), below its exercises: what
 * `WorkedMuscles` shows of them, and the same as a text list. Nothing when no exercise with sets
 * has a name to tell its muscles from.
 */
export function SessionMuscles({ session, corrections }: SessionMusclesProps) {
  const { t } = useI18n();
  const { sets } = useWrittenSets();
  const headingId = useId();
  const helpRef = useRef<HTMLButtonElement>(null);
  const exercises = useMemo(() => exercisesOfSession(session), [session]);
  const resolve = useMuscleResolver(corrections);
  const load = useMemo(() => sessionMuscleLoad(exercises, resolve), [exercises, resolve]);

  if (exercises.length === 0) return null;

  // Most worked first; equal ones in the groups' own order (the sort is stable).
  const worked = MUSCLE_GROUPS.filter((group) => load.weights[group] > 0).sort(
    (a, b) => load.weights[b] - load.weights[a],
  );

  return (
    <section className={`${routineStyles.stage} ${styles.section}`} aria-labelledby={headingId}>
      {/* Its help beside the heading, and the tip until dismissed (feature-help D2, D3). */}
      <div className={styles.heading}>
        <h2 id={headingId} className={routineStyles.stageTitle}>
          {t.musclesWorked}
        </h2>
        <HelpButton ref={helpRef} topic="muscleMap" />
      </div>
      <WorkedMuscles
        exercises={exercises}
        resolve={resolve}
        load={load}
        corrections={corrections}
        texts={{
          review: t.musclesReview,
          notWorked: t.muscleNotWorked,
          unsavedOthers: (count) => t.musclesUnsavedOthers(count),
        }}
        fallback={helpRef}
      >
        {worked.length > 0 && (
          <details className={styles.details}>
            <summary className={styles.summary}>{t.musclesList}</summary>
            <ul className={styles.list}>
              {worked.map((group) => (
                <li key={group}>
                  {t.muscleGroups[group]}: {sets(load.weights[group])}
                </li>
              ))}
            </ul>
          </details>
        )}
      </WorkedMuscles>
    </section>
  );
}
