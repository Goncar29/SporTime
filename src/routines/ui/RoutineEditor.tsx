import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { HelpButton, helpButtonClass } from "../../help/ui/HelpButton";
import { Tip } from "../../help/ui/Tip";
import { muscleKey } from "../../history/domain/muscles/normalize";
import { muscleResolver } from "../../history/domain/muscles/resolveMuscles";
import { MusclesLine } from "../../history/ui/muscleMap/ExerciseMuscles";
import { MuscleCorrectionDialog } from "../../history/ui/muscleMap/MuscleCorrectionDialog";
import { UnsavedMuscles } from "../../history/ui/muscleMap/UnsavedMuscles";
import type { ExerciseCorrections } from "../../history/ui/muscleMap/useExerciseCorrections";
import { isolate } from "../../i18n/messages/isolate";
import { useI18n } from "../../i18n/ui/I18nProvider";
import {
  ROUTINE_LIMITS,
  WEIGHT_UNITS,
  formatReps,
  formatRest,
  isLocalLink,
  normalizeLink,
  normalizeRoutineName,
  parseRepsInput,
  parseRestInput,
  parseRoutine,
  parseWeightInput,
  type Exercise,
  type Routine,
  type RoutineDraft,
  type WeightUnit,
} from "../domain/routine";
import {
  GROUP_LIMITS,
  addGroup,
  groupAt,
  groupError,
  groupLetter,
  moveExercise,
  removeExercise,
  removeGroup,
  removeStage,
  stageGroups,
  updateGroup,
  type ExerciseGroup,
  type GroupError,
  type GroupResult,
} from "../domain/groups";
import type { RoutineTemplate } from "../domain/routineHelpers";
import styles from "./RoutineEditor.module.css";

/** What the user typed for one exercise; every field may stay empty. */
interface ExerciseForm {
  key: number;
  name: string;
  reps: string;
  rest: string;
  weight: string;
  unit: WeightUnit;
  notes: string;
  link: string;
}

interface StageForm {
  key: number;
  name: string;
  notes: string;
  exercises: ExerciseForm[];
}

/**
 * A group as the editor keeps it (S1-S4): its place, and its rounds and rest as typed. `rounds`
 * and `restSeconds` hold the last valid values; the typed text is what is checked and saved.
 */
interface GroupForm extends ExerciseGroup {
  roundsText: string;
  restText: string;
}

/** Stages and groups together, so the domain's helpers keep the groups valid (D3). */
interface EditorForm {
  stages: StageForm[];
  groups?: GroupForm[];
}

/** A new group's rounds, as S3's example, and rest, as the exercise rest's suggestion. */
const NEW_GROUP = { rounds: 3, restSeconds: 90 } as const;

const groupForm = (group: ExerciseGroup): GroupForm => ({
  ...group,
  roundsText: String(group.rounds),
  restText: formatRest(group.restSeconds),
});

/** Typed rounds as a number, NaN when not a whole number, so the domain refuses it. */
const parseRounds = (text: string) => (/^\s*\d{1,3}\s*$/.test(text) ? Number(text) : Number.NaN);

/** A group's typed rest in seconds; it is required, so empty is NaN too. */
const parseGroupRest = (text: string) => parseRestInput(text) ?? Number.NaN;

/** The group with its typed rounds and rest, as the domain checks and the routine stores it. */
const typedGroup = ({ stage, first, last, roundsText, restText }: GroupForm): ExerciseGroup => ({
  stage,
  first,
  last,
  rounds: parseRounds(roundsText),
  restSeconds: parseGroupRest(restText),
});

/** The letter of the group at `index` within its stage, as the view and a training show it. */
const letterOf = (groups: readonly ExerciseGroup[], index: number) =>
  groupLetter(groups, groups[index]!);

