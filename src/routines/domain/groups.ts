/**
 * Supersets and circuits (S1-S4, D2): exercises of one stage done back to back for a number of
 * rounds, resting only after each round. Limits mirror ROUTINE_LIMITS (a test checks they agree);
 * they live here so this module needs only types from routine.ts.
 */
export const GROUP_LIMITS = {
  /** Contiguous exercises of one stage, at most a whole stage. */
  exercises: { min: 2, max: 15 },
  /** As many rounds as an exercise may have sets. */
  rounds: { min: 1, max: 20 },
  /** After each round, like an exercise's rest. */
  restSeconds: { min: 0, max: 3_600 },
  /** Stages a routine holds, so the highest stage index is 9. */
  stages: 10,
} as const;

/** At most 7 groups of 2 in each of 10 stages of 15 exercises. */
const MAX_GROUPS = GROUP_LIMITS.stages * Math.floor(GROUP_LIMITS.exercises.max / 2);

/**
 * A group of a routine, by position: exercises `first` to `last`, both included, of the stage at
 * `stage`, counting from 0. Kept in a routine-level list (D1), ordered by stage and first exercise,
 * never two sharing an exercise. Inside a group each exercise's own rest is not used (S4).
 */
export interface ExerciseGroup {
  stage: number;
  first: number;
  last: number;
  rounds: number;
  restSeconds: number;
}

/** What makes a group invalid, checked in this order; "missing" is an unknown group index. */
export type GroupError = "stage" | "range" | "size" | "rounds" | "rest" | "overlap" | "missing";

export type GroupResult<T> = { ok: true; value: T } | { ok: false; error: GroupError };

/** Anything with stages of exercises and maybe groups: a routine, a draft or the editor's form. */
export interface Grouped {
  stages: readonly { exercises: readonly unknown[] }[];
  groups?: ExerciseGroup[];
}

const INDEX = "(?:1[0-4]|[0-9])";
const REST = "(?:3600|3[0-5][0-9][0-9]|[12][0-9]{3}|[1-9][0-9]{0,2}|0)";
const ENTRY = `[0-9]:${INDEX}-${INDEX}:(?:20|1[0-9]|[1-9]):${REST}`;

/**
 * How a routine stores its groups (D1), without anchors, as `firestore/firestore.rules` will
 * check it: `stage:first-last:rounds:rest` for each group, joined by ';', like
 * `0:0-1:3:90;2:3-5:4:60`. Numbers are written without leading zeros, the stage is 0 to 9, the
 * exercises 0 to 14, rounds 1 to 20 and the rest 0 to 3600 seconds. The pattern cannot tell
 * whether a group fits its stage or overlaps another; reading a routine drops such groups,
 * including one whose first or last exercise is past the end of its stage (never clamped).
 */
export const STORED_GROUPS = `${ENTRY}(?:;${ENTRY}){0,${MAX_GROUPS - 1}}`;

const STORED_GROUPS_PATTERN = new RegExp(`^(?:${STORED_GROUPS})$`);

const byPosition = (a: ExerciseGroup, b: ExerciseGroup) => a.stage - b.stage || a.first - b.first;

/** The stored string of `groups`, in order; empty when there are none (the key is left out). */
export function encodeGroups(groups: readonly ExerciseGroup[]): string {
  return [...groups]
    .sort(byPosition)
    .map(
      ({ stage, first, last, rounds, restSeconds }) =>
        `${stage}:${first}-${last}:${rounds}:${restSeconds}`,
    )
    .join(";");
}

/**
 * The groups a stored string holds, unchecked against the stages; null when the string is not
 * exactly the stored shape, so a malformed string loses every group and never an exercise.
 */
export function decodeGroups(text: unknown): ExerciseGroup[] | null {
  if (typeof text !== "string" || !STORED_GROUPS_PATTERN.test(text)) return null;
  return text.split(";").map((entry) => {
    const [stage, range, rounds, restSeconds] = entry.split(":") as [
      string,
      string,
      string,
      string,
    ];
    const [first, last] = range.split("-") as [string, string];
    return {
      stage: Number(stage),
      first: Number(first),
      last: Number(last),
      rounds: Number(rounds),
      restSeconds: Number(restSeconds),
    };
  });
}

const intIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

const overlaps = (a: ExerciseGroup, b: ExerciseGroup) =>
  a.stage === b.stage && a.first <= b.last && b.first <= a.last;

/**
 * Why `group` cannot be one of a routine with these stages and `others` groups, or null when it
 * can. The group at `ignore` in `others` is the one being changed, so it is not compared.
 */
export function groupError(
  stages: Grouped["stages"],
  others: readonly ExerciseGroup[],
  group: ExerciseGroup,
  ignore?: number,
): Exclude<GroupError, "missing"> | null {
  const { exercises, rounds, restSeconds } = GROUP_LIMITS;
  if (!intIn(group.stage, 0, stages.length - 1)) return "stage";
  const count = stages[group.stage]!.exercises.length;
  if (
    !intIn(group.first, 0, count - 1) ||
    !intIn(group.last, 0, count - 1) ||
    group.first > group.last
  ) {
    return "range";
  }
  if (!intIn(group.last - group.first + 1, exercises.min, exercises.max)) return "size";
  if (!intIn(group.rounds, rounds.min, rounds.max)) return "rounds";
  if (!intIn(group.restSeconds, restSeconds.min, restSeconds.max)) return "rest";
  if (others.some((other, index) => index !== ignore && overlaps(other, group))) return "overlap";
  return null;
}

/**
 * The valid groups of untrusted data for these stages, in order: anything that is not a valid
 * group is dropped, and of two overlapping groups the one earlier in order is kept.
 */
export function sanitizeGroups(stages: Grouped["stages"], raw: unknown): ExerciseGroup[] {
  if (!Array.isArray(raw)) return [];
  const candidates = raw.flatMap((item): ExerciseGroup[] => {
    if (typeof item !== "object" || item === null) return [];
    const { stage, first, last, rounds, restSeconds } = item as Record<string, unknown>;
    const group = { stage, first, last, rounds, restSeconds } as ExerciseGroup;
    return groupError(stages, [], group) === null ? [group] : [];
  });
  const kept: ExerciseGroup[] = [];
  for (const group of candidates.sort(byPosition)) {
    if (groupError(stages, kept, group) === null) kept.push(group);
  }
  return kept;
}

/**
 * The groups of the stage at `stage`, by their first exercise, however `groups` lists them, so
 * the view, the editor and a training show them in the same order (routine-groups T7).
 */
export function stageGroups(
  groups: readonly ExerciseGroup[] | undefined,
  stage: number,
): ExerciseGroup[] {
  return (groups ?? []).filter((group) => group.stage === stage).sort(byPosition);
}

/**
 * A group's letter by its place among its stage's `groups`, however they are listed: A for the
 * one starting first, B for the next one… The view, the editor and a training all use it.
 */
export function groupLetter(
  groups: readonly ExerciseGroup[] | undefined,
  group: ExerciseGroup,
): string {
  const before = (groups ?? []).filter(
    (other) => other.stage === group.stage && other.first < group.first,
  );
  return String.fromCharCode(65 + before.length);
}

/** The index in `routine.groups` of the group holding that exercise, or -1. */
export function groupAt(routine: Grouped, stage: number, exercise: number): number {
  return (routine.groups ?? []).findIndex(
    (group) => group.stage === stage && group.first <= exercise && exercise <= group.last,
  );
}

/** `routine` with these groups, in order, dropping any left with fewer than 2 exercises. */
function withGroups<T extends Grouped>(routine: T, groups: readonly ExerciseGroup[]): T {
  const { groups: _old, ...rest } = routine;
  const kept = groups
    .filter((group) => group.last - group.first + 1 >= GROUP_LIMITS.exercises.min)
    .sort(byPosition);
  return (kept.length > 0 ? { ...rest, groups: kept } : rest) as T;
}

function withExercises<T extends Grouped>(
  routine: T,
  stageIndex: number,
  exercises: readonly unknown[],
): T["stages"] {
  return routine.stages.map((stage, index) =>
    index === stageIndex ? { ...stage, exercises } : stage,
  ) as T["stages"];
}

