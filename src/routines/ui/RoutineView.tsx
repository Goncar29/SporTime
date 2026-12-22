import { useId, useState, type ReactNode } from "react";
import { isolate } from "../../i18n/messages/isolate";
import { HelpButton } from "../../help/ui/HelpButton";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import {
  formatReps,
  formatRest,
  linkHost,
  normalizeLink,
  type Exercise,
  senderName,
  type Routine,
  type Sender,
  type Stage,
} from "../domain/routine";
import { groupLetter, stageGroups, type ExerciseGroup } from "../domain/groups";
import { ReceivedFrom } from "./ReceivedFrom";
import styles from "./RoutineView.module.css";

interface RoutineViewProps {
  routine: Routine;
  errors: readonly string[];
  onBack: () => void;
  onEdit: (routine: Routine) => void;
  onRemove: (routine: Routine) => void;
  /** Starts training the routine (T2, S1); without it, no Train button is offered. */
  onTrain?: (routine: Routine) => void;
  /** Opens the editor on a copy, saved as a new routine (T6, S8); without it, no Duplicate button. */
  onDuplicate?: (routine: Routine) => void;
  /** Opens sending a copy to contacts; without it, no Share button is offered. */
  onShare?: (routine: Routine) => void;
  /**
   * Blocks the sender of a received routine (T27), after confirming; without it, or for one's own
   * routine, no Block button is offered.
   */
  onBlock?: (sender: Sender) => void;
  /** The sender of this received routine is blocked: said instead of offering to block them. */
  senderBlocked?: boolean;
}

/** A sender's name, or null when it shows nothing, and email, each isolated for a message. */
function wordsFor(sender: Sender): readonly [string | null, string] {
  const name = senderName(sender);
  return [name === null ? null : isolate(name), isolate(sender.email)];
}

/** Shown in a cell the exercise leaves empty. */
const EMPTY = "—";

/**
 * A routine to read: its notes, then a table per stage. Nothing here can be changed. Every text the
 * routine holds may have been written by a contact who sent it, so each is isolated: `<bdi>` where
 * it is shown, U+2068/U+2069 in accessible names and the dialog title.
 */
export function RoutineView({
  routine,
  errors,
  onBack,
  onEdit,
  onRemove,
  onShare,
  onDuplicate,
  onTrain,
  onBlock,
  senderBlocked = false,
}: RoutineViewProps) {
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const [confirmingBlock, setConfirmingBlock] = useState(false);
  const sender = routine.receivedFrom;
  // The sender's own name (null when it shows nothing) and verified email, isolated: they wrote it.
  const senderWords = sender && wordsFor(sender);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <bdi>{routine.name}</bdi>
        </h1>
        <button type="button" className={styles.back} onClick={onBack}>
          {t.back}
        </button>
      </header>

      {errors.map((error) => (
        <p key={error} className={styles.error} role="alert">
          {error}
        </p>
      ))}

      {routine.receivedFrom && (
        <p className={styles.sender}>
          <ReceivedFrom sender={routine.receivedFrom} />
        </p>
      )}

      {senderWords && senderBlocked && (
        <p className={styles.sender}>
          <bdi>{t.senderBlocked(...senderWords)}</bdi>
        </p>
      )}
      {senderWords && onBlock && !senderBlocked && (
        <button
          type="button"
          className={styles.block}
          onClick={() => {
            setConfirmingBlock(true);
          }}
        >
          <bdi>{t.blockSender(...senderWords)}</bdi>
        </button>
      )}

      {routine.notes !== undefined && (
        <p className={styles.notes}>
          <bdi>{routine.notes}</bdi>
        </p>
      )}

      {onTrain && (
        <button
          type="button"
          className={styles.train}
          aria-label={t.trainRoutine(isolate(routine.name))}
          onClick={() => {
            onTrain(routine);
          }}
        >
          {t.train}
        </button>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.action}
          aria-label={t.editRoutine(isolate(routine.name))}
          onClick={() => {
            onEdit(routine);
          }}
        >
          {t.edit}
        </button>
        {onDuplicate && (
          <button
            type="button"
            className={styles.action}
            aria-label={t.duplicateRoutine(isolate(routine.name))}
            onClick={() => {
              onDuplicate(routine);
            }}
          >
            {t.duplicate}
          </button>
        )}
        <button
          type="button"
          className={styles.action}
          aria-label={t.deleteRoutine(isolate(routine.name))}
          onClick={() => {
            setConfirming(true);
          }}
        >
          {t.confirmDelete}
        </button>
        {onShare && (
          <button
            type="button"
            className={styles.action}
            aria-label={t.shareRoutine(isolate(routine.name))}
            onClick={() => {
              onShare(routine);
            }}
          >
            {t.share}
          </button>
        )}
      </div>

      {routine.stages.length === 0 && <p className={styles.empty}>{t.noStagesYet}</p>}
      {routine.stages.map((stage, index) => (
        <StageTable
          key={index}
          stage={stage}
          position={index + 1}
          groups={stageGroups(routine.groups, index)}
        />
      ))}

      {confirming && (
        <ConfirmDialog
          title={t.confirmDeleteRoutine(isolate(routine.name))}
          onConfirm={() => {
            setConfirming(false);
            onRemove(routine);
          }}
          onCancel={() => {
            setConfirming(false);
          }}
        />
      )}

      {confirmingBlock && sender && senderWords && onBlock && (
        <ConfirmDialog
          title={t.confirmBlockSender(...senderWords)}
          message={t.blockSenderNote}
          confirmLabel={t.blockAction}
          onConfirm={() => {
            setConfirmingBlock(false);
            onBlock(sender);
          }}
          onCancel={() => {
            setConfirmingBlock(false);
          }}
        />
      )}
    </main>
  );
}

