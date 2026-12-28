// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { GYM_SHIFT_MS, gymShift, parseGymMode } from "./gymMode";

describe("parseGymMode (gym-mode S7)", () => {
  it.each([
    ["true", true],
    ["false", false],
    [null, false],
    ["", false],
    ["not json", false],
    ["1", false],
    ['"true"', false],
    ["{}", false],
    ["null", false],
  ])("reads %j as %s: anything unreadable is off", (stored, on) => {
    expect(parseGymMode(stored)).toBe(on);
  });
});

describe("gymShift (gym-mode D9)", () => {
  const over = (ms: number) =>
    Array.from({ length: Math.floor(ms / 1_000) }, (_, second) => gymShift(second * 1_000));

  it("moves from time to time, not at each second", () => {
    const seen = over(10 * 60_000);
    const moves = seen.filter((shift, index) => {
      const before = seen[index - 1];
      return before !== undefined && (before.x !== shift.x || before.y !== shift.y);
    });
    expect(moves).toHaveLength(Math.floor(599_000 / GYM_SHIFT_MS));
    expect(gymShift(0)).toEqual(gymShift(GYM_SHIFT_MS - 1));
  });

  it("moves in every direction, by 1 at most, and comes back", () => {
    const seen = over(60 * 60_000);
    for (const axis of ["x", "y"] as const) {
      const values = seen.map((shift) => shift[axis]);
      expect(Math.min(...values)).toBe(-1);
      expect(Math.max(...values)).toBe(1);
    }
    // No place is kept for longer than the others.
    const times = new Map<string, number>();
    for (const { x, y } of over(9 * GYM_SHIFT_MS)) {
      times.set(`${x},${y}`, (times.get(`${x},${y}`) ?? 0) + 1);
    }
    expect(new Set(times.values()).size).toBe(1);
    expect(times.size).toBe(9);
  });
});