interface RoutineEditorProps {
  /** The routine to edit, or null to create one. */
  routine: Routine | null;
  /**
   * What a new routine starts from, like a copy of another one (T6, S8); ignored when editing.
   * It is saved as a new routine of one's own, created when saved.
   */
  template?: RoutineTemplate;
  /**
   * Exercise names already used, suggested on each exercise's name (T5, S7); without any, none is.
   */
  exerciseNames?: readonly string[];
  /**
   * The muscles the user set for their exercises (muscle-map D13), shown under each name and
   * corrected at once, apart from the routine; without it, no muscles are shown.
   */
  corrections?: ExerciseCorrections | undefined;
  /** Called with the routine as stored: empty exercises and stages left out. */
  onSave: (draft: RoutineDraft) => void;
  onCancel: () => void;
}

const NO_CORRECTIONS: ExerciseCorrections["list"] = [];

const exerciseForm = (key: number, exercise?: Exercise): ExerciseForm => ({
  key,
  name: exercise?.name ?? "",
  reps: exercise ? formatReps(exercise) : "",
  rest: exercise?.restSeconds === undefined ? "" : formatRest(exercise.restSeconds),
  weight: exercise?.weight === undefined ? "" : String(exercise.weight),
  unit: exercise?.weightUnit ?? "kg",
  notes: exercise?.notes ?? "",
  link: exercise?.link ?? "",
});

const fieldErrors = (exercise: ExerciseForm) => ({
  reps: parseRepsInput(exercise.reps) === null,
  rest: parseRestInput(exercise.rest) === null,
  weight: parseWeightInput(exercise.weight) === null,
  link: normalizeLink(exercise.link) === null,
});

/** The typed exercise in the routine's shape; only called once every field reads. */
function toExercise(form: ExerciseForm): Exercise {
  const weight = parseWeightInput(form.weight) ?? undefined;
  return {
    name: form.name,
    ...parseRepsInput(form.reps),
    restSeconds: parseRestInput(form.rest) ?? undefined,
    weight,
    weightUnit: weight === undefined ? undefined : form.unit,
    notes: form.notes,
    link: normalizeLink(form.link) ?? undefined,
  };
}

