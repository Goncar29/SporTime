import type { ExerciseMuscles, MuscleGroupId } from "./muscleGroups";
import { muscleKey } from "./normalize";

interface Entry {
  /** Spanish and English words or phrases, matched as whole words of the name. */
  keywords: string[];
  primary: MuscleGroupId[];
  secondary?: MuscleGroupId[];
}

/**
 * The muscles of common gym exercises, guessed from their names (muscle-map D4). The first entry
 * with a keyword in the name wins, so an entry comes before any more generic one that would also
 * match its names: leg curl before curl, French press before the presses, and so on.
 */
const DICTIONARY: Entry[] = [
  // Full body
  {
    keywords: ["clean", "cargada", "snatch", "arrancada", "envion", "jerk"],
    primary: ["quadriceps", "glutes", "hamstrings", "trapezius"],
    secondary: ["deltoids", "lowerBack", "upperBack"],
  },
  {
    keywords: ["thruster"],
    primary: ["quadriceps", "glutes", "deltoids"],
    secondary: ["triceps", "abs"],
  },
  {
    keywords: ["burpee"],
    primary: ["chest", "quadriceps"],
    secondary: ["deltoids", "triceps", "abs", "glutes"],
  },
  {
    keywords: ["kettlebell swing", "kb swing", "swing"],
    primary: ["glutes", "hamstrings"],
    secondary: ["lowerBack", "abs"],
  },

  // Hips and lower back
  {
    keywords: [
      "peso muerto rumano",
      "rumano",
      "romanian",
      "rdl",
      "stiff leg",
      "piernas rigidas",
      "piernas rectas",
    ],
    primary: ["hamstrings", "glutes"],
    secondary: ["lowerBack"],
  },
  {
    keywords: ["good morning", "buenos dias"],
    primary: ["hamstrings", "lowerBack"],
    secondary: ["glutes"],
  },
  {
    keywords: ["peso muerto", "deadlift"],
    primary: ["glutes", "hamstrings", "lowerBack"],
    secondary: ["quadriceps", "trapezius", "upperBack", "forearms"],
  },
  {
    keywords: [
      "back extension",
      "extension lumbar",
      "lumbar",
      "hiperextension",
      "hyperextension",
      "superman",
    ],
    primary: ["lowerBack"],
    secondary: ["glutes", "hamstrings"],
  },
  {
    keywords: ["hip thrust", "glute bridge", "puente de gluteo", "puente"],
    primary: ["glutes"],
    secondary: ["hamstrings"],
  },
  {
    keywords: [
      "glute kickback",
      "patada de gluteo",
      "gluteo",
      "abductor",
      "abduccion",
      "abduction",
    ],
    primary: ["glutes"],
  },

  // Legs
  {
    keywords: ["bulgarian", "bulgara", "bulgaro", "split squat"],
    primary: ["quadriceps", "glutes"],
    secondary: ["hamstrings", "adductors"],
  },
  {
    keywords: ["front squat", "sentadilla frontal"],
    primary: ["quadriceps"],
    secondary: ["glutes", "abs", "upperBack"],
  },
  {
    keywords: ["leg press", "prensa"],
    primary: ["quadriceps"],
    secondary: ["glutes", "hamstrings", "adductors"],
  },
  {
    keywords: [
      "leg extension",
      "extension de cuadriceps",
      "cuadricep",
      "quadricep",
      "quad",
      "sillon",
    ],
    primary: ["quadriceps"],
  },
  {
    keywords: ["lunge", "zancada", "estocada", "step up", "subida al cajon"],
    primary: ["quadriceps", "glutes"],
    secondary: ["hamstrings", "adductors"],
  },
  {
    keywords: ["squat", "sentadilla", "goblet"],
    primary: ["quadriceps", "glutes"],
    secondary: ["hamstrings", "adductors", "lowerBack"],
  },
  {
    keywords: [
      "leg curl",
      "curl femoral",
      "curl de piernas",
      "femoral",
      "isquio",
      "isquiotibial",
      "hamstring",
      "nordic",
    ],
    primary: ["hamstrings"],
  },
  {
    keywords: ["adductor", "aductor", "adduction", "aduccion", "copenhagen"],
    primary: ["adductors"],
  },
  {
    keywords: ["calf", "calves", "gemelo", "pantorrilla", "elevacion de talon", "soleo"],
    primary: ["calves"],
  },
  {
    keywords: ["tibialis", "tibial"],
    primary: ["tibialis"],
  },

  // Core
  {
    keywords: [
      "russian twist",
      "giro ruso",
      "oblicuo",
      "oblique",
      "side plank",
      "plancha lateral",
      "woodchopper",
      "lenador",
    ],
    primary: ["obliques"],
    secondary: ["abs"],
  },
  {
    // Only with the rotation: rows, presses and squats are done with a landmine too.
    keywords: ["landmine rotacion", "rotacion landmine", "landmine rotation", "landmine twist"],
    primary: ["obliques"],
    secondary: ["abs", "deltoids"],
  },
  {
    keywords: [
      "crunch",
      "abdominal",
      "abs",
      "plancha",
      "plank",
      "sit up",
      "situp",
      "leg raise",
      "elevacion de piernas",
      "ab wheel",
      "rollout",
      "mountain climber",
      "escalador",
    ],
    primary: ["abs"],
    secondary: ["obliques"],
  },

  // Arms
  {
    keywords: [
      "press frances",
      "french press",
      "skull crusher",
      "rompecraneos",
      "triceps extension",
      "extension de triceps",
      "pushdown",
      "push down",
      "kickback",
      "patada de triceps",
      "tricep",
    ],
    primary: ["triceps"],
  },
  {
    keywords: ["close grip", "agarre cerrado", "press cerrado"],
    primary: ["triceps", "chest"],
    secondary: ["deltoids"],
  },
  {
    keywords: ["bench dip", "fondos en banco"],
    primary: ["triceps"],
    secondary: ["chest", "deltoids"],
  },
  {
    keywords: ["dip", "fondo", "paralelas"],
    primary: ["chest", "triceps"],
    secondary: ["deltoids"],
  },
  {
    // Only with "curl": Hammer is also a brand of machines, and a grip for rows and presses.
    keywords: [
      "hammer curl",
      "curl hammer",
      "curl biceps hammer",
      "curl martillo",
      "curl biceps martillo",
    ],
    primary: ["biceps", "forearms"],
  },
  {
    keywords: ["wrist curl", "curl de muneca", "antebrazo", "forearm"],
    primary: ["forearms"],
  },
  {
    keywords: ["farmer", "granjero"],
    primary: ["forearms", "trapezius"],
  },
  {
    keywords: ["curl", "bicep", "predicador", "preacher"],
    primary: ["biceps"],
    secondary: ["forearms"],
  },

  // Shoulders and trapezius
  {
    keywords: [
      "rear delt",
      "reverse fly",
      "reverse pec deck",
      "face pull",
      "pajaro",
      "deltoide posterior",
      "vuelo posterior",
      "aperturas invertidas",
    ],
    primary: ["deltoids"],
    secondary: ["upperBack", "trapezius"],
  },
  {
    keywords: ["upright row", "remo al menton"],
    primary: ["deltoids", "trapezius"],
  },
  {
    keywords: ["lateral raise", "elevacion lateral", "vuelo lateral"],
    primary: ["deltoids"],
    secondary: ["trapezius"],
  },
  {
    keywords: ["front raise", "elevacion frontal", "vuelo frontal"],
    primary: ["deltoids"],
  },
  {
    keywords: ["shrug", "encogimiento"],
    primary: ["trapezius"],
  },
  {
    keywords: [
      "overhead",
      "military press",
      "press militar",
      "shoulder press",
      "press de hombro",
      "hombro",
      "arnold",
      "push press",
      "ohp",
    ],
    primary: ["deltoids"],
    secondary: ["triceps", "trapezius"],
  },

  // Back
  {
    keywords: ["pull up", "pullup", "chin up", "chinup", "dominada"],
    primary: ["upperBack"],
    secondary: ["biceps", "forearms"],
  },
  {
    keywords: ["pulldown", "pull down", "jalon"],
    primary: ["upperBack"],
    secondary: ["biceps"],
  },
  {
    keywords: ["pullover", "pull over"],
    primary: ["upperBack", "chest"],
    secondary: ["triceps"],
  },
  {
    keywords: ["row", "remo"],
    primary: ["upperBack"],
    secondary: ["biceps", "trapezius", "deltoids"],
  },

  // Chest
  {
    keywords: ["fly", "flies", "flyes", "apertura", "cruce de poleas", "crossover", "mariposa"],
    primary: ["chest"],
    secondary: ["deltoids"],
  },
  {
    keywords: ["pec deck", "peck deck", "contractor", "butterfly"],
    primary: ["chest"],
    secondary: ["deltoids"],
  },
  {
    keywords: ["push up", "pushup", "flexion", "lagartija"],
    primary: ["chest"],
    secondary: ["triceps", "deltoids"],
  },
  {
    keywords: [
      "bench press",
      "incline bench",
      "incline press",
      "decline press",
      "dumbbell press",
      "chest press",
      "floor press",
      "press de banca",
      "press inclinado",
      "press declinado",
      "press con mancuernas",
      "press de pecho",
      "banca",
      "pecho",
    ],
    primary: ["chest"],
    secondary: ["triceps", "deltoids"],
  },

  // Last, so a row or a press done with a hammer grip is not taken for a curl
  {
    keywords: ["martillo"],
    primary: ["biceps", "forearms"],
  },
];

