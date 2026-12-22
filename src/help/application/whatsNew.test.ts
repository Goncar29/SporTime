import { describe, expect, it } from "vite-plus/test";
import type { HelpState } from "../domain/helpState";
import { NEWS } from "../domain/news";
import { HELP_TOPICS } from "../domain/helpTopic";
import type { HelpStore } from "./ports";
import { dismissTip, markNewsSeen, newsToShow, readHelpState } from "./helpProgress";

/** A store kept in memory, as localStorage keeps it between visits. */
function memoryStore(initial: string | null = null) {
  let stored = initial;
  const store: HelpStore = {
    get: () => stored,
    set: (state: HelpState) => {
      stored = JSON.stringify(state);
    },
  };
  return { store, stored: () => stored };
}

const IDS = ["2026-12-supersets", "2026-12-muscle-map"];

describe("the What's new entries (D4)", () => {
  it("starts with supersets and the muscle map, newest first, each on a help topic", () => {
    expect(NEWS).toEqual([
      { id: "2026-12-supersets", topic: "supersets" },
      { id: "2026-12-muscle-map", topic: "muscleMap" },
    ]);
    for (const { topic } of NEWS) expect(HELP_TOPICS).toContain(topic);
    expect(new Set(NEWS.map(({ id }) => id)).size).toBe(NEWS.length);
  });
});

describe("newsToShow (D4, D6)", () => {
  it("shows nothing on a new install and marks every entry seen, silently", () => {
    const memory = memoryStore();
    expect(newsToShow(memory.store, IDS)).toEqual([]);
    expect(readHelpState(memory.store)).toEqual({ tips: [], news: IDS });
    // And still nothing the next time.
    expect(newsToShow(memory.store, IDS)).toEqual([]);
  });

  it("shows the entries a returning device has not seen, in their order, until marked seen", () => {
    const memory = memoryStore(
      JSON.stringify({ tips: ["supersets"], news: ["2026-12-muscle-map"] }),
    );
    expect(newsToShow(memory.store, IDS)).toEqual(["2026-12-supersets"]);
    // Asking again changes nothing: only closing the sheet marks them.
    expect(newsToShow(memory.store, IDS)).toEqual(["2026-12-supersets"]);
    markNewsSeen(memory.store, ["2026-12-supersets"]);
    expect(newsToShow(memory.store, IDS)).toEqual([]);
    expect(readHelpState(memory.store).tips).toEqual(["supersets"]);
  });

  it("shows every entry to a device that recorded news but none of these", () => {
    const memory = memoryStore(JSON.stringify({ tips: [], news: [] }));
    expect(newsToShow(memory.store, IDS)).toEqual(IDS);
    expect(memory.stored()).toBe(JSON.stringify({ tips: [], news: [] }));
  });

  it("treats a missing or broken record of the news as a new install: no sheet, all seen", () => {
    for (const broken of [
      "{broken",
      "[1, 2]",
      '"text"',
      "null",
      JSON.stringify({ tips: ["muscleMap"] }),
      JSON.stringify({ tips: ["muscleMap"], news: "2026-12-supersets" }),
      JSON.stringify({ tips: ["muscleMap"], news: [1, "2026-12-supersets"] }),
    ]) {
      const memory = memoryStore(broken);
      expect(newsToShow(memory.store, IDS)).toEqual([]);
      expect(readHelpState(memory.store).news).toEqual(IDS);
    }
    // The dismissed tips of a value whose news alone is broken are kept.
    const memory = memoryStore(JSON.stringify({ tips: ["muscleMap"], news: 7 }));
    newsToShow(memory.store, IDS);
    expect(readHelpState(memory.store)).toEqual({ tips: ["muscleMap"], news: IDS });
  });

  it("does not break when storage is blocked: it then shows nothing", () => {
    // A blocked store reads nothing and keeps nothing, as localStorageHelpStore does.
    const blocked: HelpStore = { get: () => null, set: () => undefined };
    expect(newsToShow(blocked, IDS)).toEqual([]);
    expect(newsToShow(blocked, IDS)).toEqual([]);
  });

  it("a tip dismissed after the start keeps the news recorded", () => {
    const memory = memoryStore();
    newsToShow(memory.store, IDS);
    dismissTip(memory.store, "supersets");
    expect(newsToShow(memory.store, [...IDS, "2027-01-next"])).toEqual(["2027-01-next"]);
  });
});
