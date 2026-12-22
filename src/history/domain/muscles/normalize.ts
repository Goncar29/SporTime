/**
 * An exercise's name as the muscle dictionary matches it (muscle-map D4): lowercase, without
 * accents or other marks, and its words separated by single spaces, any punctuation or other
 * symbol counting as a space. It is a key for matching, never shown.
 *
 * Not the routines' `muscleKey`, which only tidies a name for storing it.
 */
export function muscleKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
