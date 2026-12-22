// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import {
  GROUP_LIMITS,
  STORED_GROUPS,
  addGroup,
  decodeGroups,
  encodeGroups,
  groupAt,
  groupError,
  groupLetter,
  moveExercise,
  removeExercise,
  removeGroup,
  removeStage,
  sanitizeGroups,
  stageGroups,
  updateGroup,
  type ExerciseGroup,
} from "./groups";
import { ROUTINE_LIMITS, type Stage } from "./routine";

const stage = (count: number, prefix = "E"): Stage => ({
  exercises: Array.from({ length: count }, (_, index) => ({ name: `${prefix}${index}` })),
});
const names = (s: Stage) => s.exercises.map(({ name }) => name);
const group = (
  stageIndex: number,
  first: number,
  last: number,
  rounds = 3,
  restSeconds = 90,
): ExerciseGroup => ({ stage: stageIndex, first, last, rounds, restSeconds });

describe("group limits (D2)", () => {
  it("match the routine's: 2 to 15 exercises, 1 to 20 rounds, a rest of 0 to 3600 s", () => {
    expect(GROUP_LIMITS.exercises).toEqual({ min: 2, max: ROUTINE_LIMITS.exercisesPerStage });
    expect(GROUP_LIMITS.rounds).toEqual({ min: 1, max: 20 });
    expect(GROUP_LIMITS.restSeconds).toEqual(ROUTINE_LIMITS.restSeconds);
    expect(GROUP_LIMITS.stages).toBe(ROUTINE_LIMITS.stages);
  });
});

describe("stored groups (D1)", () => {
  it("are one string: stage:first-last:rounds:rest per group, joined by ';'", () => {
    expect(encodeGroups([group(0, 0, 1, 3, 90), group(2, 3, 14, 20, 3600)])).toBe(
      "0:0-1:3:90;2:3-14:20:3600",
    );
    expect(encodeGroups([])).toBe("");
  });

  it("are written in order, by stage and first exercise", () => {
    expect(encodeGroups([group(1, 0, 1), group(0, 4, 5), group(0, 0, 1)])).toBe(
      "0:0-1:3:90;0:4-5:3:90;1:0-1:3:90",
    );
  });

  it("decode what they encode", () => {
    const groups = [group(0, 0, 1, 1, 0), group(9, 13, 14, 20, 3600)];
    expect(decodeGroups(encodeGroups(groups))).toEqual(groups);
  });

  it("decode as null anything that is not exactly that shape", () => {
    for (const text of [
      "",
      "x",
      "0:0-1:3:90;",
      ";0:0-1:3:90",
      "0:0-1:3",
      "0:0-1:0:90", // no round
      "0:0-1:21:90", // too many rounds
      "0:0-1:3:3601", // too long a rest
      "0:0-1:03:90", // leading zero
      "0:0-15:3:90", // no 16th exercise
      "10:0-1:3:90", // no 11th stage
      "0:0-1:3:90 ",
      "0:0-1:3:90\n",
      Array.from({ length: 71 }, () => "0:0-1:3:90").join(";"), // more than 70 groups
      5,
      null,
      undefined,
      ["0:0-1:3:90"],
    ]) {
      expect(decodeGroups(text), JSON.stringify(text)).toBeNull();
    }
  });

  it("accept 70 groups, as many as 10 full stages may hold", () => {
    const most = Array.from({ length: 70 }, (_, index) =>
      group(Math.floor(index / 7), (index % 7) * 2, (index % 7) * 2 + 1, 20, 3600),
    );
    expect(decodeGroups(encodeGroups(most))).toEqual(most);
    // The longest string the pattern accepts: 70 groups of 15 characters and 69 separators.
    const longest = Array.from({ length: 70 }, () => "9:13-14:20:3600").join(";");
    expect(longest).toHaveLength(1119);
    expect(decodeGroups(longest)).toHaveLength(70);
  });

  it("match the pattern the rules will use, which has no anchors", () => {
    expect(new RegExp(`^(?:${STORED_GROUPS})$`).test("0:0-1:3:90;1:2-4:1:0")).toBe(true);
    expect(new RegExp(`^(?:${STORED_GROUPS})$`).test("0:0-1:3:90;")).toBe(false);
  });
});

