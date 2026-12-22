import { beforeEach, describe, expect, it } from "vite-plus/test";
import { INVALID_MUSCLE_CORRECTION, type MuscleCorrection } from "../domain/muscles/corrections";
import { createFakeMuscleCorrections, fakeCorrectionsReadKey } from "./fakeMuscleCorrections";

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

  it("is read as the test says: not yet, from this device's copy, not at all, or by the server (D12)", async () => {
    const corrections = createFakeMuscleCorrections("u1");
    await corrections.save(press);
    const read = (how: string | null) => {
      if (how === null) localStorage.removeItem(fakeCorrectionsReadKey("u1"));
      else localStorage.setItem(fakeCorrectionsReadKey("u1"), how);
      window.dispatchEvent(new StorageEvent("storage", { key: fakeCorrectionsReadKey("u1") }));
    };
    const seen: unknown[] = [];
    const listen = () =>
      corrections.subscribe(
        (...told) => {
          seen.push(told);
        },
        (error) => {
          seen.push(error.message);
        },
      );
    read("loading");
    listen();
    read("cached");
    read(null);
    read("failed");
    // A failed read is over; a new one fails too while the test says so.
    read(null);
    await corrections.save(curl);
    read("failed");
    listen();
    await corrections.remove("curl");
    expect(seen).toEqual([
      [[], "device"],
      [[press], "cache"],
      [[press], "server"],
      "The fake corrections cannot be read",
      "The fake corrections cannot be read",
    ]);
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
