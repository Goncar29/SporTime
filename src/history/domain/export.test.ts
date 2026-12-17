// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import type { BodyEntry } from "../../body/domain/bodyEntry";
import { defaultConfig, type WorkoutMode } from "../../workouts/domain/workout";
import {
  bodyExportFileName,
  buildBodyCsv,
  buildHistoryCsv,
  buildHistoryJson,
  exportFileName,
  localIsoWithOffset,
  type BodyCsvLabels,
  type ExportLabels,
} from "./export";
import type { HistoryEntry } from "./historyEntry";

// Local-time constructors only, and offsets computed from the same instant, so every case
// holds in any timezone.
const at = (year: number, month: number, date: number, hour = 18, minute = 30, ms = 0) =>
  new Date(year, month, date, hour, minute, 0, ms).getTime();

const pad = (value: number) => String(value).padStart(2, "0");

/** The offset the machine had at that instant, like `-03:00`. */
function offsetOf(ms: number): string {
  const minutes = -new Date(ms).getTimezoneOffset();
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const MODE_LABELS: Record<WorkoutMode, string> = {
  stopwatch: "Cronómetro",
  forTime: "For Time",
  amrap: "AMRAP",
  emom: "EMOM",
  tabata: "Tabata",
  intervals: "Intervalos",
};

const LABELS: ExportLabels = {
  columns: {
    date: "Fecha",
    type: "Tipo",
    name: "Nombre",
    exercise: "Ejercicio",
    set: "Serie",
    reps: "Reps",
    weight: "Peso",
    unit: "Unidad",
    duration: "Duración (s)",
  },
  routine: "Rutina",
  timer: "Temporizador",
  mode: (mode) => MODE_LABELS[mode],
};

const BOM = "\uFEFF";
const HEADER_ES = "Fecha,Tipo,Nombre,Ejercicio,Serie,Reps,Peso,Unidad,Duración (s)";

const routineEntry = (
  id: string,
  finishedAt: number,
  overrides: Partial<Extract<HistoryEntry, { routine: string }>> = {},
): HistoryEntry => ({
  id,
  routine: "Día A",
  exercises: [{ name: "Sentadilla", sets: [{ reps: 10, weight: 62.5, weightUnit: "kg" }] }],
  finishedAt,
  activeMs: 1_800_400,
  ...overrides,
});

const timerEntry = (
  id: string,
  finishedAt: number,
  mode: WorkoutMode = "tabata",
): HistoryEntry => ({
  id,
  config: defaultConfig(mode),
  finishedAt,
  activeMs: 239_600,
  marks: 3,
});

/**
 * The data rows as raw text, without the BOM, the header or the final line end. Only for exact
 * text checks on fixtures with no line end inside a field; read columns with `cells`.
 */
function rows(csv: string): string[] {
  expect(csv.startsWith(BOM)).toBe(true);
  expect(csv.endsWith("\r\n")).toBe(true);
  const lines = csv.slice(BOM.length, -2).split("\r\n");
  return lines.slice(1);
}

/**
 * RFC 4180 records: `,` between fields, CRLF between records, quoted fields with `""` for
 * a quote and line ends kept inside quotes. A bare `split(",")` would cut `"62,5"` in two.
 */
function parseCsv(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[index + 1] === '"') {
        field += '"';
        index++;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      record.push(field);
      field = "";
    } else if (char === "\r" && text[index + 1] === "\n") {
      record.push(field);
      records.push(record);
      record = [];
      field = "";
      index++;
    } else field += char;
  }
  record.push(field);
  records.push(record);
  return records;
}

/** The data rows split into fields, without the BOM, the header or the final line end. */
function cells(csv: string): string[][] {
  expect(csv.startsWith(BOM)).toBe(true);
  expect(csv.endsWith("\r\n")).toBe(true);
  return parseCsv(csv.slice(BOM.length, -2)).slice(1);
}

describe("parseCsv (test helper)", () => {
  it("keeps a quoted decimal comma, doubled quotes and an empty quoted field whole", () => {
    const row = 'd,Rutina,"Día ""A""","",1,10,"62,5",kg,1800';
    expect(row.split(",")).toHaveLength(10);
    expect(parseCsv(row)).toEqual([
      ["d", "Rutina", 'Día "A"', "", "1", "10", "62,5", "kg", "1800"],
    ]);
  });

  it("splits records on CRLF but keeps line ends inside quotes", () => {
    expect(parseCsv('a,"b\r\nc"\r\n"d\ne",f')).toEqual([
      ["a", "b\r\nc"],
      ["d\ne", "f"],
    ]);
  });
});

