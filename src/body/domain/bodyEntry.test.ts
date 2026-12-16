// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import {
  BODY_MEASURES,
  MEASURE_FIELDS,
  bodyDayId,
  dayTime,
  parseEntryInput,
  INVALID_BODY_ENTRY,
  parseStoredBodyEntry,
  storableBodyEntry,
  validateDay,
} from "./bodyEntry";

const now = new Date(2025, 5, 15, 10, 30).getTime(); // 2025-06-15, local

describe("measures (S1, D1)", () => {
  it("lists weight and the five lengths with their canonical fields", () => {
    expect(BODY_MEASURES).toEqual(["weight", "waist", "chest", "hips", "arm", "thigh"]);
    expect(MEASURE_FIELDS).toEqual({
      weight: "weightG",
      waist: "waistMm",
      chest: "chestMm",
      hips: "hipsMm",
      arm: "armMm",
      thigh: "thighMm",
    });
  });
});

describe("bodyDayId (D2)", () => {
  it("is the local day as YYYY-MM-DD", () => {
    expect(bodyDayId(new Date(2025, 0, 5, 0, 0))).toBe("2025-01-05");
    expect(bodyDayId(new Date(2025, 11, 31, 23, 59, 59, 999))).toBe("2025-12-31");
  });

  it("keeps the local day across clock changes", () => {
    // Around the March and October changes in Europe and the US, at the edges of the day.
    for (const [month, day] of [
      [2, 9],
      [2, 30],
      [9, 26],
      [10, 2],
    ] as const) {
      const id = `2025-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      expect(bodyDayId(new Date(2025, month, day, 0, 0))).toBe(id);
      expect(bodyDayId(new Date(2025, month, day, 23, 59))).toBe(id);
      expect(dayTime(id)).toBe(new Date(2025, month, day).getTime());
      expect(bodyDayId(new Date(dayTime(id)))).toBe(id);
    }
  });
});

describe("validateDay (S4, D2)", () => {
  it("accepts today and past real days", () => {
    expect(validateDay("2025-06-15", now)).toBeNull();
    expect(validateDay("2025-06-14", now)).toBeNull();
    expect(validateDay("2024-02-29", now)).toBeNull();
    expect(validateDay("2000-02-29", now)).toBeNull();
  });

  it("rejects future days", () => {
    expect(validateDay("2025-06-16", now)).toBe("future");
    expect(validateDay("2026-01-01", now)).toBe("future");
  });

  it("rejects days that do not exist or are not YYYY-MM-DD", () => {
    for (const date of [
      "2025-02-30",
      "2025-02-29",
      "1900-02-29",
      "2025-04-31",
      "2025-13-01",
      "2025-00-10",
      "2025-06-00",
      "2025-6-15",
      "15-06-2025",
      "2025/06/15",
      "",
      " 2025-06-15",
    ]) {
      expect(validateDay(date, now)).toBe("invalid");
    }
  });
});

describe("parseEntryInput (S1-S4, D1)", () => {
  const empty = { weight: "", waist: "", chest: "", hips: "", arm: "", thigh: "" };

  it("builds an entry with only the filled values, in canonical units", () => {
    expect(
      parseEntryInput("2025-06-15", { ...empty, weight: "80,5", waist: "85.3" }, "metric", now),
    ).toEqual({ ok: true, entry: { date: "2025-06-15", weightG: 80_500, waistMm: 853 } });
  });

  it("converts imperial inputs", () => {
    expect(
      parseEntryInput("2025-06-01", { weight: "177,4", chest: "32" }, "imperial", now),
    ).toEqual({ ok: true, entry: { date: "2025-06-01", weightG: 80_467, chestMm: 813 } });
  });

  it("rejects an entry with no value", () => {
    expect(parseEntryInput("2025-06-15", empty, "metric", now)).toEqual({
      ok: false,
      error: { fields: {}, empty: true },
    });
    expect(parseEntryInput("2025-06-15", {}, "metric", now)).toEqual({
      ok: false,
      error: { fields: {}, empty: true },
    });
  });

  it("reports each wrong field and a wrong date together", () => {
    expect(
      parseEntryInput(
        "2025-02-30",
        { ...empty, weight: "abc", arm: "300,1", thigh: "55" },
        "metric",
        now,
      ),
    ).toEqual({
      ok: false,
      error: { date: "invalid", fields: { weight: "invalid", arm: "range" }, empty: false },
    });
  });

  it("rejects a future date even with good values", () => {
    expect(parseEntryInput("2025-06-16", { weight: "80" }, "metric", now)).toEqual({
      ok: false,
      error: { date: "future", fields: {}, empty: false },
    });
  });
});

describe("parseStoredBodyEntry (D1, D2)", () => {
  it("keeps a full valid document, dropping updatedAt and unknown fields", () => {
    expect(
      parseStoredBodyEntry({
        date: "2025-06-15",
        weightG: 80_500,
        waistMm: 853,
        chestMm: 1_000,
        hipsMm: 950,
        armMm: 350,
        thighMm: 600,
        updatedAt: { seconds: 1 },
        other: 1,
      }),
    ).toEqual({
      date: "2025-06-15",
      weightG: 80_500,
      waistMm: 853,
      chestMm: 1_000,
      hipsMm: 950,
      armMm: 350,
      thighMm: 600,
    });
  });

  it("drops each invalid field and keeps the rest", () => {
    expect(
      parseStoredBodyEntry({
        date: "2025-06-15",
        weightG: 80_500.5,
        waistMm: "853",
        chestMm: 99,
        hipsMm: 3_001,
        armMm: null,
        thighMm: 600,
      }),
    ).toEqual({ date: "2025-06-15", thighMm: 600 });
    expect(parseStoredBodyEntry({ date: "2025-06-15", weightG: 19_999, armMm: 100 })).toEqual({
      date: "2025-06-15",
      armMm: 100,
    });
    expect(parseStoredBodyEntry({ date: "2025-06-15", weightG: 400_000, armMm: Infinity })).toEqual(
      { date: "2025-06-15", weightG: 400_000 },
    );
  });

  it("drops the entry with no valid value or a bad date", () => {
    expect(parseStoredBodyEntry({ date: "2025-06-15" })).toBeNull();
    expect(parseStoredBodyEntry({ date: "2025-06-15", weightG: 400_001 })).toBeNull();
    expect(parseStoredBodyEntry({ date: "2025-02-30", weightG: 80_000 })).toBeNull();
    expect(parseStoredBodyEntry({ date: 20250615, weightG: 80_000 })).toBeNull();
    expect(parseStoredBodyEntry({ weightG: 80_000 })).toBeNull();
    expect(parseStoredBodyEntry(null)).toBeNull();
    expect(parseStoredBodyEntry("x")).toBeNull();
    expect(parseStoredBodyEntry([1])).toBeNull();
  });

  it("keeps a stored future day, which another time zone may have written", () => {
    expect(parseStoredBodyEntry({ date: "2999-01-01", weightG: 80_000 })).toEqual({
      date: "2999-01-01",
      weightG: 80_000,
    });
  });
});

describe("storableBodyEntry (T2b, D1, D2)", () => {
  it("gives back the entry's own fields when it has a real date and a valid value", () => {
    expect(storableBodyEntry({ date: "2025-06-15", weightG: 80_000, note: "x" } as never)).toEqual({
      date: "2025-06-15",
      weightG: 80_000,
    });
  });

  it("throws a clear error for no valid value or a date that is not a real day", () => {
    for (const entry of [
      { date: "2025-06-15" },
      { date: "2025-06-15", weightG: 1 },
      { date: "2025-02-30", weightG: 80_000 },
      { date: "2025-13-01", weightG: 80_000 },
      { date: "x", weightG: 80_000 },
    ]) {
      expect(() => storableBodyEntry(entry)).toThrow(INVALID_BODY_ENTRY);
    }
  });
});