type Column = "reps" | "rest" | "weight";

interface StageTableProps {
  stage: Stage;
  position: number;
  /** The stage's supersets and circuits, by their first exercise (S1, S2; stageGroups). */
  groups: readonly ExerciseGroup[];
}

/** Where an exercise stands in its group, like A1; only for a grouped exercise. */
interface Placement {
  tag: string;
}

/** A link safe to open and the site it goes to. */
interface SafeLink {
  href: string;
  host: string;
}

/**
 * Checked again here: only a safe https link to a named site ever becomes something to open, never
 * one to the local network a routine stored before it was refused may still hold.
 */
function safeLink({ link }: Exercise): SafeLink | undefined {
  const href = link === undefined ? undefined : normalizeLink(link);
  return typeof href === "string" ? { href, host: linkHost(href) } : undefined;
}

function StageTable({ stage, position, groups }: StageTableProps) {
  const { t, language } = useI18n();
  /** The group holding each exercise, or undefined. */
  const groupOf = stage.exercises.map((_, index) =>
    groups.find((group) => group.first <= index && index <= group.last),
  );
  const headingId = useId();
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1, useGrouping: false });

  const columns: {
    id: Column;
    label: string;
    /** Shown instead of the label on a phone too narrow for it. */
    short?: string;
    value: (exercise: Exercise, grouped: boolean) => string;
  }[] = [
    { id: "reps", label: t.reps, short: t.repsShort, value: (exercise) => formatReps(exercise) },
    {
      id: "rest",
      label: t.restTime,
      // D2: inside a group an exercise's own rest is not used, so it is not shown.
      value: ({ restSeconds }, grouped) =>
        restSeconds === undefined || grouped ? "" : formatRest(restSeconds),
    },
    {
      id: "weight",
      label: t.weight,
      value: ({ weight, weightUnit }) =>
        weight === undefined ? "" : `${number.format(weight)} ${weightUnit ?? "kg"}`,
    },
  ];
  // A column no exercise of the stage fills only takes room on a narrow screen.
  const shown = columns.filter((column) =>
    stage.exercises.some(
      (exercise, index) => column.value(exercise, groupOf[index] !== undefined) !== "",
    ),
  );
  const rowsOf = (from: number, to: number, letter?: string) =>
    stage.exercises
      .slice(from, to + 1)
      .map((exercise, offset) => (
        <ExerciseRows
          key={from + offset}
          exercise={exercise}
          columns={shown}
          placement={letter === undefined ? undefined : { tag: `${letter}${offset + 1}` }}
        />
      ));
  // Ungrouped exercises in one body each run, as before; each group in a body of its own, under
  // a header row with its rounds and rest (S3, S4).
  const bodies: ReactNode[] = [];
  let next = 0;
  for (const group of groups) {
    if (group.first > next) {
      bodies.push(<tbody key={`plain:${next}`}>{rowsOf(next, group.first - 1)}</tbody>);
    }
    const letter = groupLetter(groups, group);
    const title = t.groupTitle(group.last - group.first + 1, letter);
    bodies.push(
      <tbody key={`group:${group.first}`} className={styles.groupBody}>
        <tr className={styles.groupHeader}>
          <th scope="rowgroup" colSpan={shown.length + 1}>
            {t.groupSummary(title, group.rounds, formatRest(group.restSeconds))}
          </th>
        </tr>
        {rowsOf(group.first, group.last, letter)}
      </tbody>,
    );
    next = group.last + 1;
  }
  if (next < stage.exercises.length) {
    bodies.push(<tbody key={`plain:${next}`}>{rowsOf(next, stage.exercises.length - 1)}</tbody>);
  }

  const heading = (
    <h2 id={headingId} className={styles.stageTitle}>
      {stage.name === undefined ? t.stageNumber(position) : <bdi>{stage.name}</bdi>}
    </h2>
  );

  return (
    <section className={styles.stage}>
      {groups.length === 0 ? (
        heading
      ) : (
        // A stage with a group explains supersets beside its title, outside the table, so the
        // group's header row reads as before (feature-help D2).
        <div className={styles.stageHeading}>
          {heading}
          <HelpButton topic="supersets" />
        </div>
      )}
      {stage.notes !== undefined && (
        <p className={styles.stageNotes}>
          <bdi>{stage.notes}</bdi>
        </p>
      )}
      {stage.exercises.length > 0 && (
        // On the narrowest phones the table scrolls on its own, never the page.
        <div className={styles.tableScroll}>
          <table className={styles.table} aria-labelledby={headingId}>
            <thead>
              <tr>
                <th scope="col">{t.exerciseColumn}</th>
                {shown.map((column) => (
                  <th key={column.id} scope="col" className={styles.narrow}>
                    {column.short === undefined || column.short === column.label ? (
                      column.label
                    ) : (
                      <>
                        <span className={styles.fullLabel}>{column.label}</span>
                        <span className={styles.shortLabel} aria-hidden="true">
                          {column.short}
                        </span>
                      </>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            {bodies}
          </table>
        </div>
      )}
    </section>
  );
}

interface ExerciseRowsProps {
  exercise: Exercise;
  columns: readonly { id: Column; value: (exercise: Exercise, grouped: boolean) => string }[];
  /** Its place in a group, shown before its name; undefined when it is not grouped. */
  placement?: Placement;
}

/**
 * An exercise's row, its link as a small icon right after its name (no column of its own, so a
 * stage with links has the same columns as one without), and its notes on a full-width row right
 * below when it has any.
 */
function ExerciseRows({ exercise, columns, placement }: ExerciseRowsProps) {
  const { t } = useI18n();
  const link = safeLink(exercise);
  const cells = columns.length + 1;
  return (
    <>
      <tr className={exercise.notes === undefined ? undefined : styles.withNotes}>
        <td className={styles.name}>
          <span className={styles.nameLine}>
            {placement !== undefined && (
              <>
                <span className={styles.groupTag}>{placement.tag}</span>{" "}
              </>
            )}
            {exercise.name === undefined ? EMPTY : <bdi>{exercise.name}</bdi>}
            {link !== undefined && (
              <a
                className={styles.link}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                title={link.host}
                aria-label={
                  exercise.name === undefined
                    ? t.viewLinkTo(link.host)
                    : t.viewExerciseLink(link.host, isolate(exercise.name))
                }
              >
                {/* An "open in a new tab" arrow: the name says what it opens. */}
                <svg
                  className={styles.linkIcon}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 4h6v6" />
                  <path d="M20 4 10 14" />
                  <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                </svg>
              </a>
            )}
          </span>
        </td>
        {columns.map((column) => (
          <td key={column.id} className={styles.narrow}>
            {column.value(exercise, placement !== undefined) || EMPTY}
          </td>
        ))}
      </tr>
      {exercise.notes !== undefined && (
        <tr>
          <td className={styles.exerciseNotes} colSpan={cells}>
            <bdi>{exercise.notes}</bdi>
          </td>
        </tr>
      )}
    </>
  );
}