describe("localIsoWithOffset", () => {
  it("writes the local date and time with the machine's offset at that instant (D2)", () => {
    const ms = at(2026, 11, 9, 18, 30);
    expect(localIsoWithOffset(ms)).toBe(`2026-12-09T18:30:00${offsetOf(ms)}`);
  });

  it("adds milliseconds when asked (D3)", () => {
    const ms = at(2026, 0, 5, 7, 4, 9);
    expect(localIsoWithOffset(ms, { milliseconds: true })).toBe(
      `2026-01-05T07:04:00.009${offsetOf(ms)}`,
    );
  });

  it("keeps the local wall time on both sides of a clock change", () => {
    // Europe moves its clocks on 29 March 2026, the US on 8 March 2026.
    for (const date of [8, 29]) {
      for (const hour of [0, 23]) {
        const ms = at(2026, 2, date, hour, 30);
        expect(localIsoWithOffset(ms)).toBe(
          `2026-03-${pad(date)}T${pad(hour)}:30:00${offsetOf(ms)}`,
        );
      }
    }
  });

  it("names the offset in the ±HH:MM form, whatever the instant", () => {
    expect(localIsoWithOffset(at(2026, 6, 1))).toMatch(/[+-]\d{2}:\d{2}$/);
  });
});

describe("buildHistoryCsv", () => {
  it("starts with a BOM and the translated headers, ends lines with CRLF (S6, D1)", () => {
    const csv = buildHistoryCsv([], "es", LABELS);
    expect(csv).toBe(`${BOM}${HEADER_ES}\r\n`);
  });

  it("separates columns with ',' in Spanish too, so every spreadsheet app splits them (D1)", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, {
      exercises: [{ name: "Sentadilla", sets: [{ reps: 10, weight: 60, weightUnit: "kg" }] }],
    });
    expect(rows(buildHistoryCsv([entry], "es", LABELS))).toEqual([
      `2026-12-09T18:30:00${offsetOf(finishedAt)},Rutina,Día A,Sentadilla,1,10,60,kg,1800`,
    ]);
  });

  it("quotes a Spanish decimal comma weight and leaves whole numbers bare (D1)", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, {
      exercises: [
        {
          name: "Sentadilla",
          sets: [
            { reps: 10, weight: 62.5, weightUnit: "kg" },
            { reps: 8, weight: 135, weightUnit: "lb" },
          ],
        },
      ],
    });
    const date = `2026-12-09T18:30:00${offsetOf(finishedAt)}`;
    expect(rows(buildHistoryCsv([entry], "es", LABELS))).toEqual([
      `${date},Rutina,Día A,Sentadilla,1,10,"62,5",kg,1800`,
      `${date},Rutina,Día A,Sentadilla,2,8,135,lb,1800`,
    ]);
  });

  it("keeps a Spanish decimal weight whole in the weight column (D1)", () => {
    const csv = buildHistoryCsv([routineEntry("r1", at(2026, 11, 9))], "es", LABELS);
    const row = cells(csv)[0];
    expect(row?.[6]).toBe("62,5");
    expect(row?.[7]).toBe("kg");
  });

  it("uses ',' and a decimal point in English (D1)", () => {
    const finishedAt = at(2026, 11, 9);
    const labels = {
      ...LABELS,
      columns: { ...LABELS.columns, duration: "Duration (s)" },
      routine: "Routine",
    };
    const csv = buildHistoryCsv([routineEntry("r1", finishedAt)], "en", labels);
    const [header, ...data] = csv.slice(BOM.length, -2).split("\r\n");
    expect(header).toBe("Fecha,Tipo,Nombre,Ejercicio,Serie,Reps,Peso,Unidad,Duration (s)");
    expect(data).toEqual([
      `2026-12-09T18:30:00${offsetOf(finishedAt)},Routine,Día A,Sentadilla,1,10,62.5,kg,1800`,
    ]);
  });

  it("gives one row per set, numbered from 1, with each set's unit (S3, D2)", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, {
      exercises: [
        {
          name: "Press",
          sets: [
            { reps: 8, weight: 40, weightUnit: "kg" },
            { reps: 6, weight: 95, weightUnit: "lb" },
          ],
        },
        { name: "Dominadas", sets: [{ reps: 12 }] },
      ],
    });
    const date = `2026-12-09T18:30:00${offsetOf(finishedAt)}`;
    expect(rows(buildHistoryCsv([entry], "es", LABELS))).toEqual([
      `${date},Rutina,Día A,Press,1,8,40,kg,1800`,
      `${date},Rutina,Día A,Press,2,6,95,lb,1800`,
      `${date},Rutina,Día A,Dominadas,1,12,,,1800`,
    ]);
  });

  it("keeps a set with nothing logged as a row with empty reps and weight (D2)", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, {
      exercises: [{ name: "Remo", sets: [{}, { weight: 20, weightUnit: "kg" }] }],
    });
    const date = `2026-12-09T18:30:00${offsetOf(finishedAt)}`;
    expect(rows(buildHistoryCsv([entry], "es", LABELS))).toEqual([
      `${date},Rutina,Día A,Remo,1,,,,1800`,
      `${date},Rutina,Día A,Remo,2,,20,kg,1800`,
    ]);
  });

  it("gives an exercise without sets one row with empty set columns (D2)", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, { exercises: [{ name: "Plancha", sets: [] }] });
    expect(rows(buildHistoryCsv([entry], "es", LABELS))).toEqual([
      `2026-12-09T18:30:00${offsetOf(finishedAt)},Rutina,Día A,Plancha,,,,,1800`,
    ]);
  });

  it("leaves the exercise column empty for an exercise without a name", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, { exercises: [{ sets: [{ reps: 5 }] }] });
    expect(rows(buildHistoryCsv([entry], "es", LABELS))).toEqual([
      `2026-12-09T18:30:00${offsetOf(finishedAt)},Rutina,Día A,,1,5,,,1800`,
    ]);
  });

  it("gives a timer session one row named by its mode, with empty exercise columns (D2)", () => {
    const finishedAt = at(2026, 11, 9, 7, 5);
    expect(rows(buildHistoryCsv([timerEntry("t1", finishedAt)], "es", LABELS))).toEqual([
      `2026-12-09T07:05:00${offsetOf(finishedAt)},Temporizador,Tabata,,,,,,240`,
    ]);
  });

  it("asks the labels for each timer mode's name (S6)", () => {
    const finishedAt = at(2026, 11, 9);
    const csv = buildHistoryCsv([timerEntry("t1", finishedAt, "intervals")], "es", LABELS);
    expect(cells(csv)[0]?.[2]).toBe("Intervalos");
  });

  it("writes the duration in whole seconds, rounded (D2)", () => {
    const finishedAt = at(2026, 11, 9);
    const durations = [0, 499, 500, 1_499, 61_500].map((activeMs) =>
      cells(buildHistoryCsv([routineEntry("r", finishedAt, { activeMs })], "es", LABELS))[0]?.at(
        -1,
      ),
    );
    expect(durations).toEqual(["0", "0", "1", "1", "62"]);
  });

  it("writes an edited session's rows like any other: no column for the edit (history-session-edit D4)", () => {
    const finishedAt = at(2026, 11, 9);
    expect(
      buildHistoryCsv(
        [routineEntry("r1", finishedAt, { editedAt: at(2026, 11, 10) })],
        "es",
        LABELS,
      ),
    ).toBe(buildHistoryCsv([routineEntry("r1", finishedAt)], "es", LABELS));
  });

  it("lists sessions newest first, whatever the given order (D2)", () => {
    const old = at(2026, 0, 1);
    const mid = at(2026, 5, 1);
    const recent = at(2026, 11, 1);
    const csv = buildHistoryCsv(
      [
        routineEntry("a", mid, { routine: "Mid" }),
        timerEntry("b", old),
        routineEntry("c", recent, { routine: "Recent" }),
      ],
      "es",
      LABELS,
    );
    expect(cells(csv).map((row) => row[2])).toEqual(["Recent", "Mid", "Tabata"]);
  });

  it("does not reorder the caller's list", () => {
    const entries = [routineEntry("a", at(2026, 0, 1)), routineEntry("b", at(2026, 5, 1))];
    buildHistoryCsv(entries, "es", LABELS);
    expect(entries.map(({ id }) => id)).toEqual(["a", "b"]);
  });

  it("quotes fields holding ';', ',', '\"' or a line end, doubling quotes (D1)", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, {
      routine: 'Día "A"; fuerza',
      exercises: [
        { name: "Press, banca", sets: [{ reps: 1 }] },
        { name: "Línea\nnueva", sets: [{ reps: 1 }] },
        { name: "Retorno\rcarro", sets: [{ reps: 1 }] },
      ],
    });
    const csv = buildHistoryCsv([entry], "es", LABELS);
    const date = `2026-12-09T18:30:00${offsetOf(finishedAt)}`;
    const name = '"Día ""A""; fuerza"';
    expect(csv.slice(BOM.length + HEADER_ES.length + 2)).toBe(
      [
        `${date},Rutina,${name},"Press, banca",1,1,,,1800`,
        `${date},Rutina,${name},"Línea\nnueva",1,1,,,1800`,
        `${date},Rutina,${name},"Retorno\rcarro",1,1,,,1800`,
        "",
      ].join("\r\n"),
    );
  });

  it("still quotes text holding ';', so a reader guessing ';' keeps the field whole (D1)", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, {
      routine: "Día A; fuerza",
      exercises: [{ name: "Press; banca", sets: [{ reps: 1 }] }],
    });
    expect(rows(buildHistoryCsv([entry], "es", LABELS))).toEqual([
      `2026-12-09T18:30:00${offsetOf(finishedAt)},Rutina,"Día A; fuerza","Press; banca",1,1,,,1800`,
    ]);
  });

  it("quotes a decimal weight in English only if it held the separator, which it never does", () => {
    const finishedAt = at(2026, 11, 9);
    const csv = buildHistoryCsv([routineEntry("r1", finishedAt)], "en", LABELS);
    expect(rows(csv)[0]).toContain(",62.5,kg,");
  });

  it("quotes translated headers and labels that hold a separator", () => {
    const labels: ExportLabels = {
      ...LABELS,
      columns: { ...LABELS.columns, duration: "Duración; s" },
      timer: 'Timer "x"',
    };
    const finishedAt = at(2026, 11, 9);
    const csv = buildHistoryCsv([timerEntry("t1", finishedAt)], "es", labels);
    const [header, row] = csv.slice(BOM.length, -2).split("\r\n");
    expect(header?.endsWith(',"Duración; s"')).toBe(true);
    expect(row).toBe(`2026-12-09T18:30:00${offsetOf(finishedAt)},"Timer ""x""",Tabata,,,,,,240`);
  });

  it("prefixes user text that starts with =, +, -, @, tab or CR with an apostrophe (D1)", () => {
    const finishedAt = at(2026, 11, 9);
    const starts = ["=SUM(A1)", "+1", "-2", "@cmd", "\tTab", "\rCR"];
    const entries = starts.map((name, index) =>
      routineEntry(`r${index}`, finishedAt - index, {
        routine: name,
        exercises: [{ name, sets: [{ reps: 1 }] }],
      }),
    );
    const csv = buildHistoryCsv(entries, "es", LABELS);
    const body = csv.slice(BOM.length + HEADER_ES.length + 2);
    const date = `2026-12-09T18:30:00${offsetOf(finishedAt)}`;
    expect(body.startsWith(`${date},Rutina,'=SUM(A1),'=SUM(A1),1,1,,,1800\r\n`)).toBe(true);
    expect(body).toContain(",Rutina,'+1,'+1,1,");
    expect(body).toContain(",Rutina,'-2,'-2,1,");
    expect(body).toContain(",Rutina,'@cmd,'@cmd,1,");
    expect(body).toContain(",Rutina,'\tTab,'\tTab,1,");
    expect(body).toContain(',Rutina,"\'\rCR","\'\rCR",1,');
  });

  it("leaves user text starting with other characters, and app text, unguarded (D1)", () => {
    const finishedAt = at(2026, 11, 9);
    const labels: ExportLabels = { ...LABELS, timer: "-Timer", mode: () => "=Mode" };
    const csv = buildHistoryCsv(
      [
        routineEntry("r1", finishedAt, {
          routine: "a=b",
          exercises: [{ name: "Peso -10", sets: [{ reps: 1 }] }],
        }),
        timerEntry("t1", finishedAt - 1),
      ],
      "es",
      labels,
    );
    const [first, second] = cells(csv);
    expect(first?.slice(1, 4)).toEqual(["Rutina", "a=b", "Peso -10"]);
    expect(second?.slice(1, 3)).toEqual(["-Timer", "=Mode"]);
  });
});

