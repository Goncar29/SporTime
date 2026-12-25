import type { Routine } from "../../../routines/domain/routine";
import { isRoutineSession, type HistoryEntry } from "../historyEntry";
import { muscleKey } from "./normalize";

/** One of the user's exercises, as "My exercises" lists it (muscle-map D13). */
export interface UserExercise {
  /** What its muscles are corrected by; empty for a name without letters or digits (D8). */
  key: string;
  /** The name used most recently of those that share the key. */
  name: string;
}

/**
 * Every distinct exercise of the user's routines and history (muscle-map T4b, D13), in the
 * alphabetical order of `locale`. One for each key, as a correction applies to all the names that
 * share it; names with an empty key share nothing, so each is one.
 *
 * A session's names were used when it finished. A routine only says when it was created, so its
 * names count from then, even one written in a later edit.
 */
export function userExercises(
  routines: readonly Routine[],
  entries: readonly HistoryEntry[],
  locale: string,
): UserExercise[] {
  /** The same few names come in every session, so each is normalized once. */
  const keys = new Map<string, string>();
  const latest = new Map<string, UserExercise & { usedAt: number }>();
  const use = (name: string | undefined, usedAt: number) => {
    if (name === undefined) return;
    let key = keys.get(name);
    if (key === undefined) {
      key = muscleKey(name);
      keys.set(name, key);
    }
    // No key has punctuation, so a name without one cannot be taken for another's.
    const id = key === "" ? `!${name}` : key;
    const known = latest.get(id);
    if (known === undefined || usedAt > known.usedAt) latest.set(id, { key, name, usedAt });
  };
  for (const { stages, createdAt } of routines) {
    for (const { exercises } of stages) for (const { name } of exercises) use(name, createdAt);
  }
  for (const entry of entries) {
    if (!isRoutineSession(entry)) continue;
    for (const { name } of entry.exercises) use(name, entry.finishedAt);
  }
  const collator = new Intl.Collator(locale);
  return [...latest.values()]
    .map(({ key, name }) => ({ key, name }))
    .sort((a, b) => collator.compare(a.name, b.name));
}
