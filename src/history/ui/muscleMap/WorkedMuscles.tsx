import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Tip } from "../../../help/ui/Tip";
import { useI18n } from "../../../i18n/ui/I18nProvider";
import type { MuscleGroupId } from "../../domain/muscles/muscleGroups";
import { toLevels, type ExerciseSets, type MuscleLoad } from "../../domain/muscles/muscleLoad";
import { muscleKey } from "../../domain/muscles/normalize";
import { muscleResolver, type ResolvedMuscles } from "../../domain/muscles/resolveMuscles";
import { TrackedPencil } from "./ExerciseMuscles";
import { MuscleCorrectionDialog, type CorrectionView } from "./MuscleCorrectionDialog";
import { MuscleMap, MuscleScale } from "./MuscleMap";
import styles from "./SessionMuscles.module.css";
import { UnsavedMuscles } from "./UnsavedMuscles";
import type { ExerciseCorrections } from "./useExerciseCorrections";

const NO_CORRECTIONS: ExerciseCorrections["list"] = [];

/** Tells the muscles that apply now to a name: the user's, or the app's guess (D9). */
export function useMuscleResolver(corrections: ExerciseCorrections | undefined) {
  const corrected = corrections?.list ?? NO_CORRECTIONS;
  return useMemo(() => muscleResolver(corrected), [corrected]);
}

/** Writes a number of sets as the muscles are told: alone, like "1.5", or as "1.5 sets". */
export function useWrittenSets() {
  const { t, language } = useI18n();
  const format = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const number = (count: number) => format.format(count);
  return { number, sets: (count: number) => t.muscleSets(count, number(count)) };
}

interface WorkedMusclesProps {
  /** The exercises done, each once: a session's, or a week's. Without any, no body is drawn. */
  exercises: readonly ExerciseSets[];
  /** From `useMuscleResolver`; `load` is what it tells of `exercises`. */
  resolve: (name: string) => ResolvedMuscles | undefined;
  load: MuscleLoad;
  /** The muscles the user set, which replace the guesses (D9); without it, none can be set. */
  corrections?: ExerciseCorrections | undefined;
  /** The texts that say where the exercises come from. */
  texts: {
    /** The button that lists them all to be corrected, and that list's title. */
    review: string;
    /** In the panel of a muscle none of them worked. */
    notWorked: string;
    /** The changes not saved of exercises that are not among them. */
    unsavedOthers: (count: number) => string;
  };
  /** See `MuscleMap`. */
  drawingRole?: "presentation" | undefined;
  /** Takes the focus once the tip goes, or when what had it is gone and nothing here can. */
  fallback: RefObject<HTMLElement | null>;
  /** Right below the body and the muscle chosen. */
  summary?: ReactNode;
  /** After everything else. */
  children?: ReactNode;
}

/**
 * The muscles some exercises worked (muscle-map T3; S1-S3, D3-D5), inside the section that names
 * them: the body from the front and the back colored by sets, a legend, the muscle chosen's
 * exercises and the exercises with no muscles. An exercise's muscles are corrected from its ✎, or
 * from the list of them all (T4a2, D11), and the changes the server refused are told here. The
 * muscle chosen stays chosen while the exercises change.
 */
export function WorkedMuscles({
  exercises,
  resolve,
  load,
  corrections,
  texts,
  drawingRole,
  fallback,
  summary,
  children,
}: WorkedMusclesProps) {
  const { t } = useI18n();
  const { sets } = useWrittenSets();
  const panelId = useId();
  const unassignedId = useId();
  const mapRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<MuscleGroupId | undefined>();

  const [view, setView] = useState<CorrectionView | null>(null);
  const reviewRef = useRef<HTMLButtonElement>(null);
  /** The ✎ of each exercise shown here, by its key: it is in a panel or unassigned, never both. */
  const pencils = useRef(new Map<string, HTMLButtonElement>());
  /** The key of the exercise whose ✎ opened the dialog; null when it was the list's button. */
  const openedBy = useRef<string | null>(null);
  /** The exercises to review: the last there were, as a week can end with the dialog open. */
  const reviewed = useRef(exercises);
  if (exercises.length > 0) reviewed.current = exercises;
  const wasOpen = useRef(false);
  const isOpen = view !== null;
  useEffect(() => {
    // After the dialog's own cleanup, which only knows what was focused when its last view opened.
    if (isOpen) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      const opener = openedBy.current === null ? undefined : pencils.current.get(openedBy.current);
      (opener ?? reviewRef.current ?? fallback.current)?.focus();
    }
  }, [isOpen, fallback]);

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
      <TrackedPencil
        name={name}
        id={key}
        buttons={pencils.current}
        onLost={() => {
          (reviewRef.current ?? fallback.current)?.focus({ preventScroll: true });
        }}
        onEdit={() => {
          openedBy.current = key;
          setView({ kind: "sheet", name, from: "page" });
        }}
      />
    );
  };

  return (
    <>
      {corrections !== undefined && (
        <UnsavedMuscles
          unsaved={corrections.unsaved}
          nameOf={(key) => exercises.find(({ name }) => muscleKey(name) === key)?.name}
          others={texts.unsavedOthers}
          onDismiss={corrections.dismiss}
          onDismissed={() => {
            (reviewRef.current ?? fallback.current)?.focus();
          }}
        />
      )}
      {exercises.length > 0 && (
        <>
          <Tip
            id="muscle-map-tap"
            text={t.help.tips.muscleMap}
            onDismiss={() => {
              fallback.current?.focus();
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
              drawingRole={drawingRole}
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
                  <p className={styles.note}>{texts.notWorked}</p>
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

          {summary}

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
              {texts.review}
            </button>
          )}
        </>
      )}

      {children}

      {view !== null && corrections !== undefined && (
        <MuscleCorrectionDialog
          view={view}
          listTitle={texts.review}
          exercises={reviewed.current}
          resolve={resolve}
          corrections={corrections}
          onView={setView}
        />
      )}
    </>
  );
}