/** Words that do not tell exercises apart: "press de banca" and "press banca" are the same. */
const FILLER = new Set([
  "a",
  "al",
  "con",
  "de",
  "del",
  "el",
  "en",
  "la",
  "las",
  "los",
  "para",
  "por",
  "y",
  "and",
  "at",
  "in",
  "of",
  "on",
  "the",
  "to",
  "with",
]);

function words(name: string): string[] {
  return muscleKey(name)
    .split(" ")
    .filter((word) => word !== "" && !FILLER.has(word));
}

/** A keyword word matches the same word or its plural: "curl" matches "curls", "flexion" "flexiones". */
function sameWord(word: string, keyword: string): boolean {
  return word === keyword || word === `${keyword}s` || word === `${keyword}es`;
}

function containsPhrase(name: string[], phrase: string[]): boolean {
  for (let start = 0; start + phrase.length <= name.length; start++) {
    if (phrase.every((keyword, at) => sameWord(name[start + at]!, keyword))) return true;
  }
  return false;
}

const PATTERNS = DICTIONARY.map(({ keywords, primary, secondary = [] }) => ({
  phrases: keywords.map(words),
  primary,
  secondary,
}));

/** The muscles an exercise works, guessed from its name; undefined when it is not known. */
export function guessMuscles(name: string): ExerciseMuscles | undefined {
  const nameWords = words(name);
  if (nameWords.length === 0) return undefined;
  const found = PATTERNS.find(({ phrases }) =>
    phrases.some((phrase) => containsPhrase(nameWords, phrase)),
  );
  return found && { primary: [...found.primary], secondary: [...found.secondary] };
}
