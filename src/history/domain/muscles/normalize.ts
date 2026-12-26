const LATIN = /\p{Script=Latin}/u;

/** Whether a value is a key `muscleKey` gives, of a name that has one: never empty. */
export const isExerciseKey = (value: unknown): value is string =>
  typeof value === "string" && value !== "" && muscleKey(value) === value;

/**
 * An exercise's name as the muscle dictionary matches it (muscle-map D4): lowercase, without the
 * accents of its Latin letters, and its words separated by single spaces, any punctuation or other
 * symbol counting as a space. It is a key for matching and storing (D8), never shown.
 *
 * Only Latin letters lose their marks: in other scripts a mark tells letters apart, as in Japanese
 * バ and ハ or the vowel signs of Hindi and Thai (D12 g). However its letters were composed, a name
 * has one key, written decomposed; so a key can be up to four times as long as its name.
 *
 * Not the routines' `normalizeExerciseName`, which only tidies a name for storing it.
 */
export function muscleKey(name: string): string {
  return (
    name
      // How a character is drawn, never which one it is.
      .replace(/\p{Variation_Selector}/gu, "")
      .normalize("NFD")
      // A mark on anything but a letter, like the one of a keycap, says nothing either.
      .replace(/(\p{L}?)(\p{M}+)/gu, (_all, letter: string, marks: string) =>
        letter === "" || LATIN.test(letter) ? letter : letter + marks,
      )
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
      .trim()
  );
}