/** Creates or edits a routine: its name, notes and stages, each with optional exercises. */
export function RoutineEditor({
  routine,
  template,
  exerciseNames,
  corrections,
  onSave,
  onCancel,
}: RoutineEditorProps) {
  const { t } = useI18n();
  const nextKey = useRef(0);
  const newKey = () => nextKey.current++;
  const start = routine ?? template;
  const [name, setName] = useState(start?.name ?? "");
  const [notes, setNotes] = useState(start?.notes ?? "");
  const [form, setForm] = useState<EditorForm>(() => {
    // A template may carry groups once copies keep them; a routine always may.
    const groups = (start as Partial<RoutineDraft> | undefined)?.groups ?? [];
    return {
      stages: (start?.stages ?? []).map((stage) => ({
        key: newKey(),
        name: stage.name ?? "",
        notes: stage.notes ?? "",
        exercises: stage.exercises.map((exercise) => exerciseForm(newKey(), exercise)),
      })),
      ...(groups.length > 0 ? { groups: groups.map(groupForm) } : {}),
    };
  });
  const { stages } = form;
  const groups = form.groups ?? [];
  /** Said to screen readers after a move (S8). */
  const [announcement, setAnnouncement] = useState("");
  /** A grouping the domain refused, shown in its stage. */
  const [refusal, setRefusal] = useState<{ stageKey: number; error: GroupError } | null>(null);

  // Controls that keep the focus when what they act on moves or changes (S8): the first of a list
  // of ids that exists and is enabled is focused after the next render.
  const controls = useRef(new Map<string, HTMLInputElement | HTMLButtonElement>());
  const pendingFocus = useRef<string[] | null>(null);
  const register = useCallback(
    (id: string, element: HTMLInputElement | HTMLButtonElement | null) => {
      if (element) controls.current.set(id, element);
      else controls.current.delete(id);
    },
    [],
  );
  const control = (id: string) => (element: HTMLInputElement | HTMLButtonElement | null) => {
    register(id, element);
  };
  // Not a layout effect: a dialog that closes gives the focus back in its cleanup, before this.
  useEffect(() => {
    const ids = pendingFocus.current;
    if (!ids) return;
    pendingFocus.current = null;
    for (const id of ids) {
      const element = controls.current.get(id);
      if (element && !element.disabled) {
        element.focus();
        return;
      }
    }
  });

  const corrected = corrections?.list ?? NO_CORRECTIONS;
  const resolve = useMemo(() => muscleResolver(corrected), [corrected]);
  /** The exercise whose muscles are open, and the ✎ they were opened from. */
  const [correcting, setCorrecting] = useState<{ name: string; opener: string } | null>(null);
  const openMuscles = useCallback((exerciseName: string, opener: string) => {
    setCorrecting({ name: exerciseName, opener });
  }, []);
  /** The exercises whose refused correction is already told, by key: once each, in its first row. */
  const told = new Set<string>();
  /** What is under an exercise's name: its muscles, and its correction if it was not saved. */
  const musclesOf = ({ key: rowKey, name: typed }: ExerciseForm) => {
    if (corrections === undefined) return null;
    const pencil = `muscles:${rowKey}`;
    const refused = corrections.unsaved.length === 0 ? "" : muscleKey(typed);
    const isFirst = refused !== "" && !told.has(refused);
    told.add(refused);
    return (
      <>
        <MusclesLine
          id={pencil}
          name={typed}
          resolve={resolve}
          state={corrections.state}
          onEdit={openMuscles}
          buttonRef={register}
        />
        {isFirst && (
          <UnsavedMuscles
            unsaved={corrections.unsaved.filter(({ key }) => key === refused)}
            nameOf={() => typed.trim()}
            onDismiss={corrections.dismiss}
            onDismissed={() => {
              controls.current.get(pencil)?.focus();
            }}
          />
        )}
      </>
    );
  };

  const suggestionsId = useId();
  const hasSuggestions = exerciseNames !== undefined && exerciseNames.length > 0;
  // Built once per list, not on every key typed.
  const suggestions = useMemo(
    () =>
      exerciseNames !== undefined && exerciseNames.length > 0 ? (
        <datalist id={suggestionsId}>
          {exerciseNames.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      ) : null,
    [exerciseNames, suggestionsId],
  );

  const validName = normalizeRoutineName(name);
  // The domain checks each group with its typed rounds and rest (D2).
  const groupErrors = groups.map((group, index) =>
    groupError(stages, groups, typedGroup(group), index),
  );
  const anyInvalid =
    stages.some((stage) =>
      stage.exercises.some((exercise) => Object.values(fieldErrors(exercise)).some(Boolean)),
    ) || groupErrors.some((error) => error !== null);
  const canSave = validName !== null && !anyInvalid;
  // The supersets tip (feature-help D3) goes in the first stage with exercises to group and no
  // group yet, so at most one is on screen; once dismissed it shows in none.
  const tipStage = stages.findIndex(
    (stage, index) => stage.exercises.length >= 2 && stageGroups(groups, index).length === 0,
  );

  const setStages = (change: (current: StageForm[]) => StageForm[]) => {
    setForm((current) => ({ ...current, stages: change(current.stages) }));
  };
  const changeStage = (key: number, change: (stage: StageForm) => StageForm) => {
    setStages((current) => current.map((stage) => (stage.key === key ? change(stage) : stage)));
  };
  const changeGroup = (index: number, change: Partial<GroupForm>) => {
    setForm((current) => ({
      ...current,
      groups: current.groups?.map((group, at) => (at === index ? { ...group, ...change } : group)),
    }));
  };

  const groupTitle = (inForm: EditorForm, index: number) => {
    const all = inForm.groups ?? [];
    const group = all[index]!;
    return t.groupTitle(group.last - group.first + 1, letterOf(all, index));
  };
  /** An exercise as buttons and messages name it: its isolated name, else its number. */
  const exerciseLabel = (exercise: ExerciseForm, position: number) => {
    const exerciseName = exercise.name.trim();
    return exerciseName ? isolate(exerciseName) : t.exerciseNumber(position);
  };

  const move = (stageIndex: number, exerciseIndex: number, direction: -1 | 1) => {
    const next = moveExercise(form, stageIndex, exerciseIndex, direction);
    if (next === form) return;
    const exercise = stages[stageIndex]!.exercises[exerciseIndex]!;
    const moved = next.stages[stageIndex]!.exercises;
    const position = moved.findIndex(({ key }) => key === exercise.key);
    const label = exerciseLabel(exercise, position + 1);
    const before = groupAt(form, stageIndex, exerciseIndex);
    setAnnouncement(
      position !== exerciseIndex
        ? t.exerciseMoved(label, position + 1, moved.length)
        : before !== -1
          ? t.exerciseLeftGroup(label, groupTitle(form, before))
          : t.exerciseJoinedGroup(label, groupTitle(next, groupAt(next, stageIndex, position))),
    );
    // Stays on the button pressed; at an end, where it is disabled, on the other one.
    const other = direction === 1 ? "up" : "down";
    const same = direction === 1 ? "down" : "up";
    pendingFocus.current = [`${same}:${exercise.key}`, `${other}:${exercise.key}`];
    setRefusal(null);
    setForm(next);
  };

  /** Applies a grouping, or shows why the domain refused it, in the stage. */
  const applyGrouping = (stageIndex: number, result: GroupResult<EditorForm>) => {
    const stageKey = stages[stageIndex]!.key;
    if (!result.ok) {
      setRefusal({ stageKey, error: result.error });
      return false;
    }
    setRefusal(null);
    setForm(result.value);
    return true;
  };

  /**
   * Groups an exercise with the next one (S1, S2): a new superset when neither is grouped, else
   * the group either is in grows to hold the other, and two groups become one.
   */
  const groupWithNext = (stageIndex: number, exerciseIndex: number) => {
    const own = groupAt(form, stageIndex, exerciseIndex);
    const next = groupAt(form, stageIndex, exerciseIndex + 1);
    let result: GroupResult<EditorForm>;
    if (own === -1 && next === -1) {
      result = addGroup(
        form,
        groupForm({
          stage: stageIndex,
          first: exerciseIndex,
          last: exerciseIndex + 1,
          ...NEW_GROUP,
        }),
      );
    } else if (own === -1) {
      result = updateGroup(form, next, { ...groups[next]!, first: exerciseIndex });
    } else if (next === -1) {
      result = updateGroup(form, own, { ...groups[own]!, last: exerciseIndex + 1 });
    } else {
      const joined = { ...groups[own]!, last: groups[next]!.last };
      const without = removeGroup(form, next);
      result = updateGroup(without, groupAt(without, stageIndex, exerciseIndex), joined);
    }
    if (!result.ok) {
      applyGrouping(stageIndex, result);
      return;
    }
    const grouped = result.value.groups ?? [];
    const index = groupAt(result.value, stageIndex, exerciseIndex);
    const firstKey = stages[stageIndex]!.exercises[grouped[index]!.first]!.key;
    // The button is gone once both are in one group: on to the group's rounds.
    pendingFocus.current = [`rounds:${firstKey}`];
    applyGrouping(stageIndex, result);
  };

  const ungroup = (index: number) => {
    const group = groups[index]!;
    const firstKey = stages[group.stage]!.exercises[group.first]!.key;
    pendingFocus.current = [`join:${firstKey}`];
    setRefusal(null);
    setForm(removeGroup(form, index));
  };
  const changeExercise = (stageKey: number, exerciseKey: number, change: Partial<ExerciseForm>) => {
    changeStage(stageKey, (stage) => ({
      ...stage,
      exercises: stage.exercises.map((exercise) =>
        exercise.key === exerciseKey ? { ...exercise, ...change } : exercise,
      ),
    }));
  };

  const save = () => {
    if (!canSave) return;
    // The domain drops blank text and empty exercises and stages, as storage does.
    const parsed = parseRoutine(routine?.id ?? "", {
      name,
      notes,
      createdAt: routine?.createdAt ?? Date.now(),
      // A received routine stays marked with who sent it, whatever is changed.
      receivedFrom: routine?.receivedFrom,
      stages: stages.map((stage) => ({
        name: stage.name,
        notes: stage.notes,
        exercises: stage.exercises.map(toExercise),
      })),
      // By the editor's positions: groups follow the empty exercises and stages left out.
      groups: groups.map(typedGroup),
    });
    if (!parsed) return;
    const { id: _id, ...draft } = parsed;
    onSave(draft);
  };

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={helpButtonClass.titleGroup}>
          <h1 className={styles.title}>{routine ? t.editRoutineTitle : t.newRoutine}</h1>
          {/* One "?" for the routine and its supersets, each in its own section (feature-help S5, D8). */}
          <HelpButton topics={["routines", "supersets"]} />
        </div>
      </header>

      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className={styles.field}>
          <span className={styles.label}>{t.routineName}</span>
          <input
            className={styles.input}
            required
            maxLength={ROUTINE_LIMITS.nameLength}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t.routineNotes}</span>
          <textarea
            className={styles.textarea}
            rows={3}
            maxLength={ROUTINE_LIMITS.notesLength}
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
          />
        </label>

        {stages.map((stage, stageIndex) => {
          const stageName = stage.name.trim();
          // A received routine's stage name was written by its sender: always isolated.
          const stageLabel = stageName ? isolate(stageName) : t.stageNumber(stageIndex + 1);
          return (
            <fieldset key={stage.key} className={styles.stage}>
              <legend className={styles.stageTitle}>
                {stageName ? <bdi>{stageName}</bdi> : stageLabel}
              </legend>
              <div className={styles.stageHeader}>
                <label className={styles.field}>
                  <span className={styles.label}>{t.stageName}</span>
                  <input
                    className={styles.input}
                    maxLength={ROUTINE_LIMITS.stageNameLength}
                    placeholder={t.stageNumber(stageIndex + 1)}
                    value={stage.name}
                    onChange={(event) => {
                      const value = event.target.value;
                      changeStage(stage.key, (current) => ({ ...current, name: value }));
                    }}
                  />
                </label>
                <button
                  type="button"
                  className={styles.remove}
                  aria-label={t.removeStage(stageLabel)}
                  onClick={() => {
                    setRefusal(null);
                    setForm((current) =>
                      removeStage(
                        current,
                        current.stages.findIndex(({ key }) => key === stage.key),
                      ),
                    );
                  }}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>{t.stageNotes}</span>
                <textarea
                  className={styles.textarea}
                  rows={2}
                  maxLength={ROUTINE_LIMITS.notesLength}
                  value={stage.notes}
                  onChange={(event) => {
                    const value = event.target.value;
                    changeStage(stage.key, (current) => ({ ...current, notes: value }));
                  }}
                />
              </label>

              {(() => {
                const count = stage.exercises.length;
                const canGroupAt = (exerciseIndex: number) => {
                  const own = groupAt(form, stageIndex, exerciseIndex);
                  const sameAsNext =
                    own !== -1 && own === groupAt(form, stageIndex, exerciseIndex + 1);
                  return exerciseIndex < count - 1 && !sameAsNext;
                };
                const row = (exerciseIndex: number, tag?: string) => {
                  const exercise = stage.exercises[exerciseIndex]!;
                  return (
                    <ExerciseRow
                      key={exercise.key}
                      position={exerciseIndex + 1}
                      label={exerciseLabel(exercise, exerciseIndex + 1)}
                      tag={tag}
                      exercise={exercise}
                      muscles={musclesOf(exercise)}
                      suggestionsId={hasSuggestions ? suggestionsId : undefined}
                      control={(id) => control(`${id}:${exercise.key}`)}
                      canMoveUp={exerciseIndex > 0}
                      canMoveDown={exerciseIndex < count - 1}
                      canGroupWithNext={canGroupAt(exerciseIndex)}
                      onMove={(direction) => {
                        move(stageIndex, exerciseIndex, direction);
                      }}
                      onGroupWithNext={() => {
                        groupWithNext(stageIndex, exerciseIndex);
                      }}
                      onChange={(change) => {
                        changeExercise(stage.key, exercise.key, change);
                      }}
                      onRemove={() => {
                        setRefusal(null);
                        setForm((current) => removeExercise(current, stageIndex, exerciseIndex));
                      }}
                    />
                  );
                };
                const items: ReactNode[] = [];
                for (let index = 0; index < count; index++) {
                  const groupIndex = groupAt(form, stageIndex, index);
                  if (groupIndex === -1) {
                    items.push(row(index));
                    // The supersets tip (D3), right below the first "Group with next" it is about.
                    if (stageIndex === tipStage && index === 0) {
                      items.push(
                        <Tip
                          key="tip"
                          id="supersets-editor"
                          text={t.help.tips.supersets}
                          onDismiss={() => {
                            controls.current.get(`join:${stage.exercises[0]!.key}`)?.focus();
                          }}
                        />,
                      );
                    }
                    continue;
                  }
                  const group = groups[groupIndex]!;
                  const letter = letterOf(groups, groupIndex);
                  const firstKey = stage.exercises[group.first]!.key;
                  const rows: ReactNode[] = [];
                  for (let at = group.first; at <= group.last; at++) {
                    rows.push(row(at, `${letter}${at - group.first + 1}`));
                  }
                  items.push(
                    <GroupBox
                      key={`group:${firstKey}`}
                      group={group}
                      title={groupTitle(form, groupIndex)}
                      error={groupErrors[groupIndex] ?? null}
                      roundsRef={control(`rounds:${firstKey}`)}
                      onChange={(change) => {
                        changeGroup(groupIndex, change);
                      }}
                      onUngroup={() => {
                        ungroup(groupIndex);
                      }}
                    >
                      {rows}
                    </GroupBox>,
                  );
                  index = group.last;
                }
                return items;
              })()}

              {refusal?.stageKey === stage.key && (
                <p className={styles.fieldError} role="alert">
                  {t.groupErrors[refusal.error]}
                </p>
              )}

              <button
                type="button"
                className={styles.add}
                disabled={stage.exercises.length >= ROUTINE_LIMITS.exercisesPerStage}
                onClick={() => {
                  const key = newKey();
                  changeStage(stage.key, (current) => ({
                    ...current,
                    exercises: [...current.exercises, exerciseForm(key)],
                  }));
                }}
              >
                {t.addExercise}
              </button>
            </fieldset>
          );
        })}

        <button
          type="button"
          className={styles.add}
          disabled={stages.length >= ROUTINE_LIMITS.stages}
          onClick={() => {
            const key = newKey();
            const exerciseKey = newKey();
            setStages((current) => [
              ...current,
              { key, name: "", notes: "", exercises: [exerciseForm(exerciseKey)] },
            ]);
          }}
        >
          {t.addStage}
        </button>

        {suggestions}

        <p className={styles.visuallyHidden} role="status">
          {announcement}
        </p>

        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onCancel}>
            {t.cancel}
          </button>
          <button type="submit" className={styles.save} disabled={!canSave}>
            {routine ? t.saveChanges : t.saveRoutine}
          </button>
        </div>
      </form>

      {/* Outside the form: sending the sheet's own would otherwise save the routine too. */}
      {corrections !== undefined && correcting !== null && (
        <MuscleCorrectionDialog
          view={{ kind: "sheet", name: correcting.name, from: "page" }}
          resolve={resolve}
          corrections={corrections}
          onView={() => {
            pendingFocus.current = [correcting.opener];
            setCorrecting(null);
          }}
        />
      )}
    </main>
  );
}

