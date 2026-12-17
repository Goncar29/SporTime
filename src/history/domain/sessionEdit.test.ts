// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { MAX_ACTIVE_MS } from "./historyEntry";
import { SESSION_LIMITS, type RoutineSession } from "./routineSession";
import { applySessionEdit, sessionEditOf, type SessionEdit } from "./sessionEdit";

/** Saturday 2026-12-12 18:30:45.123, local time. */
const FINISHED = new Date(2026, 11, 12, 18, 30, 45, 123).getTime();
/** Two days later, local noon. */
const NOW = new Date(2026, 11, 14, 12, 0).getTime();

const session: RoutineSession = {
  id: "s1",
  routine: "Día A",
  exercises: [
    {
      name: "Press banca",
      sets: [
        { reps: 10, weight: 60, weightUnit: "kg" },
        { reps: 8, weight: 62.5, weightUnit: "lb" },
      ],
    },
    { sets: [{ reps: 12 }, { weight: 20, weightUnit: "kg" }, {}] },
  ],
  finishedAt: FINISHED,
  // 45 min 30.5 s
  activeMs: 2_730_500,
};

const edit = (change: Partial<SessionEdit> = {}): SessionEdit => ({
  ...sessionEditOf(session),
  ...change,
});

function errorsOf(result: ReturnType<typeof applySessionEdit>) {
  if (result.ok) throw new Error("expected errors");
  return result.errors;
}

function sessionOf(result: ReturnType<typeof applySessionEdit>) {
  if (!result.ok) throw new Error(`unexpected errors: ${JSON.stringify(result.errors)}`);
  return result.session;
}

describe("sessionEditOf", () => {
  it("holds a stored routine session as editable text", () => {
    expect(sessionEditOf(session)).toEqual({
      date: "2026-12-12",
      time: "18:30",
      minutes: "45",
      seconds: "30",
      exercises: [
        {
          name: "Press banca",
          sets: [
            { reps: "10", weight: "60", unit: "kg" },
            { reps: "8", weight: "62.5", unit: "lb" },
          ],
        },
        {
          name: "",
          sets: [
            { reps: "12", weight: "", unit: "kg" },
            { reps: "", weight: "20", unit: "kg" },
            { reps: "", weight: "", unit: "kg" },
          ],
        },
      ],
    });
  });
});