describe("buildHistoryJson", () => {
  it("wraps sessions with the app, version and export time, pretty-printed (D3)", () => {
    const exportedAt = at(2026, 11, 10, 9, 15, 42);
    const json = buildHistoryJson([], exportedAt);
    expect(json).toBe(
      JSON.stringify(
        {
          app: "SporTime",
          version: 2,
          exportedAt: `2026-12-10T09:15:00.042${offsetOf(exportedAt)}`,
          sessions: [],
          body: [],
        },
        null,
        2,
      ),
    );
  });

  it("writes a timer session with its config and round names as a list (D3)", () => {
    const finishedAt = at(2026, 11, 9, 18, 30, 5);
    const entry: HistoryEntry = {
      id: "t1",
      config: { ...defaultConfig("tabata"), rounds: 3, roundNames: ["Burpees", "", "Saltos"] },
      finishedAt,
      activeMs: 239_600,
      marks: 0,
    };
    const parsed = JSON.parse(buildHistoryJson([entry], at(2026, 11, 10))) as {
      sessions: unknown[];
    };
    expect(parsed.sessions).toEqual([
      {
        id: "t1",
        type: "timer",
        finishedAt: `2026-12-09T18:30:00.005${offsetOf(finishedAt)}`,
        finishedAtMs: finishedAt,
        activeMs: 239_600,
        marks: 0,
        config: {
          mode: "tabata",
          prepareSeconds: 10,
          workSeconds: 20,
          restSeconds: 10,
          rounds: 3,
          sets: 1,
          setRestSeconds: 60,
          roundNames: ["Burpees", "", "Saltos"],
        },
      },
    ]);
  });

  it("writes a routine session with its routine and exercises (D3)", () => {
    const finishedAt = at(2026, 11, 9);
    const entry = routineEntry("r1", finishedAt, {
      exercises: [
        { name: "Press", sets: [{ reps: 8, weight: 40, weightUnit: "kg" }, {}] },
        { sets: [{ weight: 95, weightUnit: "lb" }] },
      ],
    });
    const parsed = JSON.parse(buildHistoryJson([entry], at(2026, 11, 10))) as {
      sessions: unknown[];
    };
    expect(parsed.sessions).toEqual([
      {
        id: "r1",
        type: "routine",
        finishedAt: `2026-12-09T18:30:00.000${offsetOf(finishedAt)}`,
        finishedAtMs: finishedAt,
        activeMs: 1_800_400,
        routine: "Día A",
        exercises: [
          { name: "Press", sets: [{ reps: 8, weight: 40, weightUnit: "kg" }, {}] },
          { sets: [{ weight: 95, weightUnit: "lb" }] },
        ],
      },
    ]);
  });

  it("keeps the documented key order", () => {
    const json = buildHistoryJson(
      [routineEntry("r1", at(2026, 11, 9)), timerEntry("t1", at(2026, 11, 8))],
      at(2026, 11, 10),
    );
    const parsed = JSON.parse(json) as { sessions: object[] };
    expect(Object.keys(parsed)).toEqual(["app", "version", "exportedAt", "sessions", "body"]);
    expect(parsed.sessions.map((session) => Object.keys(session))).toEqual([
      ["id", "type", "finishedAt", "finishedAtMs", "activeMs", "routine", "exercises"],
      ["id", "type", "finishedAt", "finishedAtMs", "activeMs", "marks", "config"],
    ]);
  });

  it("adds when an edited routine session was edited, after its exercises (history-session-edit D4)", () => {
    const finishedAt = at(2026, 11, 9);
    const editedAt = at(2026, 11, 10, 9, 15, 250);
    const json = buildHistoryJson(
      [routineEntry("r1", finishedAt, { editedAt }), routineEntry("r0", at(2026, 11, 8))],
      at(2026, 11, 10),
    );
    const parsed = JSON.parse(json) as { sessions: Record<string, unknown>[] };
    expect(Object.keys(parsed.sessions[0]!)).toEqual([
      "id",
      "type",
      "finishedAt",
      "finishedAtMs",
      "activeMs",
      "routine",
      "exercises",
      "editedAt",
      "editedAtMs",
    ]);
    expect(parsed.sessions[0]).toMatchObject({
      editedAt: `2026-12-10T09:15:00.250${offsetOf(editedAt)}`,
      editedAtMs: editedAt,
    });
    expect(parsed.sessions[1]).not.toHaveProperty("editedAt");
    expect(parsed.sessions[1]).not.toHaveProperty("editedAtMs");
  });

  it("lists sessions newest first (D3)", () => {
    const json = buildHistoryJson(
      [
        timerEntry("old", at(2026, 0, 1)),
        routineEntry("new", at(2026, 11, 1)),
        timerEntry("mid", at(2026, 5, 1)),
      ],
      at(2026, 11, 10),
    );
    const parsed = JSON.parse(json) as { sessions: { id: string }[] };
    expect(parsed.sessions.map(({ id }) => id)).toEqual(["new", "mid", "old"]);
  });

  it("indents with 2 spaces (D3)", () => {
    const json = buildHistoryJson([], at(2026, 11, 10));
    expect(json.split("\n")[1]).toBe('  "app": "SporTime",');
  });
});