interface GroupBoxProps {
  group: GroupForm;
  title: string;
  /** Why the domain refuses the group as typed, or null. */
  error: GroupError | null;
  roundsRef: (element: HTMLInputElement | null) => void;
  onChange: (change: Partial<GroupForm>) => void;
  onUngroup: () => void;
  /** The group's exercises. */
  children: ReactNode;
}

/** A superset or circuit (S1-S4): a box around its exercises, with its rounds and rest. */
function GroupBox({
  group,
  title,
  error,
  roundsRef,
  onChange,
  onUngroup,
  children,
}: GroupBoxProps) {
  const { t } = useI18n();
  const id = useId();
  const roundsInvalid = error === "rounds";
  const restInvalid = error === "rest";
  const otherError = error !== null && !roundsInvalid && !restInvalid;
  const { rounds, restSeconds } = GROUP_LIMITS;

  return (
    <fieldset className={styles.group}>
      <legend className={styles.groupTitle}>{title}</legend>
      <div className={styles.groupSettings}>
        <label className={styles.field}>
          <span className={styles.label}>{t.groupRounds}</span>
          <input
            ref={roundsRef}
            className={styles.input}
            inputMode="numeric"
            placeholder={String(NEW_GROUP.rounds)}
            maxLength={3}
            value={group.roundsText}
            aria-invalid={roundsInvalid}
            aria-describedby={roundsInvalid ? `${id}-rounds` : undefined}
            onChange={(event) => {
              const text = event.target.value;
              const value = parseRounds(text);
              onChange({
                roundsText: text,
                ...(value >= rounds.min && value <= rounds.max ? { rounds: value } : {}),
              });
            }}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t.groupRest}</span>
          <input
            className={styles.input}
            placeholder={formatRest(NEW_GROUP.restSeconds)}
            maxLength={20}
            value={group.restText}
            aria-invalid={restInvalid}
            aria-describedby={restInvalid ? `${id}-rest` : undefined}
            onChange={(event) => {
              const text = event.target.value;
              const value = parseGroupRest(text);
              onChange({
                restText: text,
                ...(value >= restSeconds.min && value <= restSeconds.max
                  ? { restSeconds: value }
                  : {}),
              });
            }}
            onBlur={() => {
              const value = parseRestInput(group.restText);
              if (typeof value === "number") onChange({ restText: formatRest(value) });
            }}
          />
        </label>
        <button
          type="button"
          className={styles.ungroup}
          aria-label={t.ungroupNamed(title)}
          onClick={onUngroup}
        >
          {t.ungroup}
        </button>
      </div>
      {roundsInvalid && (
        <p id={`${id}-rounds`} className={styles.fieldError}>
          {t.groupErrors.rounds}
        </p>
      )}
      {restInvalid && (
        <p id={`${id}-rest`} className={styles.fieldError}>
          {t.groupErrors.rest}
        </p>
      )}
      {otherError && (
        <p className={styles.fieldError} role="alert">
          {t.groupErrors[error]}
        </p>
      )}
      {children}
    </fieldset>
  );
}

