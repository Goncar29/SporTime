import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { SubscribeToNewest } from "../application/liveList";
import { withOutbox, type Pending } from "../application/outbox";
import { useNewestList } from "./useNewestList";

interface Dated {
  id: string;
  createdAt: number;
}

/**
 * Saved items read through an outbox that still holds one save, as on a device whose save has not
 * reached Firestore yet (T40). Each read answers when the test says so.
 */
function heldSaveOutbox() {
  const reads: {
    newest: number | undefined;
    answer: (items: Dated[]) => void;
    fail: (error: Error) => void;
    stopped: boolean;
  }[] = [];
  let held: Pending<{ createdAt: number }>[] = [{ id: "held", draft: { createdAt: 1000 } }];
  const outbox = withOutbox<Dated, { createdAt: number }>({
    collection: {
      subscribe(onData, onError, newest) {
        const read = { newest, answer: onData, fail: onError, stopped: false };
        reads.push(read);
        return () => {
          read.stopped = true;
        };
      },
      newId: () => "new",
      put: () => new Promise(() => undefined),
      has: () => Promise.resolve(false),
    },
    store: {
      load: () => held,
      save: (items) => {
        held = items;
      },
    },
    parse: (id, draft) => ({ id, ...(draft as { createdAt: number }) }),
    newestFirst: (a, b) => b.createdAt - a.createdAt,
    // Never ready, so the save stays held on the device.
    whenReady: () => Promise.resolve(false),
  });
  const stored = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `s${index + 1}`, createdAt: 100 - index }));
  return {
    outbox,
    subscribe: outbox.subscribe,
    /** The latest read fails, and stops for good. */
    fail: () => {
      act(() => {
        reads.at(-1)!.fail(new Error("boom"));
      });
    },
    reads,
    /** The latest read answers with the newest it asked for, out of `total` stored. */
    answer: (total: number) => {
      const read = reads.at(-1)!;
      act(() => {
        read.answer(stored(Math.min(total, read.newest ?? total)));
      });
    },
  };
}

const ids = (items: readonly Dated[] | null) => items?.map(({ id }) => id);
const storedIds = (count: number) => Array.from({ length: count }, (_, index) => `s${index + 1}`);

/** A store whose answers the test sends, and that records how many items each read asked for. */
function heldStore() {
  let answer: (items: string[]) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const asked: (number | undefined)[] = [];
  let stopped = 0;
  const subscribe: SubscribeToNewest<string> = (onData, onError, newest) => {
    asked.push(newest);
    answer = onData;
    fail = onError;
    return () => {
      stopped += 1;
    };
  };
  return {
    subscribe,
    answer: (items: string[]) => {
      act(() => {
        answer(items);
      });
    },
    fail: (error: Error) => {
      act(() => {
        fail(error);
      });
    },
    asked,
    stopped: () => stopped,
  };
}

const named = (count: number) => Array.from({ length: count }, (_, index) => `item ${index + 1}`);

