import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import accountStyles from "../../account/ui/AccountScreens.module.css";
import { HelpButton, helpButtonClass } from "../../help/ui/HelpButton";
import { useI18n } from "../../i18n/ui/I18nProvider";
import type { Routine } from "../../routines/domain/routine";
import type { SubscribeToList } from "../../shared/application/liveList";
import type { StoreFailureKind } from "../../shared/domain/storeFailure";
import { reportStoreFailure, storeFailureReason } from "../../shared/ui/storeFailure";
import { useLiveList } from "../../shared/ui/useLiveList";
import type { HistoryLog } from "../application/ports";
import type { HistoryEntry } from "../domain/historyEntry";
import { muscleResolver, type ResolvedMuscles } from "../domain/muscles/resolveMuscles";
import { userExercises, type UserExercise } from "../domain/muscles/userExercises";
import { ExerciseItem, exerciseListClass, TrackedPencil } from "./muscleMap/ExerciseMuscles";
import { MuscleCorrectionDialog } from "./muscleMap/MuscleCorrectionDialog";
import { UnsavedMuscles } from "./muscleMap/UnsavedMuscles";
import type { ExerciseCorrections } from "./muscleMap/useExerciseCorrections";
import styles from "./MyExercisesScreen.module.css";

type WholeHistory =
  | { state: "reading" }
  | { state: "read"; entries: HistoryEntry[] }
  | { state: "failed"; failure: StoreFailureKind };

const READING: WholeHistory = { state: "reading" };

/**
 * Every session, not only the newest the other screens load: read once from the server each time
 * the screen opens, as the export does, so it needs a connection.
 */
function useWholeHistory(log: Pick<HistoryLog, "listAll">) {
  const [history, setHistory] = useState(READING);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    /** The screen was left, or another read started. */
    let over = false;
    setHistory(READING);
    log.listAll().then(
      (entries) => {
        if (!over) setHistory({ state: "read", entries });
      },
      (error: unknown) => {
        const failure = reportStoreFailure("Reading the whole history", error);
        if (!over) setHistory({ state: "failed", failure });
      },
    );
    return () => {
      over = true;
    };
  }, [log, attempt]);
  const readAgain = () => {
    setAttempt((current) => current + 1);
  };
  return { history, readAgain };
}

const NO_ROUTINES: Routine[] = [];
const NO_ENTRIES: HistoryEntry[] = [];

/** What tells an exercise from the others here: its key, or its name when it has none (D8). */
const idOf = ({ key, name }: UserExercise) => (key === "" ? `!${name}` : key);

/** Where the focus goes once nothing covers the list: this exercise's ✎, or what took its place. */
interface FocusPlace {
  id: string;
  index: number;
}

interface MyExercisesScreenProps {
  log: Pick<HistoryLog, "listAll">;
  /** Every routine, not only the newest. */
  routines: SubscribeToList<Routine>;
  corrections: ExerciseCorrections;
  onBack: () => void;
}

/**
 * "My exercises" (muscle-map T4b; S4, D13), from Profile: every distinct exercise of the user's
 * routines and whole history with its muscles, each corrected from its ✎, and only the ones not
 * recognised if asked. While something is still being read or could not be, it says so, and never
 * counts what is shown as if it were all.
 */
