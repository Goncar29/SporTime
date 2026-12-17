import { exerciseKey } from "../../history/domain/progress";
import { ROUTINE_LIMITS, type Routine } from "./routine";

/** How many exercise names the editor suggests at most. */
export const MAX_EXERCISE_SUGGESTIONS = 200;

/**
 * The exercise names already used (T5, S7), once each, so a new exercise can take the same name
 * instead of a near copy: "Press banca" and "press  banca" are one (exerciseKey), spelled as the
 * newest routine has it. `routines` come newest first, as the library lists them; only the newest
 * names are kept, sorted in the language's order.
 */
export function exerciseNameSuggestions(routines: readonly Routine[], locale: string): string[] {
  const names = new Map<string, string>();
  for (const routine of routines) {
    for (const stage of routine.stages) {
      for (const { name } of stage.exercises) {
        if (name === undefined) continue;
        const key = exerciseKey(name);
        if (key !== "" && !names.has(key)) names.set(key, name);
      }
    }
  }
  const collator = new Intl.Collator(locale);
  return [...names.values()].slice(0, MAX_EXERCISE_SUGGESTIONS).sort(collator.compare);
}

/** What the editor starts a new routine from: a copy of another one (T6, S8). */
export type RoutineTemplate = Pick<Routine, "name" | "notes" | "stages" | "groups">;

/**
 * A copy of `routine` to save as a new one of one's own (T6, S8): named with `suffix`, like
 * "Push (copy)", the name shortened to fit the limit, counted in UTF-16 units as
 * normalizeRoutineName does and never splitting a character. Its stages are copied too, and it has
 * no id, creation time or sender: it gets its own when saved.
 */
export function duplicateRoutine(routine: Routine, suffix: string): RoutineTemplate {
  const room = ROUTINE_LIMITS.nameLength - suffix.length - 1;
  let base = routine.name;
  if (base.length > room) {
    base = base.slice(0, Math.max(room, 0));
    // Half of a character left at the end is dropped.
    if (/[\uD800-\uDBFF]$/.test(base)) base = base.slice(0, -1);
    base = base.trimEnd();
  }
  return {
    name: base === "" ? suffix : `${base} ${suffix}`,
    ...(routine.notes === undefined ? {} : { notes: routine.notes }),
    stages: routine.stages.map((stage) => ({
      ...stage,
      exercises: stage.exercises.map((exercise) => ({ ...exercise })),
    })),
    // Its supersets and circuits too (feature 7), as copies.
    ...(routine.groups === undefined
      ? {}
      : { groups: routine.groups.map((group) => ({ ...group })) }),
  };
}