describe("group validation (D2)", () => {
  const stages = [stage(4), stage(15)];

  it("accepts 2 to 15 contiguous exercises of one stage", () => {
    expect(groupError(stages, [], group(0, 0, 1))).toBeNull();
    expect(groupError(stages, [], group(0, 0, 3))).toBeNull();
    expect(groupError(stages, [], group(1, 0, 14))).toBeNull();
  });

  it("refuses a stage that does not exist", () => {
    expect(groupError(stages, [], group(2, 0, 1))).toBe("stage");
    expect(groupError(stages, [], group(-1, 0, 1))).toBe("stage");
  });

  it("refuses exercises outside the stage, or backwards", () => {
    expect(groupError(stages, [], group(0, 3, 4))).toBe("range");
    expect(groupError(stages, [], group(0, -1, 1))).toBe("range");
    expect(groupError(stages, [], group(0, 2, 1))).toBe("range");
    expect(groupError(stages, [], group(0, 0.5, 1))).toBe("range");
  });

  it("refuses a single exercise", () => {
    expect(groupError(stages, [], group(0, 2, 2))).toBe("size");
  });

  it("refuses rounds and rests out of their limits", () => {
    expect(groupError(stages, [], group(0, 0, 1, 0))).toBe("rounds");
    expect(groupError(stages, [], group(0, 0, 1, 21))).toBe("rounds");
    expect(groupError(stages, [], group(0, 0, 1, 2.5))).toBe("rounds");
    expect(groupError(stages, [], group(0, 0, 1, 3, -1))).toBe("rest");
    expect(groupError(stages, [], group(0, 0, 1, 3, 3601))).toBe("rest");
  });

  it("refuses a group sharing an exercise with another one, but not with itself", () => {
    const others = [group(0, 1, 2)];
    expect(groupError(stages, others, group(0, 2, 3))).toBe("overlap");
    expect(groupError(stages, others, group(0, 0, 1))).toBe("overlap");
    expect(groupError(stages, others, group(1, 1, 2))).toBeNull();
    expect(groupError(stages, others, group(0, 0, 3), 0)).toBeNull();
  });

  it("sanitizes untrusted groups: the valid ones, in order, the first of overlapping ones", () => {
    expect(
      sanitizeGroups(stages, [
        group(1, 4, 6),
        group(0, 0, 1),
        group(0, 1, 2), // overlaps the one before
        group(0, 3, 4), // outside the stage
        { stage: 1, first: 0, last: 1, rounds: "3", restSeconds: 90 },
        null,
        group(1, 0, 1, 2, 0),
      ]),
    ).toEqual([group(0, 0, 1), group(1, 0, 1, 2, 0), group(1, 4, 6)]);
    expect(sanitizeGroups(stages, "0:0-1:3:90")).toEqual([]);
  });
});

