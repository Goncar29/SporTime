import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ListNews, SubscribeToList } from "../application/liveList";
import { useLiveList } from "./useLiveList";

/** A store whose answers the test sends, and that counts its reads. */
function heldStore() {
  let answer: (items: string[], news?: ListNews) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  let reads = 0;
  const subscribe: SubscribeToList<string> = (onData, onError) => {
    reads += 1;
    answer = onData;
    fail = onError;
    return () => undefined;
  };
  return {
    subscribe,
    answer: (items: string[], news?: ListNews) => {
      act(() => {
        answer(items, news);
      });
    },
    fail: (error: Error) => {
      act(() => {
        fail(error);
      });
    },
    reads: () => reads,
  };
}

describe("useLiveList", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the same result across renders until the list answers again", () => {
    const store = heldStore();
    const { result, rerender } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
    const loading = result.current;
    rerender();
    expect(result.current).toBe(loading);
    store.answer(["a"]);
    const answered = result.current;
    expect(answered).not.toBe(loading);
    expect(answered.items).toEqual(["a"]);
    rerender();
    expect(result.current).toBe(answered);
    expect(result.current.retry).toBe(loading.retry);
  });

  it("shows loading, not the failure, while a retried read has not answered", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = heldStore();
    const { result } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
    store.answer(["a"]);
    store.fail(new Error("boom"));
    expect(result.current).toMatchObject({ items: ["a"], failed: true, failure: "unknown" });
    act(() => {
      result.current.retry();
    });
    expect(store.reads()).toBe(2);
    expect(result.current).toMatchObject({ items: null, failed: false, failure: null });
    store.answer(["a", "b"]);
    expect(result.current).toMatchObject({ items: ["a", "b"], failed: false, failure: null });
  });

  it("leaves a healthy list as it is when asked to retry", () => {
    const store = heldStore();
    const { result } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
    store.answer(["a"]);
    const answered = result.current;
    act(() => {
      result.current.retry();
    });
    expect(store.reads()).toBe(1);
    expect(result.current).toBe(answered);
    expect(result.current).toMatchObject({ items: ["a"], failed: false, failure: null });
  });

  it("retries again when the retried read fails too", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = heldStore();
    const { result } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
    store.fail(new Error("boom"));
    act(() => {
      result.current.retry();
    });
    store.fail(new Error("boom again"));
    expect(result.current).toMatchObject({ items: null, failed: true, failure: "unknown" });
    act(() => {
      result.current.retry();
    });
    expect(store.reads()).toBe(3);
    store.answer(["a"]);
    expect(result.current).toMatchObject({ items: ["a"], failed: false, failure: null });
  });

  describe("told what is known without a read (silent-data-loss D2)", () => {
    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it("shows it and stays failed, until a read answers", () => {
      const store = heldStore();
      const { result } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
      store.answer(["a"]);
      store.fail(new Error("boom"));
      store.answer(["new", "a"], "unread");
      expect(result.current).toMatchObject({
        items: ["new", "a"],
        failed: true,
        failure: "unknown",
      });
      // Still failed, so it can still be retried.
      act(() => {
        result.current.retry();
      });
      expect(store.reads()).toBe(2);
      store.answer(["a", "b"]);
      expect(result.current).toMatchObject({ items: ["a", "b"], failed: false, failure: null });
    });

    it("stays loading while retried, and shows it only with the failure", () => {
      const store = heldStore();
      const { result } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
      store.fail(new Error("boom"));
      act(() => {
        result.current.retry();
      });
      store.answer(["new"], "unread");
      expect(result.current).toMatchObject({ items: null, failed: false });
      store.fail(new Error("boom again"));
      expect(result.current).toMatchObject({ items: ["new"], failed: true });
    });

    it("takes nothing known for unknown, not for an empty list", () => {
      const store = heldStore();
      const { result } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
      store.fail(new Error("boom"));
      store.answer(["new"], "unread");
      store.answer([], "unread");
      expect(result.current).toMatchObject({ items: null, failed: true });
    });
  });

  describe("whether its read has answered (silent-data-loss T2b)", () => {
    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it("has not before the first answer, though the list told then shows as ever", () => {
      const store = heldStore();
      const { result } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
      expect(result.current).toMatchObject({ items: null, answered: false });
      store.answer(["held"], "beforeAnswer");
      expect(result.current).toMatchObject({
        items: ["held"],
        failed: false,
        failure: null,
        answered: false,
      });
      store.answer(["held", "a"]);
      expect(result.current).toMatchObject({ items: ["held", "a"], answered: true });
    });

    it("has not from a failure until a new read answers", () => {
      const store = heldStore();
      const { result } = renderHook(() => useLiveList(store.subscribe, "Loading things"));
      store.answer(["a"]);
      store.fail(new Error("boom"));
      expect(result.current).toMatchObject({ items: ["a"], failed: true, answered: false });
      store.answer(["new", "a"], "unread");
      expect(result.current).toMatchObject({ items: ["new", "a"], answered: false });
      act(() => {
        result.current.retry();
      });
      expect(result.current).toMatchObject({ items: null, answered: false });
      store.answer(["a"]);
      expect(result.current).toMatchObject({ items: ["a"], answered: true });
    });
  });
});

it("passes on that older items are left, until told otherwise (durable-removals S3)", () => {
  let tell: Parameters<SubscribeToList<string>>[0] = () => undefined;
  const subscribe: SubscribeToList<string> = (onData) => {
    tell = onData;
    return () => undefined;
  };
  const { result } = renderHook(() => useLiveList(subscribe, "Loading things"));
  act(() => {
    tell(["a"], undefined, true);
  });
  expect(result.current).toMatchObject({ items: ["a"], more: true, answered: true });
  act(() => {
    tell(["a"]);
  });
  expect(result.current.more).toBeUndefined();
});
