import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { HelpButton } from "../../../help/ui/HelpButton";
import { Tip } from "../../../help/ui/Tip";
import { isolate } from "../../../i18n/messages/isolate";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import routineStyles from "../../../routines/ui/RoutineView.module.css";
import { storeFailureReason } from "../../../shared/ui/storeFailure";
import { MUSCLE_GROUPS, type MuscleGroupId } from "../../domain/muscles/muscleGroups";
import { exercisesOfSession, sessionMuscleLoad, toLevels } from "../../domain/muscles/muscleLoad";
import { muscleKey } from "../../domain/muscles/normalize";
import { muscleResolver } from "../../domain/muscles/resolveMuscles";
import type { RoutineSessionDraft } from "../../domain/routineSession";
import {
  EditMusclesButton,
  MuscleCorrectionDialog,
  type CorrectionView,
} from "./MuscleCorrectionDialog";
import { MuscleMap, MuscleScale } from "./MuscleMap";
import styles from "./SessionMuscles.module.css";
import type { ExerciseCorrections } from "./useExerciseCorrections";

interface SessionMusclesProps {
  session: Pick<RoutineSessionDraft, "exercises">;
  /** The muscles the user set, which replace the guesses (D9); without it, none can be set. */
  corrections?: ExerciseCorrections | undefined;
}

const NO_CORRECTIONS: ExerciseCorrections["list"] = [];

/**
 * The muscles a routine session worked (muscle-map T3; S1-S3, D3-D5), below its exercises: the
 * body from the front and the back colored by sets, a legend, the muscle chosen's exercises, the
 * exercises with no muscles, and the same as a text list. Nothing when no exercise with sets has
 * a name to tell its muscles from. An exercise's muscles are corrected from its ✎, or from the
 * list of them all (T4a2, D11), and the changes the server refused are told here.
 */
