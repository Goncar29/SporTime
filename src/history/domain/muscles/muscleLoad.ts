import type { RoutineSessionDraft } from "../routineSession";
import { MUSCLE_GROUPS, type ExerciseMuscles, type MuscleGroupId } from "./muscleGroups";
import { muscleKey } from "./normalize";

/** An exercise of a session and how many sets of it were done. */
export interface ExerciseSets {
  name: string;
  sets: number;
}

export type MuscleRole = "primary" | "secondary";

/** An exercise that worked a group, how many sets, and whether the group was primary (D5). */
export interface MuscleContribution extends ExerciseSets {
  role: MuscleRole;
}

export interface MuscleLoad {
  /** Each group's sets: 1 per set where it is primary, 0.5 where secondary (D3); 0 when unworked. */
  weights: Record<MuscleGroupId, number>;
  /** Each group's exercises, in the session's order; empty when unworked. */
  contributions: Record<MuscleGroupId, MuscleContribution[]>;
  /** The exercises with no muscles, which color nothing (D4), in the session's order. */
  unassigned: ExerciseSets[];
}

const WEIGHT: Record<MuscleRole, number> = { primary: 1, secondary: 0.5 };

function byGroup<T>(value: (group: MuscleGroupId) => T): Record<MuscleGroupId, T> {
  return Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, value(group)])) as Record<
    MuscleGroupId,
    T
  >;
}

/**
 * The exercises with sets done, once each: exercises whose names normalize alike are the same,
 * their sets added up under the first one's name.
 */
function merged(exercises: readonly ExerciseSets[]): ExerciseSets[] {
  const byKey = new Map<string, ExerciseSets>();
  // Also by the name as written, so each is normalized once: a week may repeat it by the thousand.
  const byName = new Map<string, ExerciseSets>();
  for (const { name, sets } of exercises) {
    if (sets <= 0) continue;
    let exercise = byName.get(name);
    if (exercise === undefined) {
      const key = muscleKey(name);
      exercise = byKey.get(key) ?? { name, sets: 0 };
      byName.set(name, exercise);
      byKey.set(key, exercise);
    }
    exercise.sets += sets;
  }
  return [...byKey.values()];
}

/**
 * The named exercises of several routine sessions and their sets done, as if done in one: a week's,
 * for instance. Ready for `sessionMuscleLoad`, whose weights are then the sum of the sessions'.
 */
export function exercisesOfSessions(
  sessions: readonly Pick<RoutineSessionDraft, "exercises">[],
): ExerciseSets[] {
  // An exercise without a name has nothing to guess its muscles from, nor to be listed by.
  return merged(
    sessions.flatMap(({ exercises }) =>
      exercises.flatMap(({ name, sets }) =>
        name === undefined ? [] : [{ name, sets: sets.length }],
      ),
    ),
  );
}

/** A routine session's named exercises and their sets done, ready for `sessionMuscleLoad`. */
export function exercisesOfSession(
  session: Pick<RoutineSessionDraft, "exercises">,
): ExerciseSets[] {
  return exercisesOfSessions([session]);
}

/** How much a session worked each muscle group, and by which exercises (D3, D5). */
export function sessionMuscleLoad(
  exercises: readonly ExerciseSets[],
  resolve: (name: string) => ExerciseMuscles | undefined,
): MuscleLoad {
  const weights = byGroup(() => 0);
  const contributions = byGroup<MuscleContribution[]>(() => []);
  const unassigned: ExerciseSets[] = [];
  for (const exercise of merged(exercises)) {
    const muscles = resolve(exercise.name);
    const roles = new Map<MuscleGroupId, MuscleRole>();
    for (const group of muscles?.primary ?? []) roles.set(group, "primary");
    for (const group of muscles?.secondary ?? [])
      if (!roles.has(group)) roles.set(group, "secondary");
    if (roles.size === 0) {
      unassigned.push(exercise);
      continue;
    }
    for (const [group, role] of roles) {
      weights[group] += WEIGHT[role] * exercise.sets;
      contributions[group].push({ ...exercise, role });
    }
  }
  return { weights, contributions, unassigned };
}

/** Each group's weight from 0 to 1 against the session's highest; all 0 when nothing was worked. */
export function toLevels({ weights }: Pick<MuscleLoad, "weights">): Record<MuscleGroupId, number> {
  const max = Math.max(...MUSCLE_GROUPS.map((group) => weights[group]));
  return byGroup((group) => (max > 0 ? weights[group] / max : 0));
}
