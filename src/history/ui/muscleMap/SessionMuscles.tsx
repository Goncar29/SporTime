import { Fragment, useId, useMemo, useRef, useState } from "react";
import { HelpButton } from "../../../help/ui/HelpButton";
import { Tip } from "../../../help/ui/Tip";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import routineStyles from "../../../routines/ui/RoutineView.module.css";
import { guessMuscles } from "../../domain/muscles/dictionary";
import { MUSCLE_GROUPS, type MuscleGroupId } from "../../domain/muscles/muscleGroups";
import { exercisesOfSession, sessionMuscleLoad, toLevels } from "../../domain/muscles/muscleLoad";
import type { RoutineSessionDraft } from "../../domain/routineSession";
import { MuscleMap, MuscleScale } from "./MuscleMap";
import styles from "./SessionMuscles.module.css";

/**
 * The muscles a routine session worked (muscle-map T3; S1-S3, D3-D5), below its exercises: the
 * body from the front and the back colored by sets, a legend, the muscle chosen's exercises, the
 * exercises with no muscles, and the same as a text list. Nothing when no exercise with sets has
 * a name to tell its muscles from.
 */
export function SessionMuscles({ session }: { session: Pick<RoutineSessionDraft, "exercises"> }) {
  const { t, language } = useI18n();
  const headingId = useId();
  const panelId = useId();
  const mapRef = useRef<HTMLDivElement>(null);
  const helpRef = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<MuscleGroupId | undefined>();
  const exercises = useMemo(() => exercisesOfSession(session), [session]);
  const load = useMemo(() => sessionMuscleLoad(exercises, guessMuscles), [exercises]);
  if (exercises.length === 0) return null;

  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const sets = (count: number) => t.muscleSets(count, number.format(count));
  // Most worked first; equal ones in the groups' own order (the sort is stable).
  const worked = MUSCLE_GROUPS.filter((group) => load.weights[group] > 0).sort(
    (a, b) => load.weights[b] - load.weights[a],
  );

  /** Closes the panel and gives the focus back to the muscle it was about. */
  const close = (group: MuscleGroupId) => {
    setSelected(undefined);
    mapRef.current?.querySelector<SVGGElement>(`[role="button"][data-group="${group}"]`)?.focus();
  };

  const contributions = selected === undefined ? [] : load.contributions[selected];

  return (
    <section className={`${routineStyles.stage} ${styles.section}`} aria-labelledby={headingId}>
      {/* Its help beside the heading, and the tip until dismissed (feature-help D2, D3). */}
      <div className={styles.heading}>
        <h2 id={headingId} className={routineStyles.stageTitle}>
          {t.musclesWorked}
        </h2>
        <HelpButton ref={helpRef} topic="muscleMap" />
      </div>
      <Tip
        id="muscle-map-tap"
        text={t.help.tips.muscleMap}
        onDismiss={() => {
          helpRef.current?.focus();
        }}
      />
      <div ref={mapRef}>
        <MuscleMap
          levels={toLevels(load)}
          selected={selected}
          onSelect={(group) => {
            setSelected((previous) => (previous === group ? undefined : group));
          }}
          labels={t.muscleGroups}
          frontLabel={t.muscleFront}
          backLabel={t.muscleBack}
        />
      </div>

      <div className={styles.legend}>
        <span>{t.muscleLegendFewer}</span>
        <MuscleScale />
        <span>{t.muscleLegendMore}</span>
      </div>
      <p className={styles.note}>{t.muscleSecondaryHalf}</p>

      {/* Said when a muscle is chosen, without moving the focus off it. */}
      <div aria-live="polite">
        {selected !== undefined && (
          <section className={styles.panel} aria-labelledby={panelId}>
            <div className={styles.panelHeader}>
              <h3 id={panelId} className={styles.panelTitle}>
                {t.muscleGroups[selected]}
              </h3>
              <button
                type="button"
                className={styles.close}
                onClick={() => {
                  close(selected);
                }}
              >
                {t.muscleClose}
              </button>
            </div>
            {contributions.length === 0 ? (
              <p className={styles.note}>{t.muscleNotWorked}</p>
            ) : (
              <ul className={styles.list}>
                {contributions.map(({ name, sets: count, role }, index) => (
                  <li key={index}>
                    <bdi>{name}</bdi>
                    {" — "}
                    {sets(count)}
                    {" · "}
                    {t.muscleRoles[role]}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {load.unassigned.length > 0 && (
        <p className={styles.unassigned}>
          {t.musclesUnassigned}{" "}
          {load.unassigned.map(({ name }, index) => (
            <Fragment key={index}>
              {index > 0 && ", "}
              <bdi>{name}</bdi>
            </Fragment>
          ))}
        </p>
      )}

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
    </section>
  );
}