/** Spread over three days, given oldest first; one day has every measure, one only lengths. */
const BODY: BodyEntry[] = [
  { date: "2026-11-30", weightG: 80_467 },
  {
    date: "2026-12-09",
    weightG: 80_500,
    waistMm: 813,
    chestMm: 1_000,
    hipsMm: 955,
    armMm: 350,
    thighMm: 581,
  },
  { date: "2026-12-01", waistMm: 100, thighMm: 3_000 },
];

describe("buildHistoryJson with the body log (body log T4, S9, D7)", () => {
  const parse = (json: string) => JSON.parse(json) as { version: number; body: object[] };

  it("adds every body entry newest day first, canonical values plus kg and cm, only those present", () => {
    const parsed = parse(buildHistoryJson([], at(2026, 11, 10), BODY));
    expect(parsed.version).toBe(2);
    expect(parsed.body).toEqual([
      {
        date: "2026-12-09",
        weightG: 80_500,
        weightKg: 80.5,
        waistMm: 813,
        waistCm: 81.3,
        chestMm: 1_000,
        chestCm: 100,
        hipsMm: 955,
        hipsCm: 95.5,
        armMm: 350,
        armCm: 35,
        thighMm: 581,
        thighCm: 58.1,
      },
      { date: "2026-12-01", waistMm: 100, waistCm: 10, thighMm: 3_000, thighCm: 300 },
      { date: "2026-11-30", weightG: 80_467, weightKg: 80.467 },
    ]);
  });

  it("keeps each entry's keys in measure order, the canonical value before its kg or cm", () => {
    const parsed = parse(buildHistoryJson([], at(2026, 11, 10), BODY));
    expect(Object.keys(parsed.body[0]!)).toEqual([
      "date",
      "weightG",
      "weightKg",
      "waistMm",
      "waistCm",
      "chestMm",
      "chestCm",
      "hipsMm",
      "hipsCm",
      "armMm",
      "armCm",
      "thighMm",
      "thighCm",
    ]);
  });

  it("writes the sessions exactly as without a body log, and does not reorder the caller's list", () => {
    const sessions = [routineEntry("r1", at(2026, 11, 9)), timerEntry("t1", at(2026, 11, 8))];
    const body = [...BODY];
    const withBody = JSON.parse(buildHistoryJson(sessions, at(2026, 11, 10), body)) as object;
    const without = JSON.parse(buildHistoryJson(sessions, at(2026, 11, 10))) as object;
    expect({ ...withBody, body: [] }).toEqual(without);
    expect(body).toEqual(BODY);
  });
});

