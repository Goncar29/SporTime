import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createLocalStorageOutboxStore } from "../../shared/infrastructure/localStorageOutboxStore";
import type { BodyEntry } from "../domain/bodyEntry";
import {
  bodyOutboxKey,
  createLocalStorageBodyOutbox,
  refusedBodyDaysKey,
} from "./bodyOutboxStores";

const entry: BodyEntry = { date: "2025-03-01", weightG: 80_000 };

const keys = () =>
  Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? "").sort(
    (a, b) => (a < b ? -1 : a > b ? 1 : 0),
  );

describe("the body log's outbox and refused days on this device (T5d, L19)", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps held days under the outbox key and refused days next to it", () => {
    expect(bodyOutboxKey("u1")).toBe("sportime.outbox.body.u1");
    expect(refusedBodyDaysKey("u1")).toBe("sportime.outbox.body.u1.refused");
    const { store, refused } = createLocalStorageBodyOutbox("u1");
    store.put?.({ id: entry.date, draft: entry });
    refused.save(["2025-03-01", "2025-02-01"]);

    expect(createLocalStorageOutboxStore("sportime.outbox.body.u1").load()).toEqual([
      { id: entry.date, draft: entry },
    ]);
    expect(localStorage.getItem("sportime.outbox.body.u1.refused")).toBe(
      '["2025-03-01","2025-02-01"]',
    );
    // A later page load reads them back, and the outbox does not mistake them for held days.
    const later = createLocalStorageBodyOutbox("u1");
    expect(later.refused.load()).toEqual(["2025-03-01", "2025-02-01"]);
    expect(later.store.load()).toEqual([{ id: entry.date, draft: entry }]);
  });

  it("forgets the key once no refused day is left", () => {
    const { refused } = createLocalStorageBodyOutbox("u1");
    refused.save(["2025-03-01"]);
    refused.save([]);
    expect(localStorage.getItem("sportime.outbox.body.u1.refused")).toBeNull();
  });

  it("ignores what it cannot read: corrupt JSON, another shape, or anything but days", () => {
    for (const raw of ["{not json", '{"2025-03-01":true}', '"2025-03-01"', "null"]) {
      localStorage.setItem("sportime.outbox.body.u1.refused", raw);
      expect(createLocalStorageBodyOutbox("u1").refused.load()).toEqual([]);
    }
    localStorage.setItem(
      "sportime.outbox.body.u1.refused",
      '["2025-03-01", 7, null, "x", "2025-02-01"]',
    );
    expect(createLocalStorageBodyOutbox("u1").refused.load()).toEqual(["2025-03-01", "2025-02-01"]);
  });

  it("ignores blocked storage, reading nothing and keeping nothing", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { refused } = createLocalStorageBodyOutbox("u1");
    expect(refused.load()).toEqual([]);
    expect(() => {
      refused.save(["2025-03-01"]);
    }).not.toThrow();
  });

  it("discards held and refused days, and only this account's, as sign-out and account deletion do", () => {
    const mine = createLocalStorageBodyOutbox("u1");
    mine.store.put?.({ id: entry.date, draft: entry });
    mine.refused.save(["2025-03-01"]);
    const theirs = createLocalStorageBodyOutbox("u2");
    theirs.store.put?.({ id: entry.date, draft: entry });
    theirs.refused.save(["2025-02-01"]);

    createLocalStorageBodyOutbox("u1").discard();

    expect(keys()).toEqual([
      "sportime.outbox.body#2025-03-01.u2",
      "sportime.outbox.body.u2.refused",
    ]);
    expect(createLocalStorageBodyOutbox("u1").store.load()).toEqual([]);
    expect(createLocalStorageBodyOutbox("u1").refused.load()).toEqual([]);
  });
});
