import { describe, expect, it } from "vite-plus/test";
import { plateNumberFormat } from "./plateFormat";

describe("plateNumberFormat().plates", () => {
  const es = plateNumberFormat("es");
  const en = plateNumberFormat("en");

  it("groups a run of 3 or more equal plates as N × size", () => {
    expect(es.plates([...Array<number>(19).fill(25), 15])).toBe("19 × 25 + 15");
    expect(es.plates([25, 25, 25])).toBe("3 × 25");
  });

  it("leaves runs of 1 or 2 as they are", () => {
    expect(es.plates([25, 25, 15])).toBe("25 + 25 + 15");
    expect(es.plates([20, 1.25])).toBe("20 + 1,25");
    expect(es.plates([])).toBe("");
  });

  it("groups each run on its own in a mixed list", () => {
    expect(es.plates([20, 20, 20, 20, 5, 2.5, 2.5, 1.25, 1.25, 1.25])).toBe(
      "4 × 20 + 5 + 2,5 + 2,5 + 3 × 1,25",
    );
  });

  it("writes the size with the language's decimal mark", () => {
    expect(es.plates([1.25, 1.25, 1.25])).toBe("3 × 1,25");
    expect(en.plates([1.25, 1.25, 1.25])).toBe("3 × 1.25");
  });
});
