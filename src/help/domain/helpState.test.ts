// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { EMPTY_HELP_STATE, parseHelpState, withNewsSeen, withTipDismissed } from "./helpState";
import { HELP_TOPICS } from "./helpTopic";

describe("the help topics (D1)", () => {
  it("are the 14 features of S4, in its order, with the gym mode after the sound (gym-mode D7), the next weight after training (next-weight T3) and My exercises after the muscle map (muscle-map D13), and feedback after the data (feedback D5)", () => {
    expect(HELP_TOPICS).toEqual([
      "timers",
      "sound",
      "gymMode",
      "savedWorkouts",
      "routines",
      "supersets",
      "training",
      "nextWeight",
      "history",
      "progress",
      "muscleMap",
      "myExercises",
      "plates",
      "body",
      "contacts",
      "data",
      "feedback",
      "language",
    ]);
  });
});

describe("parseHelpState (D6)", () => {
  it("reads a missing value as nothing seen", () => {
    expect(parseHelpState(null)).toEqual({ tips: [], news: [] });
    expect(EMPTY_HELP_STATE).toEqual({ tips: [], news: [] });
  });

  it("reads broken JSON as nothing seen", () => {
    for (const stored of ["", "not json", "{", '{"tips": ["a"'])
      expect(parseHelpState(stored)).toEqual({ tips: [], news: [] });
  });

  it("reads a value of the wrong shape as nothing seen", () => {
    for (const stored of ["null", "42", '"tips"', "true", "[]", '["a", "b"]'])
      expect(parseHelpState(stored)).toEqual({ tips: [], news: [] });
  });

  it("reads each list on its own, so a broken one does not lose the other", () => {
    expect(parseHelpState(JSON.stringify({ tips: "a", news: ["n1"] }))).toEqual({
      tips: [],
      news: ["n1"],
    });
    expect(parseHelpState(JSON.stringify({ tips: ["t1"], news: { 0: "n1" } }))).toEqual({
      tips: ["t1"],
      news: [],
    });
    expect(parseHelpState(JSON.stringify({ tips: ["t1"] }))).toEqual({ tips: ["t1"], news: [] });
  });

  it("keeps only the non-empty text ids of a list, once each", () => {
    expect(
      parseHelpState(
        JSON.stringify({ tips: ["t1", 2, null, "", "t1", { id: "x" }, "t2"], news: [true, "n1"] }),
      ),
    ).toEqual({ tips: ["t1", "t2"], news: ["n1"] });
  });

  it("ignores keys it does not know", () => {
    expect(parseHelpState(JSON.stringify({ tips: ["t1"], news: [], extra: 1 }))).toEqual({
      tips: ["t1"],
      news: [],
    });
  });
});

describe("withTipDismissed", () => {
  it("adds the tip once and leaves the news alone", () => {
    const state = { tips: ["a"], news: ["n1"] };
    const next = withTipDismissed(state, "b");
    expect(next).toEqual({ tips: ["a", "b"], news: ["n1"] });
    expect(withTipDismissed(next, "b")).toEqual({ tips: ["a", "b"], news: ["n1"] });
    // The state it was given is not changed.
    expect(state).toEqual({ tips: ["a"], news: ["n1"] });
  });
});

describe("withNewsSeen", () => {
  it("adds every entry not seen yet and leaves the tips alone", () => {
    const state = { tips: ["a"], news: ["n1"] };
    expect(withNewsSeen(state, ["n1", "n2", "n3", "n2"])).toEqual({
      tips: ["a"],
      news: ["n1", "n2", "n3"],
    });
    expect(withNewsSeen(state, [])).toEqual({ tips: ["a"], news: ["n1"] });
    expect(state).toEqual({ tips: ["a"], news: ["n1"] });
  });
});