export function MyExercisesScreen({ log, routines, corrections, onBack }: MyExercisesScreenProps) {
  const { t, language } = useI18n();
  // Asked for before the history, which is the longer read: the routines a cache answers with may
  // still lack some, and nothing says so but the history's own reading (D13).
  const routineList = useLiveList(routines, "Loading every routine");
  const { history, readAgain } = useWholeHistory(log);
  const [filtered, setFiltered] = useState(false);
  /** The name of the exercise whose sheet is open. */
  const [editing, setEditing] = useState<string | null>(null);

  const known = routineList.items ?? NO_ROUTINES;
  const entries = history.state === "read" ? history.entries : NO_ENTRIES;
  const exercises = useMemo(
    () => userExercises(known, entries, language),
    [known, entries, language],
  );
  const resolve = useMemo(() => muscleResolver(corrections.list), [corrections.list]);
  const all = useMemo(
    () => exercises.map((exercise) => ({ ...exercise, muscles: resolve(exercise.name) })),
    [exercises, resolve],
  );
  const shown = useMemo(
    () => (filtered ? all.filter(({ muscles }) => muscles === undefined) : all),
    [all, filtered],
  );

  const headingRef = useRef<HTMLHeadingElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const pencils = useRef(new Map<string, HTMLButtonElement>());
  const focusPlace = useRef<FocusPlace | null>(null);
  // After each render, as an exercise may leave the list when its sheet closes or only once the
  // store repaints; after the dialog's own cleanup, which would give it to the ✎ it opened from.
  useEffect(() => {
    const place = focusPlace.current;
    if (place === null || editing !== null) return;
    focusPlace.current = null;
    // Its own ✎, else the next one's, which is now where it was, else the one before.
    const candidates = [
      place.id,
      ...shown.slice(place.index).map(idOf),
      ...shown.slice(0, place.index).map(idOf).reverse(),
    ];
    const found = candidates.map((id) => pencils.current.get(id)).find(Boolean);
    (found ?? filterRef.current ?? headingRef.current)?.focus();
  });
  const onEdit = useCallback((name: string, place: FocusPlace) => {
    focusPlace.current = place;
    setEditing(name);
  }, []);
  const onLost = useCallback((place: FocusPlace) => {
    focusPlace.current = place;
  }, []);

  const reading =
    history.state === "reading" || (routineList.items === null && !routineList.failed);
  const complete = !reading && history.state === "read" && !routineList.failed;
  const unread = corrections.state === "loading" || corrections.state === "failed";
  const failures = [
    ...(history.state === "failed"
      ? [{ text: t.myExercisesHistoryFailed, kind: history.failure }]
      : []),
    ...(routineList.failed
      ? [{ text: t.myExercisesRoutinesFailed, kind: routineList.failure ?? "unknown" }]
      : []),
    ...(corrections.state === "failed"
      ? [{ text: t.musclesListLoadFailed, kind: "unknown" as const }]
      : []),
  ];

  /** What the list is, said again whenever it changes; nothing when it could be wrong. */
  const summary = () => {
    if (reading) return t.myExercisesReading;
    if (corrections.state === "loading") return t.musclesLoading;
    if (!complete) return "";
    if (all.length === 0) return t.myExercisesNone;
    if (!filtered) return t.myExercisesCount(all.length);
    if (shown.length === 0) return t.allRecognised;
    return unread ? "" : t.notRecognisedCount(shown.length);
  };

  return (
    <main className={accountStyles.page}>
      <header className={accountStyles.header}>
        <div className={helpButtonClass.titleGroup}>
          <h1 ref={headingRef} tabIndex={-1} className={accountStyles.title}>
            {t.myExercises}
          </h1>
          <HelpButton topic="myExercises" />
        </div>
        <button className={accountStyles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>
      <p className={styles.intro}>{t.myExercisesIntro}</p>

      <UnsavedMuscles
        unsaved={corrections.unsaved}
        nameOf={(refused) => exercises.find(({ key }) => key === refused)?.name}
        // Until all is read, one that is not listed may still come.
        others={reading ? undefined : (count) => t.musclesUnsavedUnlisted(count)}
        onDismiss={corrections.dismiss}
        onDismissed={() => {
          headingRef.current?.focus();
        }}
      />

      {failures.length > 0 && (
        <div className={styles.failures}>
          {failures.map(({ text, kind }) => {
            const reason = storeFailureReason(t, kind);
            return (
              <p key={text} className={accountStyles.error} role="alert">
                {reason === null ? text : `${text} ${reason}`}
              </p>
            );
          })}
          <button
            type="button"
            className={accountStyles.back}
            onClick={() => {
              if (history.state === "failed") readAgain();
              // Each does nothing unless its read failed.
              routineList.retry();
              corrections.retry();
              // This button goes with the failures.
              headingRef.current?.focus();
            }}
          >
            {t.tryAgain}
          </button>
        </div>
      )}

      {all.length > 0 && (
        <label className={styles.filter}>
          <input
            ref={filterRef}
            type="checkbox"
            className={styles.mark}
            checked={filtered}
            onChange={(event) => {
              setFiltered(event.target.checked);
            }}
          />
          {t.onlyNotRecognised}
        </label>
      )}
      <p className={styles.summary} role="status">
        {summary()}
      </p>

      {shown.length > 0 && (
        <ul className={exerciseListClass}>
          {shown.map((exercise, index) => {
            const { key, name, muscles } = exercise;
            const id = idOf(exercise);
            return (
              <ExerciseRow
                key={id}
                id={id}
                index={index}
                name={name}
                editable={key !== ""}
                muscles={muscles}
                unread={unread}
                pencils={pencils.current}
                onEdit={onEdit}
                onLost={onLost}
              />
            );
          })}
        </ul>
      )}

      {editing !== null && (
        <MuscleCorrectionDialog
          view={{ kind: "sheet", name: editing, from: "page" }}
          resolve={resolve}
          corrections={corrections}
          onView={() => {
            setEditing(null);
          }}
        />
      )}
    </main>
  );
}

interface ExerciseRowProps {
  id: string;
  index: number;
  name: string;
  editable: boolean;
  muscles: ResolvedMuscles | undefined;
  unread: boolean;
  pencils: Map<string, HTMLButtonElement>;
  onEdit: (name: string, place: FocusPlace) => void;
  onLost: (place: FocusPlace) => void;
}

/** Drawn again only when its own exercise or place changes: there may be hundreds. */
const ExerciseRow = memo(function ExerciseRow({
  id,
  index,
  name,
  editable,
  muscles,
  unread,
  pencils,
  onEdit,
  onLost,
}: ExerciseRowProps) {
  return (
    <ExerciseItem name={name} muscles={muscles} unread={unread}>
      {editable && (
        <TrackedPencil
          name={name}
          id={id}
          buttons={pencils}
          onLost={() => {
            onLost({ id, index });
          }}
          onEdit={() => {
            onEdit(name, { id, index });
          }}
        />
      )}
    </ExerciseItem>
  );
});
