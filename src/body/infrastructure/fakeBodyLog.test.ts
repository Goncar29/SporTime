import { beforeEach, describe, expect, it } from "vite-plus/test";
import { INVALID_BODY_ENTRY, type BodyEntry } from "../domain/bodyEntry";
import { createFakeBodyLog } from "./fakeBodyLog";

const watch = (log: ReturnType<typeof createFakeBodyLog>) => {
  const seen: BodyEntry[][] = [];
  log.subscribe(
    (items) => {
      seen.push(items);
    },
    () => undefined,
  );
  return seen;
};

describe("createFakeBodyLog", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("lists entries newest first by date, right away and after each change", async () => {
    const log = createFakeBodyLog("u1");
    const seen = watch(log);
    expect(seen).toEqual([[]]);
    await log.save({ date: "2025-03-01", weightG: 80_000 });
    await log.save({ date: "2025-04-01", weightG: 79_000 });
    await log.save({ date: "2024-12-31", waistMm: 850 });
    expect(seen.at(-1)).toEqual([
      { date: "2025-04-01", weightG: 79_000 },
      { date: "2025-03-01", weightG: 80_000 },
      { date: "2024-12-31", waistMm: 850 },
    ]);
  });

  it("replaces the entry of a day saved again, dropping values no longer given (S3, D2)", async () => {
    const log = createFakeBodyLog("u1");
    await log.save({ date: "2025-03-01", weightG: 80_000, waistMm: 850 });
    await log.save({ date: "2025-03-01", chestMm: 1_000 });
    await expect(log.listAll()).resolves.toEqual([{ date: "2025-03-01", chestMm: 1_000 }]);
  });

  it("removes a day and leaves the others", async () => {
    const log = createFakeBodyLog("u1");
    const seen = watch(log);
    await log.save({ date: "2025-03-01", weightG: 80_000 });
    await log.save({ date: "2025-03-02", weightG: 81_000 });
    await log.remove("2025-03-01");
    expect(seen.at(-1)).toEqual([{ date: "2025-03-02", weightG: 81_000 }]);
    await log.remove("2025-01-01");
    await expect(log.listAll()).resolves.toEqual([{ date: "2025-03-02", weightG: 81_000 }]);
  });

  it("refuses an entry with no valid value or a date that is not a real day, storing nothing (T2b)", async () => {
    const log = createFakeBodyLog("u1");
    const seen = watch(log);
    for (const entry of [
      { date: "2025-03-01" },
      { date: "2025-03-01", weightG: 1 },
      { date: "2025-02-30", weightG: 80_000 },
    ]) {
      await expect(log.save(entry)).rejects.toThrow(INVALID_BODY_ENTRY);
    }
    expect(localStorage.getItem("sportime.fakeBody.u1")).toBeNull();
    expect(seen).toEqual([[]]);
    await expect(log.listAll()).resolves.toEqual([]);
  });

  it("keeps each user's entries under its own key", async () => {
    await createFakeBodyLog("u1").save({ date: "2025-03-01", weightG: 80_000 });
    await expect(createFakeBodyLog("u2").listAll()).resolves.toEqual([]);
    expect(localStorage.getItem("sportime.fakeBody.u2")).toBeNull();
    expect(JSON.parse(localStorage.getItem("sportime.fakeBody.u1") ?? "[]")).toHaveLength(1);
  });

  it("reports no refused days, since nothing is ever refused here, and dismissing one changes nothing (T5c)", async () => {
    const log = createFakeBodyLog("u1");
    const seen: string[][] = [];
    const stop = log.subscribeRefused((dates) => {
      seen.push(dates);
    });
    await log.save({ date: "2025-03-01", weightG: 80_000 });
    log.dismissRefused("2025-03-01");
    expect(seen).toEqual([[]]);
    stop();
    await expect(log.listAll()).resolves.toEqual([{ date: "2025-03-01", weightG: 80_000 }]);
  });

  it("stops reporting after unsubscribing", async () => {
    const log = createFakeBodyLog("u1");
    const seen: BodyEntry[][] = [];
    const stop = log.subscribe(
      (items) => {
        seen.push(items);
      },
      () => undefined,
    );
    stop();
    await log.save({ date: "2025-03-01", weightG: 80_000 });
    expect(seen).toEqual([[]]);
  });
});
