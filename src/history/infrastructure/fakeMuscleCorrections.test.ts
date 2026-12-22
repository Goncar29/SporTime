import { beforeEach, describe, expect, it } from "vite-plus/test";
import { INVALID_MUSCLE_CORRECTION, type MuscleCorrection } from "../domain/muscles/corrections";
import { createFakeMuscleCorrections } from "./fakeMuscleCorrections";

const press: MuscleCorrection = { key: "press banca", primary: ["chest"], secondary: ["triceps"] };
const curl: MuscleCorrection = { key: "curl", primary: ["biceps"], secondary: [] };

const watch = (corrections: ReturnType<typeof createFakeMuscleCorrections>) => {
  const seen: MuscleCorrection[][] = [];
  const stop = corrections.subscribe(
    (items) => {
      seen.push(items);
    },
    () => undefined,
  );
  return { seen, stop };
};

describe("createFakeMuscleCorrections", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("lists corrections by key, right away and after each change, until unsubscribed", async () => {
    const corrections = createFakeMuscleCorrections("u1");
    const { seen, stop } = watch(corrections);
    expect(seen).toEqual([[]]);
    await corrections.save(press);
    await corrections.save(curl);
    expect(seen.at(-1)).toEqual([curl, press]);
    stop();
    await corrections.remove("curl");
    expect(seen).toHaveLength(3);
  });

  it("replaces the correction of a key saved again, and removes only the key given", async () => {
    const corrections = createFakeMuscleCorrections("u1");
    await corrections.save(press);
    await corrections.save(curl);
    await corrections.save({ key: "press banca", primary: ["deltoids"], secondary: [] });
    const { seen } = watch(corrections);
    expect(seen).toEqual([[curl, { key: "press banca", primary: ["deltoids"], secondary: [] }]]);
    await corrections.remove("press banca");
    await corrections.remove("never corrected");
    expect(seen.at(-1)).toEqual([curl]);
  });

  it("refuses what the real one refuses, storing nothing", async () => {
    const corrections = createFakeMuscleCorrections("u1");
    for (const broken of [
      { key: "", primary: ["chest"], secondary: [] },
      { key: "press banca", primary: [], secondary: [] },
    ] as MuscleCorrection[]) {
      await expect(corrections.save(broken)).rejects.toThrow(INVALID_MUSCLE_CORRECTION);
    }
    expect(localStorage).toHaveLength(0);
  });

  it("keeps each user's corrections under its own key", async () => {
    await createFakeMuscleCorrections("u1").save(press);
    expect(watch(createFakeMuscleCorrections("u2")).seen).toEqual([[]]);
    expect(localStorage.getItem("sportime.fakeExerciseMuscles.u2")).toBeNull();
    expect(
      JSON.parse(localStorage.getItem("sportime.fakeExerciseMuscles.u1") ?? "[]"),
    ).toHaveLength(1);
  });

  it("reports nothing refused, since nothing ever is here", async () => {
    const corrections = createFakeMuscleCorrections("u1");
    const seen: string[][] = [];
    corrections.subscribeRefused((refused) => {
      seen.push(refused);
    })();
    corrections.dismissRefused("curl");
    expect(seen).toEqual([[]]);
  });
});