describe("applySessionEdit", () => {
  it("gives back the same session, marked edited now, when nothing changed", () => {
    const { id, ...rest } = session;
    expect(sessionOf(applySessionEdit(session, edit(), NOW))).toEqual({
      id,
      ...rest,
      editedAt: NOW,
    });
  });

  it("applies reps, weight and unit, names, and added or removed sets and exercises (S3)", () => {
    const result = applySessionEdit(
      session,
      edit({
        exercises: [
          {
            name: "  Press inclinado ",
            sets: [
              { reps: " 9 ", weight: "62,5", unit: "lb" },
              { reps: "7", weight: "", unit: "lb" },
              { reps: "", weight: "0", unit: "kg" },
            ],
          },
          { name: "Remo", sets: [{ reps: "12", weight: "1000", unit: "kg" }] },
          { name: "\t", sets: [{ reps: "", weight: "", unit: "lb" }] },
        ],
      }),
      NOW,
    );
    expect(sessionOf(result).exercises).toEqual([
      {
        name: "Press inclinado",
        sets: [
          { reps: 9, weight: 62.5, weightUnit: "lb" },
          { reps: 7 },
          { weight: 0, weightUnit: "kg" },
        ],
      },
      { name: "Remo", sets: [{ reps: 12, weight: 1000, weightUnit: "kg" }] },
      { sets: [{}] },
    ]);
  });

  it("keeps the routine's name, which is not editable", () => {
    expect(sessionOf(applySessionEdit(session, edit(), NOW)).routine).toBe("Día A");
  });

  it("refuses reps outside 1 to 999 or not a whole number, and invalid weights, per set", () => {
    const errors = errorsOf(
      applySessionEdit(
        session,
        edit({
          exercises: [
            {
              name: "A",
              sets: [
                { reps: "0", weight: "", unit: "kg" },
                { reps: "1000", weight: "1000.1", unit: "kg" },
                { reps: "8-10", weight: "60.25", unit: "kg" },
                { reps: "1", weight: "x", unit: "kg" },
                { reps: "999", weight: "1000", unit: "kg" },
              ],
            },
          ],
        }),
        NOW,
      ),
    );
    expect(errors.exercise[0]?.set).toEqual([
      { reps: "invalid" },
      { reps: "invalid", weight: "invalid" },
      { reps: "invalid", weight: "invalid" },
      { weight: "invalid" },
      {},
    ]);
  });

  it("refuses a weight above 1000 in either unit (T2b)", () => {
    const errors = errorsOf(
      applySessionEdit(
        session,
        edit({
          exercises: [
            {
              name: "A",
              sets: [
                { reps: "", weight: "1001", unit: "kg" },
                { reps: "5", weight: "1000.5", unit: "lb" },
                { reps: "", weight: "9999", unit: "lb" },
                { reps: "", weight: "10000", unit: "kg" },
              ],
            },
          ],
        }),
        NOW,
      ),
    );
    expect(errors.exercise[0]?.set).toEqual([
      { weight: "invalid" },
      { weight: "invalid" },
      { weight: "invalid" },
      { weight: "invalid" },
    ]);
  });

  it("refuses a weight with a unit it does not know", () => {
    const errors = errorsOf(
      applySessionEdit(
        session,
        edit({
          exercises: [{ name: "A", sets: [{ reps: "", weight: "5", unit: "st" as "kg" }] }],
        }),
        NOW,
      ),
    );
    expect(errors.exercise[0]?.set).toEqual([{ weight: "invalid" }]);
  });

  it("refuses a name longer than 40 characters, but a blank one means no name", () => {
    const sets = [{ reps: "1", weight: "", unit: "kg" as const }];
    const errors = errorsOf(
      applySessionEdit(
        session,
        edit({
          exercises: [
            { name: "n".repeat(41), sets },
            { name: "n".repeat(40), sets },
            { name: "   ", sets },
          ],
        }),
        NOW,
      ),
    );
    expect(errors.exercise.map(({ name }) => name)).toEqual(["tooLong", undefined, undefined]);
  });

  it("needs at least one exercise, and each at least one set (D2)", () => {
    expect(errorsOf(applySessionEdit(session, edit({ exercises: [] }), NOW)).exercises).toBe(
      "none",
    );
    const errors = errorsOf(
      applySessionEdit(
        session,
        edit({
          exercises: [
            { name: "A", sets: [] },
            { name: "B", sets: [{ reps: "1", weight: "", unit: "kg" }] },
          ],
        }),
        NOW,
      ),
    );
    expect(errors.exercises).toBeUndefined();
    expect(errors.exercise.map(({ sets }) => sets)).toEqual(["none", undefined]);
  });

  it("keeps the limits: 150 exercises, 20 sets each (D2)", () => {
    const set = { reps: "5", weight: "", unit: "kg" as const };
    const most = Array.from({ length: SESSION_LIMITS.exercises }, () => ({
      name: "S",
      sets: Array.from({ length: SESSION_LIMITS.setsPerExercise }, () => set),
    }));
    expect(applySessionEdit(session, edit({ exercises: most }), NOW).ok).toBe(true);

    expect(
      errorsOf(applySessionEdit(session, edit({ exercises: [...most, most[0]!] }), NOW)).exercises,
    ).toBe("tooMany");
    const tooManySets = errorsOf(
      applySessionEdit(
        session,
        edit({ exercises: [{ name: "S", sets: [...most[0]!.sets, set] }] }),
        NOW,
      ),
    );
    expect(tooManySets.exercise[0]?.sets).toBe("tooMany");
  });

  it("moves the date and time, local, keeping the exact instant when they are unchanged", () => {
    expect(sessionOf(applySessionEdit(session, edit(), NOW)).finishedAt).toBe(FINISHED);
    expect(
      sessionOf(applySessionEdit(session, edit({ date: "2026-12-10", time: "07:05" }), NOW))
        .finishedAt,
    ).toBe(new Date(2026, 11, 10, 7, 5).getTime());
    expect(sessionOf(applySessionEdit(session, edit({ time: "18:31" }), NOW)).finishedAt).toBe(
      new Date(2026, 11, 12, 18, 31).getTime(),
    );
  });

  it("refuses a date or time it cannot read", () => {
    for (const date of [
      "",
      "2026-02-30",
      "2026-13-01",
      "12/12/2026",
      "1969-12-31",
      // February 29 in a year that is not a leap year (T2b).
      "2026-02-29",
      "2100-02-29",
      // Year 1, which Date would read as 1901 if given as a number below 100 (T2b).
      "0001-01-01",
      "0099-06-15",
    ]) {
      expect(errorsOf(applySessionEdit(session, edit({ date }), NOW)).date).toBe("invalid");
    }
    // February 29 in a leap year is a date.
    expect(
      sessionOf(applySessionEdit(session, edit({ date: "2024-02-29", time: "10:00" }), NOW))
        .finishedAt,
    ).toBe(new Date(2024, 1, 29, 10, 0).getTime());
    for (const time of ["", "24:00", "7:5", "12:60", "noon"]) {
      expect(errorsOf(applySessionEdit(session, edit({ time }), NOW)).time).toBe("invalid");
    }
  });

  it("refuses a date and time in the future, but accepts now (D2)", () => {
    const later = errorsOf(
      applySessionEdit(session, edit({ date: "2026-12-14", time: "12:01" }), NOW),
    );
    expect(later.when).toBe("future");
    expect(later.date).toBeUndefined();
    expect(later.time).toBeUndefined();
    expect(
      errorsOf(applySessionEdit(session, edit({ date: "2026-12-15", time: "00:00" }), NOW)).when,
    ).toBe("future");
    const atNow = sessionOf(
      applySessionEdit(session, edit({ date: "2026-12-14", time: "12:00" }), NOW),
    );
    expect(atNow.finishedAt).toBe(NOW);
    expect(atNow.editedAt).toBe(NOW);
  });

  it("sets the duration in whole minutes and seconds, keeping the exact one when unchanged", () => {
    expect(sessionOf(applySessionEdit(session, edit(), NOW)).activeMs).toBe(2_730_500);
    expect(
      sessionOf(applySessionEdit(session, edit({ minutes: "50", seconds: "5" }), NOW)).activeMs,
    ).toBe(3_005_000);
    expect(
      sessionOf(applySessionEdit(session, edit({ minutes: "0", seconds: "0" }), NOW)).activeMs,
    ).toBe(0);
    expect(
      sessionOf(applySessionEdit(session, edit({ minutes: "10080", seconds: "0" }), NOW)).activeMs,
    ).toBe(MAX_ACTIVE_MS);
  });

  it("refuses a duration it cannot read or longer than a week", () => {
    for (const change of [
      { minutes: "" },
      { minutes: "-1" },
      { minutes: "1.5" },
      { seconds: "60" },
      { seconds: "" },
      { seconds: "x" },
    ]) {
      expect(errorsOf(applySessionEdit(session, edit(change), NOW)).duration).toBe("invalid");
    }
    expect(
      errorsOf(applySessionEdit(session, edit({ minutes: "10080", seconds: "1" }), NOW)).duration,
    ).toBe("tooLong");
  });

  it("marks the edit with editedAt, never before the session finished (S7, D3)", () => {
    expect(sessionOf(applySessionEdit(session, edit(), NOW)).editedAt).toBe(NOW);
    // A session stored with a clock ahead of this one.
    const ahead = { ...session, finishedAt: NOW + 60_000 };
    const kept = sessionOf(applySessionEdit(ahead, sessionEditOf(ahead), NOW));
    expect(kept.finishedAt).toBe(NOW + 60_000);
    expect(kept.editedAt).toBe(NOW + 60_000);
  });

  it("gives a second edit a newer editedAt than the stored one, as the rules require (S7, D3)", () => {
    // Edited before with a clock ahead of this one: the next mark still moves forward.
    const ahead = { ...session, finishedAt: NOW + 60_000, editedAt: NOW + 60_000 };
    expect(sessionOf(applySessionEdit(ahead, sessionEditOf(ahead), NOW)).editedAt).toBe(
      NOW + 60_001,
    );
    const sameMs = { ...session, editedAt: NOW };
    expect(sessionOf(applySessionEdit(sameMs, sessionEditOf(sameMs), NOW)).editedAt).toBe(NOW + 1);
  });

  it("reports every field error at once and has none when valid", () => {
    const errors = errorsOf(
      applySessionEdit(
        session,
        edit({
          date: "x",
          minutes: "x",
          exercises: [{ name: "A", sets: [{ reps: "0", weight: "", unit: "kg" }] }],
        }),
        NOW,
      ),
    );
    expect(errors).toEqual({
      date: "invalid",
      duration: "invalid",
      exercise: [{ set: [{ reps: "invalid" }] }],
    });
  });
});