/**
 * Moves an exercise one place up (-1) or down (1) within its stage (S8, D3), one step at a time so
 * every step is reversible and groups stay valid:
 * - next to an exercise of the same group, or both ungrouped, the two swap places;
 * - at the edge of its group, moving outwards, it leaves the group and stays in place (a group
 *   left with one exercise is dropped);
 * - ungrouped next to a group, moving towards it, it joins the group and stays in place.
 * Past either end of the stage, or for an unknown exercise, nothing changes.
 */
export function moveExercise<T extends Grouped>(
  routine: T,
  stage: number,
  exercise: number,
  direction: -1 | 1,
): T {
  const exercises = routine.stages[stage]?.exercises;
  const target = exercise + direction;
  if (!exercises || exercise < 0 || exercise >= exercises.length) return routine;
  if (target < 0 || target >= exercises.length) return routine;
  const groups = routine.groups ?? [];
  const own = groupAt(routine, stage, exercise);
  const next = groupAt(routine, stage, target);
  if (own === next) {
    const swapped = [...exercises];
    [swapped[exercise], swapped[target]] = [swapped[target], swapped[exercise]];
    return { ...routine, stages: withExercises(routine, stage, swapped) };
  }
  if (own !== -1) {
    return withGroups(
      routine,
      groups.map((group, index) =>
        index !== own
          ? group
          : direction === 1
            ? { ...group, last: exercise - 1 }
            : { ...group, first: exercise + 1 },
      ),
    );
  }
  return withGroups(
    routine,
    groups.map((group, index) =>
      index !== next
        ? group
        : direction === 1
          ? { ...group, first: exercise }
          : { ...group, last: exercise },
    ),
  );
}

/**
 * Removes an exercise (D3): its group loses it, later groups of the stage shift up, and a group
 * left with one exercise is dropped. Nothing changes for an unknown exercise.
 */
export function removeExercise<T extends Grouped>(routine: T, stage: number, exercise: number): T {
  const exercises = routine.stages[stage]?.exercises;
  if (!exercises || exercise < 0 || exercise >= exercises.length) return routine;
  const removed = {
    ...routine,
    stages: withExercises(
      routine,
      stage,
      exercises.filter((_, index) => index !== exercise),
    ),
  };
  return withGroups(
    removed,
    (routine.groups ?? []).map((group) =>
      group.stage !== stage || group.last < exercise
        ? group
        : {
            ...group,
            first: group.first > exercise ? group.first - 1 : group.first,
            last: group.last - 1,
          },
    ),
  );
}

/** Removes a stage with its groups; later stages' groups follow their stage. */
export function removeStage<T extends Grouped>(routine: T, stage: number): T {
  if (stage < 0 || stage >= routine.stages.length) return routine;
  const removed = { ...routine, stages: routine.stages.filter((_, index) => index !== stage) };
  return withGroups(
    removed,
    (routine.groups ?? []).flatMap((group) =>
      group.stage === stage
        ? []
        : group.stage > stage
          ? [{ ...group, stage: group.stage - 1 }]
          : [group],
    ),
  );
}

/** Adds a group, refused when invalid or sharing an exercise with another (D3: never split). */
export function addGroup<T extends Grouped>(routine: T, group: ExerciseGroup): GroupResult<T> {
  const groups = routine.groups ?? [];
  const error = groupError(routine.stages, groups, group);
  return error
    ? { ok: false, error }
    : { ok: true, value: withGroups(routine, [...groups, group]) };
}

/** Changes the group at `index`: its exercises, rounds or rest, refused as addGroup refuses. */
export function updateGroup<T extends Grouped>(
  routine: T,
  index: number,
  group: ExerciseGroup,
): GroupResult<T> {
  const groups = routine.groups ?? [];
  if (index < 0 || index >= groups.length) return { ok: false, error: "missing" };
  const error = groupError(routine.stages, groups, group, index);
  return error
    ? { ok: false, error }
    : {
        ok: true,
        value: withGroups(
          routine,
          groups.map((old, i) => (i === index ? group : old)),
        ),
      };
}

/** Removes the group at `index`; its exercises stay where they are, ungrouped. */
export function removeGroup<T extends Grouped>(routine: T, index: number): T {
  const groups = routine.groups ?? [];
  if (index < 0 || index >= groups.length) return routine;
  return withGroups(
    routine,
    groups.filter((_, i) => i !== index),
  );
}
