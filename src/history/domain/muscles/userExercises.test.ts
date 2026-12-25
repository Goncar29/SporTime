// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import type { Routine } from "../../../routines/domain/routine";
import { createHistoryDraft, type HistoryEntry } from "../historyEntry";
import { defaultConfig } from "../../../workouts/domain/workout";
import { userExercises } from "./userExercises";

/** Every distinct exercise of the user (muscle-map T4b, D13). */

const routine = (createdAt: number, ...stages: (string | undefined)[][]): Routine => ({
  id: `r${createdAt}`,
  name: "Push",
  createdAt,
  stages: stages.map((names) => ({
    exercises: names.map((name) => (name === undefined ? { repsMin: 8 } : { name })),
  })),
});
const session = (finishedAt: number, ...names: (string | undefined)[]): HistoryEntry => ({
  id: `s${finishedAt}`,
  routine: "Push",
  exercises: names.map((name) => ({ ...(name === undefined ? {} : { name }), sets: [{}] })),
  finishedAt,
  activeMs: 1,
});
const names = (routines: Routine[], entries: HistoryEntry[], locale = "es") =>
  userExercises(routines, entries, locale).map(({ name }) => name);

describe("userExercises", () => {
  it("lists those of every stage of every routine and of every session, in the language's order", () => {
    expect(
      names(
        [routine(1, ["Sentadilla"], ["ñandú", "Remo"]), routine(2, ["Zancadas"])],
        [session(9, "Nado", "Ébano"), session(8, "Oso")],
      ),
    ).toEqual(["Ébano", "Nado", "ñandú", "Oso", "Remo", "Sentadilla", "Zancadas"]);
  });

  it("lists once the names that share a key, by the one used most recently, wherever that was", () => {
    const old = session(10, "press  BANCA");
    const newer = session(30, "Press Bánca");
    // Whatever the order they come in.
    for (const entries of [
      [newer, old],
      [old, newer],
    ]) {
      expect(userExercises([routine(20, ["Press banca"])], entries, "es")).toEqual([
        { key: "press banca", name: "Press Bánca" },
      ]);
    }
    expect(names([routine(40, ["Press banca"])], [newer, old])).toEqual(["Press banca"]);
  });

  it("keeps apart different names, as a plural is", () => {
    expect(names([], [session(1, "Vuelos posteriores", "Vuelo posterior")])).toEqual([
      "Vuelo posterior",
      "Vuelos posteriores",
    ]);
  });

  it("lists each name without letters or digits on its own, with an empty key", () => {
    expect(userExercises([routine(1, ["!!!", "🔥"])], [session(2, "!!!", "Remo")], "es")).toEqual(
      expect.arrayContaining([
        { key: "", name: "!!!" },
        { key: "", name: "🔥" },
        { key: "remo", name: "Remo" },
      ]),
    );
    expect(names([routine(1, ["!!!", "🔥"])], [session(2, "!!!", "Remo")])).toHaveLength(3);
  });

  it("leaves out exercises without a name and timer sessions, and may have none", () => {
    const timer: HistoryEntry = {
      id: "t",
      ...createHistoryDraft({
        config: defaultConfig("tabata"),
        activeElapsedMs: 1,
        markCount: 0,
        now: 5,
      }),
    };
    expect(names([routine(1, [undefined, "Remo"])], [timer, session(2, undefined)])).toEqual([
      "Remo",
    ]);
    expect(names([], [timer])).toEqual([]);
  });

  it("orders them by the language asked for, not by another's alphabet", () => {
    const routines = [routine(1, ["Nube", "ñu"])];
    expect(names(routines, [], "es")).toEqual(["Nube", "ñu"]);
    expect(names(routines, [], "en")).toEqual(["ñu", "Nube"]);
  });
});