describe("editing grouped exercises (D3)", () => {
  // Stage 0: E0 [E1 E2 E3] E4 [E5 E6]; stage 1: F0 F1 F2, F0-F1 grouped.
  const routine = {
    stages: [stage(7), stage(3, "F")],
    groups: [group(0, 1, 3), group(0, 5, 6), group(1, 0, 1)],
  };

  it("finds the group an exercise belongs to", () => {
    expect(groupAt(routine, 0, 0)).toBe(-1);
    expect(groupAt(routine, 0, 2)).toBe(0);
    expect(groupAt(routine, 0, 6)).toBe(1);
    expect(groupAt(routine, 1, 1)).toBe(2);
    expect(groupAt({ stages: routine.stages }, 0, 2)).toBe(-1);
  });

  describe("moving an exercise", () => {
    it("swaps it with its neighbour of the same group", () => {
      const moved = moveExercise(routine, 0, 2, 1);
      expect(names(moved.stages[0]!)).toEqual(["E0", "E1", "E3", "E2", "E4", "E5", "E6"]);
      expect(moved.groups).toEqual(routine.groups);
    });

    it("swaps it with an ungrouped neighbour when it is ungrouped too", () => {
      const moved = moveExercise({ stages: [stage(3)], groups: [group(0, 0, 1)] }, 0, 2, -1);
      // E2 is next to the group, so it joins it instead (below).
      expect(names(moved.stages[0]!)).toEqual(["E0", "E1", "E2"]);
      expect(moved.groups).toEqual([group(0, 0, 2)]);
      const plain = moveExercise({ stages: [stage(3)] }, 0, 1, 1);
      expect(names(plain.stages[0]!)).toEqual(["E0", "E2", "E1"]);
      expect(plain).not.toHaveProperty("groups");
    });

    it("takes a group's edge exercise out of the group first, in place", () => {
      const down = moveExercise(routine, 0, 3, 1);
      expect(names(down.stages[0]!)).toEqual(names(routine.stages[0]!));
      expect(down.groups).toEqual([group(0, 1, 2), group(0, 5, 6), group(1, 0, 1)]);
      const up = moveExercise(routine, 0, 1, -1);
      expect(up.groups).toEqual([group(0, 2, 3), group(0, 5, 6), group(1, 0, 1)]);
    });

    it("drops a group left with one exercise", () => {
      const moved = moveExercise(routine, 0, 6, 1);
      // E6 is last in the stage: nothing moves.
      expect(moved).toEqual(routine);
      const left = moveExercise(routine, 0, 5, -1);
      expect(names(left.stages[0]!)).toEqual(names(routine.stages[0]!));
      expect(left.groups).toEqual([group(0, 1, 3), group(1, 0, 1)]);
    });

    it("lets an ungrouped exercise next to a group join it, in place", () => {
      const down = moveExercise(routine, 0, 0, 1);
      expect(names(down.stages[0]!)).toEqual(names(routine.stages[0]!));
      expect(down.groups).toEqual([group(0, 0, 3), group(0, 5, 6), group(1, 0, 1)]);
      const up = moveExercise(routine, 0, 4, -1);
      expect(up.groups).toEqual([group(0, 1, 4), group(0, 5, 6), group(1, 0, 1)]);
      const intoNext = moveExercise(routine, 0, 4, 1);
      expect(intoNext.groups).toEqual([group(0, 1, 3), group(0, 4, 6), group(1, 0, 1)]);
    });

    it("crosses a group one step at a time and back again", () => {
      let current = moveExercise(routine, 0, 0, 1); // joins
      current = moveExercise(current, 0, 0, 1); // swaps with E1
      current = moveExercise(current, 0, 1, 1);
      current = moveExercise(current, 0, 2, 1);
      expect(names(current.stages[0]!)).toEqual(["E1", "E2", "E3", "E0", "E4", "E5", "E6"]);
      current = moveExercise(current, 0, 3, 1); // leaves
      expect(current.groups).toEqual(routine.groups.map((g, i) => (i === 0 ? group(0, 0, 2) : g)));
      current = moveExercise(current, 0, 3, 1); // swaps with E4
      expect(names(current.stages[0]!)).toEqual(["E1", "E2", "E3", "E4", "E0", "E5", "E6"]);
    });

    it("does nothing past either end of the stage or for an unknown exercise", () => {
      expect(moveExercise(routine, 0, 0, -1)).toEqual(routine);
      expect(moveExercise(routine, 1, 2, 1)).toEqual(routine);
      expect(moveExercise(routine, 5, 0, 1)).toEqual(routine);
      expect(moveExercise(routine, 0, 9, -1)).toEqual(routine);
    });

    it("never touches another stage, nor the routine it was given", () => {
      const before = JSON.stringify(routine);
      const moved = moveExercise(routine, 1, 2, -1);
      expect(moved.stages[0]).toBe(routine.stages[0]);
      expect(JSON.stringify(routine)).toBe(before);
    });

    it("keeps the other fields of the routine and its stages", () => {
      const named = { name: "Push", stages: [{ ...stage(2), name: "A" }], createdAt: 1 };
      const moved = moveExercise(named, 0, 0, 1);
      expect(moved).toEqual({
        name: "Push",
        createdAt: 1,
        stages: [{ name: "A", exercises: [{ name: "E1" }, { name: "E0" }] }],
      });
    });
  });

  describe("removing an exercise", () => {
    it("shrinks its group and shifts the later ones", () => {
      const removed = removeExercise(routine, 0, 2);
      expect(names(removed.stages[0]!)).toEqual(["E0", "E1", "E3", "E4", "E5", "E6"]);
      expect(removed.groups).toEqual([group(0, 1, 2), group(0, 4, 5), group(1, 0, 1)]);
    });

    it("shifts groups after an ungrouped one", () => {
      expect(removeExercise(routine, 0, 0).groups).toEqual([
        group(0, 0, 2),
        group(0, 4, 5),
        group(1, 0, 1),
      ]);
    });

    it("drops a group left with one exercise, and the key with the last group", () => {
      expect(removeExercise(routine, 0, 6).groups).toEqual([group(0, 1, 3), group(1, 0, 1)]);
      const single = removeExercise({ stages: [stage(2)], groups: [group(0, 0, 1)] }, 0, 0);
      expect(single).toEqual({ stages: [{ exercises: [{ name: "E1" }] }] });
    });

    it("does nothing for an unknown exercise", () => {
      expect(removeExercise(routine, 0, 7)).toEqual(routine);
      expect(removeExercise(routine, 2, 0)).toEqual(routine);
    });
  });

  describe("removing a stage", () => {
    it("drops its groups and shifts the later stages' ones", () => {
      const removed = removeStage(routine, 0);
      expect(removed.stages).toEqual([routine.stages[1]]);
      expect(removed.groups).toEqual([group(0, 0, 1)]);
      expect(removeStage(routine, 1).groups).toEqual([group(0, 1, 3), group(0, 5, 6)]);
    });
  });

  describe("adding, changing and removing a group", () => {
    it("adds a valid group, kept in order", () => {
      const added = addGroup({ stages: [stage(6)], groups: [group(0, 3, 4)] }, group(0, 0, 1));
      expect(added).toEqual({
        ok: true,
        value: { stages: [stage(6)], groups: [group(0, 0, 1), group(0, 3, 4)] },
      });
      expect(addGroup({ stages: [stage(2)] }, group(0, 0, 1))).toEqual({
        ok: true,
        value: { stages: [stage(2)], groups: [group(0, 0, 1)] },
      });
    });

    it("refuses an overlapping or invalid group, changing nothing", () => {
      expect(addGroup(routine, group(0, 3, 4))).toEqual({ ok: false, error: "overlap" });
      expect(addGroup(routine, group(0, 4, 4))).toEqual({ ok: false, error: "size" });
      expect(addGroup(routine, group(1, 2, 3))).toEqual({ ok: false, error: "range" });
      expect(addGroup(routine, group(0, 0, 0, 3, 99999))).toEqual({ ok: false, error: "size" });
    });

    it("changes a group's exercises, rounds and rest, checked against the others only", () => {
      expect(updateGroup(routine, 0, group(0, 0, 4, 5, 120))).toEqual({
        ok: true,
        value: { ...routine, groups: [group(0, 0, 4, 5, 120), group(0, 5, 6), group(1, 0, 1)] },
      });
      expect(updateGroup(routine, 0, group(0, 1, 5))).toEqual({ ok: false, error: "overlap" });
      expect(updateGroup(routine, 0, group(0, 1, 3, 21))).toEqual({ ok: false, error: "rounds" });
      expect(updateGroup(routine, 9, group(0, 1, 3))).toEqual({ ok: false, error: "missing" });
    });

    it("removes a group, leaving its exercises as they are", () => {
      const removed = removeGroup(routine, 1);
      expect(removed.stages).toBe(routine.stages);
      expect(removed.groups).toEqual([group(0, 1, 3), group(1, 0, 1)]);
      expect(removeGroup({ stages: [stage(2)], groups: [group(0, 0, 1)] }, 0)).toEqual({
        stages: [stage(2)],
      });
      expect(removeGroup(routine, 7)).toEqual(routine);
    });
  });
});

describe("a stage's groups and their letters, however they are listed (T7)", () => {
  // Out of order: the later group of stage 0 first, with a plain exercise (2) between them.
  const unsorted = [group(0, 3, 4), group(1, 0, 1), group(0, 0, 1)];

  it("lists a stage's groups by their first exercise", () => {
    expect(stageGroups(unsorted, 0)).toEqual([group(0, 0, 1), group(0, 3, 4)]);
    expect(stageGroups(unsorted, 1)).toEqual([group(1, 0, 1)]);
    expect(stageGroups(unsorted, 2)).toEqual([]);
    expect(stageGroups(undefined, 0)).toEqual([]);
    // The list given is left as it was.
    expect(unsorted[0]).toEqual(group(0, 3, 4));
  });

  it("letters a group by its place among its stage's groups: A, B…", () => {
    expect(groupLetter(unsorted, group(0, 0, 1))).toBe("A");
    expect(groupLetter(unsorted, group(0, 3, 4))).toBe("B");
    expect(groupLetter(unsorted, group(1, 0, 1))).toBe("A");
  });
});