interface ExerciseRowProps {
  position: number;
  /** How buttons name the exercise: its isolated name, else its number. */
  label: string;
  /** Its place in a group, like A1; only for a grouped exercise. */
  tag?: string;
  exercise: ExerciseForm;
  /** Its muscles, under its name. */
  muscles: ReactNode;
  /** The list of names the exercise's name suggests, if any. */
  suggestionsId?: string;
  /** Registers a button that keeps the focus across moves: "up", "down" or "join". */
  control: (id: string) => (element: HTMLButtonElement | null) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canGroupWithNext: boolean;
  onMove: (direction: -1 | 1) => void;
  onGroupWithNext: () => void;
  onChange: (change: Partial<ExerciseForm>) => void;
  onRemove: () => void;
}

function ExerciseRow({
  position,
  label,
  tag,
  exercise,
  muscles,
  suggestionsId,
  control,
  canMoveUp,
  canMoveDown,
  canGroupWithNext,
  onMove,
  onGroupWithNext,
  onChange,
  onRemove,
}: ExerciseRowProps) {
  const { t } = useI18n();
  const id = useId();
  const errors = fieldErrors(exercise);
  // D2: inside a group the exercise's own rest is not used; it is kept, and says so.
  const restDescription =
    [errors.rest ? `${id}-rest` : "", tag === undefined ? "" : `${id}-rest-unused`]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <fieldset
      className={tag === undefined ? styles.exercise : `${styles.exercise} ${styles.grouped}`}
    >
      <legend className={styles.exerciseTitle}>
        {tag === undefined ? t.exerciseNumber(position) : `${t.exerciseNumber(position)} · ${tag}`}
      </legend>
      <div className={styles.exerciseHeader}>
        <label className={styles.field}>
          <span className={styles.label}>{t.exerciseName}</span>
          <input
            className={styles.input}
            maxLength={ROUTINE_LIMITS.exerciseNameLength}
            list={suggestionsId}
            value={exercise.name}
            onChange={(event) => {
              onChange({ name: event.target.value });
            }}
          />
        </label>
        <button
          type="button"
          className={styles.remove}
          aria-label={t.removeExercise(position)}
          onClick={onRemove}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {muscles}

      <div className={styles.numbers}>
        <label className={styles.field}>
          <span className={styles.label}>{t.reps}</span>
          <input
            className={styles.input}
            inputMode="text"
            placeholder="8 - 10"
            maxLength={20}
            value={exercise.reps}
            aria-invalid={errors.reps}
            aria-describedby={errors.reps ? `${id}-reps` : undefined}
            onChange={(event) => {
              onChange({ reps: event.target.value });
            }}
            onBlur={() => {
              const reps = parseRepsInput(exercise.reps);
              if (reps) onChange({ reps: formatReps(reps) });
            }}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t.restTime}</span>
          <input
            className={styles.input}
            placeholder={formatRest(90)}
            maxLength={20}
            value={exercise.rest}
            aria-invalid={errors.rest}
            aria-describedby={restDescription}
            onChange={(event) => {
              onChange({ rest: event.target.value });
            }}
            onBlur={() => {
              const rest = parseRestInput(exercise.rest);
              if (typeof rest === "number") onChange({ rest: formatRest(rest) });
            }}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t.weight}</span>
          <input
            className={styles.input}
            inputMode="decimal"
            placeholder="62.5"
            maxLength={20}
            value={exercise.weight}
            aria-invalid={errors.weight}
            aria-describedby={errors.weight ? `${id}-weight` : undefined}
            onChange={(event) => {
              onChange({ weight: event.target.value });
            }}
          />
        </label>
        <div className={styles.units} role="group" aria-label={t.weightUnit}>
          {WEIGHT_UNITS.map((unit) => (
            <button
              key={unit}
              type="button"
              className={styles.unit}
              aria-pressed={exercise.unit === unit}
              onClick={() => {
                onChange({ unit });
              }}
            >
              {unit}
            </button>
          ))}
        </div>
      </div>

      {errors.reps && (
        <p id={`${id}-reps`} className={styles.fieldError}>
          {t.invalidReps}
        </p>
      )}
      {errors.rest && (
        <p id={`${id}-rest`} className={styles.fieldError}>
          {t.invalidRest}
        </p>
      )}
      {tag !== undefined && (
        <p id={`${id}-rest-unused`} className={styles.hint}>
          {t.restNotUsedInGroup}
        </p>
      )}
      {errors.weight && (
        <p id={`${id}-weight`} className={styles.fieldError}>
          {t.invalidWeight}
        </p>
      )}

      <label className={styles.field}>
        <span className={styles.label}>{t.exerciseNotes}</span>
        <input
          className={styles.input}
          maxLength={ROUTINE_LIMITS.exerciseNotesLength}
          value={exercise.notes}
          onChange={(event) => {
            onChange({ notes: event.target.value });
          }}
        />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{t.exerciseLink}</span>
        <input
          className={styles.input}
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://…"
          value={exercise.link}
          aria-invalid={errors.link}
          aria-describedby={errors.link ? `${id}-link` : undefined}
          onChange={(event) => {
            onChange({ link: event.target.value });
          }}
        />
      </label>
      {errors.link && (
        <p id={`${id}-link`} className={styles.fieldError}>
          {/* A link to the local network may come from a routine stored before it was refused. */}
          {isLocalLink(exercise.link) ? t.localLink : t.invalidLink}
        </p>
      )}

      {/* Reordering (S8) and grouping (S1, S2), on their own row so they fit 320 px. */}
      <div className={styles.tools}>
        <button
          ref={control("up")}
          type="button"
          className={styles.move}
          aria-label={t.moveExerciseUp(label)}
          disabled={!canMoveUp}
          onClick={() => {
            onMove(-1);
          }}
        >
          <span aria-hidden="true">↑</span>
        </button>
        <button
          ref={control("down")}
          type="button"
          className={styles.move}
          aria-label={t.moveExerciseDown(label)}
          disabled={!canMoveDown}
          onClick={() => {
            onMove(1);
          }}
        >
          <span aria-hidden="true">↓</span>
        </button>
        {canGroupWithNext && (
          <button
            ref={control("join")}
            type="button"
            className={styles.join}
            aria-label={t.groupWithNextNamed(label)}
            onClick={onGroupWithNext}
          >
            {t.groupWithNext}
          </button>
        )}
      </div>
    </fieldset>
  );
}