describe("useNewestList (T38)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks for one more than a page, shows a page and offers more", () => {
    const store = heldStore();
    const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
    expect(result.current).toMatchObject({ items: null, hasMore: false, failed: false });
    store.answer(named(21));
    expect(store.asked).toEqual([21]);
    expect(result.current.items).toEqual(named(20));
    expect(result.current.hasMore).toBe(true);
  });

  it("offers nothing more when every item fits", () => {
    const store = heldStore();
    const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
    store.answer(named(20));
    expect(result.current.items).toEqual(named(20));
    expect(result.current.hasMore).toBe(false);
  });

  it("shows more by asking for the next page, keeping what is shown until it answers", () => {
    const store = heldStore();
    const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
    store.answer(named(21));
    act(() => {
      result.current.showMore();
    });
    expect(store.asked).toEqual([21, 41]);
    // The read for fewer stays until the bigger one answers (T40), then stops.
    expect(store.stopped()).toBe(0);
    expect(result.current.items).toEqual(named(20));
    expect(result.current.hasMore).toBe(true);
    store.answer(named(25));
    expect(store.stopped()).toBe(1);
    expect(result.current.items).toEqual(named(25));
    expect(result.current.hasMore).toBe(false);
  });

  it("stops both reads when it goes away before the bigger one answers", () => {
    const store = heldStore();
    const { result, unmount } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
    store.answer(named(21));
    act(() => {
      result.current.showMore();
    });
    unmount();
    expect(store.stopped()).toBe(2);
  });

  it("asks once when Show more is pressed again before the answer", () => {
    const store = heldStore();
    const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
    store.answer(named(21));
    act(() => {
      result.current.showMore();
    });
    act(() => {
      result.current.showMore();
    });
    expect(store.asked).toEqual([21, 41]);
  });

  it("keeps the same result across renders until the list answers again", () => {
    const store = heldStore();
    const { result, rerender } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
    store.answer(named(3));
    const answered = result.current;
    rerender();
    expect(result.current).toBe(answered);
  });

  it("keeps what was shown, and Show more, while a save is held until the bigger read answers (T40)", () => {
    const store = heldSaveOutbox();
    const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
    store.answer(50);
    const shown = ["held", ...storedIds(19)];
    expect(ids(result.current.items)).toEqual(shown);
    expect(result.current.hasMore).toBe(true);
    act(() => {
      result.current.showMore();
    });
    expect(store.reads.map(({ newest }) => newest)).toEqual([21, 41]);
    expect(ids(result.current.items)).toEqual(shown);
    expect(result.current.hasMore).toBe(true);
    store.answer(50);
    expect(ids(result.current.items)).toEqual(["held", ...storedIds(39)]);
    expect(result.current.hasMore).toBe(true);
    // The read for fewer is stopped once the bigger one answers.
    expect(store.reads.map(({ stopped }) => stopped)).toEqual([true, false]);
  });

  it("keeps what was shown when a read fails, and says why", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = heldStore();
    const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
    store.answer(named(3));
    store.fail(new Error("boom"));
    expect(result.current).toMatchObject({
      items: named(3),
      failed: true,
      failure: "unknown",
      hasMore: false,
    });
  });

  describe("after its read failed (silent-data-loss D2)", () => {
    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it("shows a save held here with what it had, still failed, until a read answers", () => {
      const store = heldSaveOutbox();
      const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
      store.answer(3);
      store.fail();
      act(() => {
        void store.outbox.add({ createdAt: 2000 }, "later");
      });
      expect(store.reads).toHaveLength(2);
      expect(ids(result.current.items)).toEqual(["later", "held", ...storedIds(3)]);
      expect(result.current).toMatchObject({ failed: true, failure: "unknown" });
      store.answer(4);
      expect(ids(result.current.items)).toEqual(["later", "held", ...storedIds(4)]);
      expect(result.current).toMatchObject({ failed: false, failure: null });
    });

    it("stays failed when Show more reads again, until that read answers, even with fewer", () => {
      const store = heldSaveOutbox();
      const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
      store.answer(50);
      const shown = ["held", ...storedIds(19)];
      store.fail();
      act(() => {
        result.current.showMore();
      });
      expect(store.reads).toHaveLength(2);
      expect(ids(result.current.items)).toEqual(shown);
      expect(result.current).toMatchObject({ failed: true, hasMore: true });
      // Others were deleted meanwhile, which the failed read never told.
      store.answer(10);
      expect(ids(result.current.items)).toEqual(["held", ...storedIds(10)]);
      expect(result.current).toMatchObject({ failed: false, hasMore: false });
    });

    it("shows a save held here only with the failure when the new subscription fails too", () => {
      const store = heldSaveOutbox();
      const first = renderHook(() => useNewestList(store.subscribe, "Loading things"));
      store.fail();
      first.unmount();
      const { result } = renderHook(() => useNewestList(store.subscribe, "Loading things"));
      expect(result.current).toMatchObject({ items: null, failed: false });
      store.fail();
      expect(ids(result.current.items)).toEqual(["held"]);
      expect(result.current).toMatchObject({ failed: true, hasMore: false });
    });
  });
});

describe("a list told short, with older items left (durable-removals S3)", () => {
  it("offers Show more, which reads a bigger page", () => {
    const asked: (number | undefined)[] = [];
    let tell: Parameters<SubscribeToNewest<string>>[0] = () => undefined;
    const subscribe: SubscribeToNewest<string> = (onData, _onError, newest) => {
      asked.push(newest);
      tell = onData;
      return () => undefined;
    };
    const { result } = renderHook(() => useNewestList(subscribe, "Loading things", 2));
    act(() => {
      tell(["a"], undefined, true);
    });
    expect(result.current).toMatchObject({ items: ["a"], hasMore: true, failed: false });
    act(() => {
      result.current.showMore();
    });
    expect(asked).toEqual([3, 5]);
    act(() => {
      tell(["a", "b"]);
    });
    expect(result.current).toMatchObject({ items: ["a", "b"], hasMore: false });
  });
});