const BODY_NAMES = {
  es: {
    weight: "Peso",
    waist: "Cintura",
    chest: "Pecho",
    hips: "Cadera",
    arm: "Brazo",
    thigh: "Muslo",
  },
  en: {
    weight: "Weight",
    waist: "Waist",
    chest: "Chest",
    hips: "Hips",
    arm: "Arm",
    thigh: "Thigh",
  },
};

/** The body CSV words of each language, as the app gives them (S9, D7). */
const BODY_LABELS: Record<"en" | "es", BodyCsvLabels> = {
  es: { date: "Fecha", measure: (measure, unit) => `${BODY_NAMES.es[measure]} (${unit})` },
  en: { date: "Date", measure: (measure, unit) => `${BODY_NAMES.en[measure]} (${unit})` },
};

describe("buildBodyCsv (body log T4, S9, D7)", () => {
  it("writes one row per day, newest first, a column per measure in kg/cm, Spanish decimals quoted", () => {
    expect(buildBodyCsv(BODY, "es", "metric", BODY_LABELS.es)).toBe(
      `${BOM}` +
        [
          "Fecha,Peso (kg),Cintura (cm),Pecho (cm),Cadera (cm),Brazo (cm),Muslo (cm)",
          '2026-12-09,"80,5","81,3","100,0","95,5","35,0","58,1"',
          '2026-12-01,,"10,0",,,,"300,0"',
          '2026-11-30,"80,5",,,,,',
        ].join("\r\n") +
        "\r\n",
    );
  });

  it("writes English headers and decimal points, unquoted", () => {
    expect(buildBodyCsv(BODY, "en", "metric", BODY_LABELS.en)).toBe(
      `${BOM}` +
        [
          "Date,Weight (kg),Waist (cm),Chest (cm),Hips (cm),Arm (cm),Thigh (cm)",
          "2026-12-09,80.5,81.3,100.0,95.5,35.0,58.1",
          "2026-12-01,,10.0,,,,300.0",
          "2026-11-30,80.5,,,,,",
        ].join("\r\n") +
        "\r\n",
    );
  });

  it("writes values in lb and in with one decimal when that is the preference", () => {
    const es = buildBodyCsv(BODY, "es", "imperial", BODY_LABELS.es);
    expect(es).toBe(
      `${BOM}` +
        [
          "Fecha,Peso (lb),Cintura (in),Pecho (in),Cadera (in),Brazo (in),Muslo (in)",
          '2026-12-09,"177,5","32,0","39,4","37,6","13,8","22,9"',
          '2026-12-01,,"3,9",,,,"118,1"',
          '2026-11-30,"177,4",,,,,',
        ].join("\r\n") +
        "\r\n",
    );
    const en = buildBodyCsv(BODY, "en", "imperial", BODY_LABELS.en);
    expect(en.split("\r\n").slice(0, 2)).toEqual([
      `${BOM}Date,Weight (lb),Waist (in),Chest (in),Hips (in),Arm (in),Thigh (in)`,
      "2026-12-09,177.5,32.0,39.4,37.6,13.8,22.9",
    ]);
  });

  it("writes only the headers without entries, and does not reorder the caller's list", () => {
    expect(buildBodyCsv([], "en", "metric", BODY_LABELS.en)).toBe(
      `${BOM}Date,Weight (kg),Waist (cm),Chest (cm),Hips (cm),Arm (cm),Thigh (cm)\r\n`,
    );
    const body = [...BODY];
    buildBodyCsv(body, "es", "metric", BODY_LABELS.es);
    expect(body).toEqual(BODY);
  });

  it("quotes a header holding a separator (D1)", () => {
    const labels: BodyCsvLabels = { date: 'Día, "local"', measure: () => "x" };
    const [header] = buildBodyCsv([], "es", "metric", labels).slice(BOM.length).split("\r\n");
    expect(header).toBe('"Día, ""local""",x,x,x,x,x,x');
  });
});

describe("bodyExportFileName (body log T4, D7)", () => {
  it("names the body CSV after the local date of the export, in the app's language", () => {
    expect(bodyExportFileName(new Date(2026, 11, 9, 23, 59), "es")).toBe(
      "sportime-cuerpo-2026-12-09.csv",
    );
    expect(bodyExportFileName(new Date(2026, 0, 5, 0, 1), "en")).toBe(
      "sportime-body-2026-01-05.csv",
    );
  });
});

describe("exportFileName", () => {
  it("names the file after the local date of the export (D4)", () => {
    expect(exportFileName(new Date(2026, 11, 9, 23, 59), "csv")).toBe("sportime-2026-12-09.csv");
    expect(exportFileName(new Date(2026, 0, 5, 0, 1), "json")).toBe("sportime-2026-01-05.json");
  });
});
