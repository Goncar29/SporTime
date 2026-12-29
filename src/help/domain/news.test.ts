// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { HELP_TOPICS } from "./helpTopic";
import { NEWS, listedNews, newsForAccount, startOfNewsDay, type NewsEntry } from "./news";

const ENTRY: NewsEntry = { id: "2026-12-supersets", topic: "supersets", date: "2026-12-22" };
/** Local times, as the entry's day starts at local midnight. */
const at = (day: number, hours = 0, minutes = 0) =>
  new Date(2026, 11, day, hours, minutes).getTime();

describe("the What's new entries (D4, D7)", () => {
  it("are feedback, the gym mode, the muscles by week, the measures of Progress, the next weight, my exercises, supersets and the muscle map, newest first, each on a help topic and dated", () => {
    expect(NEWS).toEqual([
      { id: "2026-12-feedback", topic: "feedback", date: "2026-12-29" },
      { id: "2026-12-gym-mode", topic: "gymMode", date: "2026-12-28" },
      { id: "2026-12-weekly-muscles", topic: "progress", date: "2026-12-27" },
      { id: "2026-12-progress-measures", topic: "progress", date: "2026-12-26" },
      { id: "2026-12-next-weight", topic: "nextWeight", date: "2026-12-26" },
      { id: "2026-12-my-exercises", topic: "myExercises", date: "2026-12-25" },
      { id: "2026-12-supersets", topic: "supersets", date: "2026-12-22" },
      { id: "2026-12-muscle-map", topic: "muscleMap", date: "2026-12-22" },
    ]);
    for (const { topic, date } of NEWS) {
      expect(HELP_TOPICS).toContain(topic);
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(new Set(NEWS.map(({ id }) => id)).size).toBe(NEWS.length);
  });

  it("an entry's day starts at local midnight", () => {
    expect(startOfNewsDay("2026-12-22")).toBe(new Date(2026, 11, 22).getTime());
    expect(startOfNewsDay("2027-01-05")).toBe(new Date(2027, 0, 5).getTime());
  });
});

describe("newsForAccount (D7)", () => {
  it.each([
    ["created the day before", at(21, 23, 59), [], [ENTRY]],
    ["created long before", new Date(2025, 0, 1).getTime(), [], [ENTRY]],
    ["created at the start of the entry's day", at(22), [], []],
    ["created later on the entry's day", at(22, 15), [], []],
    ["created after the entry's day", at(23), [], []],
    ["of unknown creation time", null, [], []],
    ["created before, but this device saw it", at(1), [ENTRY.id], []],
  ] as const)("an account %s", (_, createdAt, seen, shown) => {
    expect(newsForAccount([ENTRY], seen, createdAt)).toEqual(shown);
  });

  it("keeps the entries' order and judges each by its own date", () => {
    const older: NewsEntry = { id: "2026-11-older", topic: "routines", date: "2026-11-01" };
    const newer: NewsEntry = { id: "2027-01-newer", topic: "plates", date: "2027-01-10" };
    const entries = [newer, ENTRY, older];
    expect(newsForAccount(entries, [], at(1))).toEqual([newer, ENTRY]);
    expect(newsForAccount(entries, [ENTRY.id], new Date(2026, 9, 1).getTime())).toEqual([
      newer,
      older,
    ]);
    expect(newsForAccount(entries, [], new Date(2027, 0, 10).getTime())).toEqual([]);
  });

  it("shows nothing for a creation time that is not a number", () => {
    expect(newsForAccount([ENTRY], [], Number.NaN)).toEqual([]);
  });
});

describe("listedNews (weekly-muscles D9)", () => {
  it("lists a topic once, by its newest entry: they share the topic's text", () => {
    const listed = listedNews(NEWS).map(({ id }) => id);
    expect(listed).toEqual([
      "2026-12-feedback",
      "2026-12-gym-mode",
      "2026-12-weekly-muscles",
      "2026-12-next-weight",
      "2026-12-my-exercises",
      "2026-12-supersets",
      "2026-12-muscle-map",
    ]);
    // The older one is still listed where it is the only one to show.
    const older = NEWS.filter(({ id }) => id === "2026-12-progress-measures");
    expect(listedNews(older)).toEqual(older);
  });
});