export function SessionMuscles({ session, corrections }: SessionMusclesProps) {
  const { t, language } = useI18n();
  const headingId = useId();
  const panelId = useId();
  const unassignedId = useId();
  const mapRef = useRef<HTMLDivElement>(null);
  const helpRef = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<MuscleGroupId | undefined>();
  const exercises = useMemo(() => exercisesOfSession(session), [session]);
  const corrected = corrections?.list ?? NO_CORRECTIONS;
  const resolve = useMemo(() => muscleResolver(corrected), [corrected]);
  const load = useMemo(() => sessionMuscleLoad(exercises, resolve), [exercises, resolve]);

  const [view, setView] = useState<CorrectionView | null>(null);
  const reviewRef = useRef<HTMLButtonElement>(null);
  /** The ✎ of each exercise shown here, by its key: it is in a panel or unassigned, never both. */
  const pencils = useRef(new Map<string, HTMLButtonElement>());
  /** The key of the exercise whose ✎ opened the dialog; null when it was the list's button. */
  const openedBy = useRef<string | null>(null);
  const wasOpen = useRef(false);
  const isOpen = view !== null;
  useEffect(() => {
    // After the dialog's own cleanup, which only knows what was focused when its last view opened.
    if (isOpen) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      const opener = openedBy.current === null ? undefined : pencils.current.get(openedBy.current);
      (opener ?? reviewRef.current)?.focus();
    }
  }, [isOpen]);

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

  /** The ✎ of an exercise; none where it cannot be corrected (D8). */
  const pencil = (name: string) => {
    const key = muscleKey(name);
    if (corrections === undefined || key === "") return null;
    return (
      <MapPencil
        name={name}
        buttons={pencils.current}
        fallback={reviewRef}
        onEdit={() => {
          openedBy.current = key;
          setView({ kind: "sheet", name, from: "map" });
        }}
      />
    );
  };

  /** The changes refused: one notice for each exercise of this session, one for all the rest. */
  const notices: { keys: string[]; text: string; dismiss: string }[] = [];
  const others: string[] = [];
  for (const { key, kind } of corrections?.unsaved ?? []) {
    const name = exercises.find((exercise) => muscleKey(exercise.name) === key)?.name;
    if (name === undefined) {
      others.push(key);
      continue;
    }
    // The shared reason for "not found" speaks of a workout, which this is not.
    const reason = kind === undefined || kind === "notFound" ? null : storeFailureReason(t, kind);
    const said = t.musclesUnsaved(isolate(name));
    notices.push({
      keys: [key],
      text: reason === null ? said : `${said} ${reason}`,
      dismiss: t.dismissMusclesUnsaved(isolate(name)),
    });
  }
  if (others.length > 0) {
    notices.push({
      keys: others,
      text: t.musclesUnsavedOthers(others.length),
      dismiss: t.dismissMusclesUnsavedOthers,
    });
  }

  return (
    <section className={`${routineStyles.stage} ${styles.section}`} aria-labelledby={headingId}>
      {/* Its help beside the heading, and the tip until dismissed (feature-help D2, D3). */}
      <div className={styles.heading}>
        <h2 id={headingId} className={routineStyles.stageTitle}>
          {t.musclesWorked}
        </h2>
        <HelpButton ref={helpRef} topic="muscleMap" />
      </div>
      {notices.map(({ keys, text, dismiss }) => (
        <div key={keys[0]} className={styles.notice}>
          <p className={routineStyles.error} role="alert">
            {text}
          </p>
          <button
            type="button"
            className={styles.close}
            aria-label={dismiss}
            onClick={() => {
              keys.forEach((key) => corrections?.dismiss(key));
              // The notice goes with its button.
              reviewRef.current?.focus();
            }}
          >
            {t.musclesUnsavedDismiss}
          </button>
        </div>
      ))}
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
                {contributions.map(({ name, sets: count, role }) => (
                  <li key={muscleKey(name)}>
                    <div className={styles.exercise}>
                      <span className={styles.exerciseText}>
                        <bdi>{name}</bdi>
                        {" — "}
                        {sets(count)}
                        {" · "}
                        {t.muscleRoles[role]}
                      </span>
                      {pencil(name)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {load.unassigned.length > 0 && corrections !== undefined && (
        <div className={styles.unassigned}>
          <p id={unassignedId} className={styles.unassignedLabel}>
            {t.musclesUnassigned}
          </p>
          <ul className={styles.list} aria-labelledby={unassignedId}>
            {load.unassigned.map(({ name }) => (
              <li key={muscleKey(name)}>
                <div className={styles.exercise}>
                  <bdi className={styles.exerciseText}>{name}</bdi>
                  {pencil(name)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {load.unassigned.length > 0 && corrections === undefined && (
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

      {corrections !== undefined && (
        <button
          ref={reviewRef}
          type="button"
          className={`${styles.close} ${styles.review}`}
          aria-haspopup="dialog"
          onClick={() => {
            openedBy.current = null;
            setView({ kind: "list" });
          }}
        >
          {t.musclesReview}
        </button>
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

      {view !== null && corrections !== undefined && (
        <MuscleCorrectionDialog
          view={view}
          exercises={exercises}
          resolve={resolve}
          corrections={corrections}
          onView={setView}
        />
      )}
    </section>
  );
}

interface MapPencilProps {
  name: string;
  /** Where this ✎ is kept, by its exercise's key, while it is shown. */
  buttons: Map<string, HTMLButtonElement>;
  /** What gets the focus if this ✎ goes while it has it. */
  fallback: RefObject<HTMLButtonElement | null>;
  onEdit: () => void;
}

/**
 * An exercise's ✎ on the map's section. Correcting the exercise may take it away, now or once the
 * store repaints: the focus then goes to what stays, never to the top of the page.
 */
function MapPencil({ name, buttons, fallback, onEdit }: MapPencilProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const key = muscleKey(name);
  useLayoutEffect(() => {
    const button = ref.current;
    if (button === null) return undefined;
    buttons.set(key, button);
    return () => {
      if (buttons.get(key) === button) buttons.delete(key);
      if (document.activeElement === button) fallback.current?.focus({ preventScroll: true });
    };
  }, [buttons, fallback, key]);
  return <EditMusclesButton ref={ref} name={name} onEdit={onEdit} />;
}
