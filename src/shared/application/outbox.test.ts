// @vitest-environment node
import { describe, expect, it, vi } from "vite-plus/test";
import { withOutbox, type DurableCollection, type OutboxStore, type Pending } from "./outbox";

interface Item {
  id: string;
  order: number;
}
type Draft = Omit<Item, "id">;

function memoryStore(initial: Pending<Draft>[] = []): OutboxStore<Draft> {
  let items = initial;
  return {
    load: () => items,
    save(next) {
      items = next;
    },
  };
}

function fakeCollection() {
  const stored = new Map<string, Draft>();
  let report: ((items: Item[]) => void) | undefined;
  const announce = () => {
    report?.([...stored].map(([id, draft]) => ({ id, ...draft })));
  };
  const collection: DurableCollection<Item, Draft> = {
    subscribe(onData) {
      report = onData;
      return () => {
        report = undefined;
      };
    },
    newId: () => `id-${stored.size}-${Math.random()}`,
    put: vi.fn((id: string, draft: Draft) => {
      stored.set(id, draft);
      announce();
      return Promise.resolve();
    }),
    has: (id) => Promise.resolve(stored.has(id)),
  };
  return { collection, stored, announce };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const parse = (id: string, draft: unknown): Item | null => {
  const order = (draft as Partial<Draft> | null)?.order;
  return typeof order === "number" ? { id, order } : null;
};

function setup({
  store = memoryStore(),
  whenReady = () => Promise.resolve(true),
  fake = fakeCollection(),
} = {}) {
  const outbox = withOutbox<Item, Draft>({
    collection: fake.collection,
    store,
    parse,
    newestFirst: (a, b) => b.order - a.order,
    whenReady,
  });
  return { outbox, store, fake };
}

const flushed = () => new Promise((resolve) => setTimeout(resolve));

describe("withOutbox", () => {
  it("keeps a write durable and visible while the account is not ready", async () => {
    const ready = deferred<boolean>();
    const { outbox, store, fake } = setup({ whenReady: () => ready.promise });
    const onData = vi.fn();
    outbox.subscribe(onData, vi.fn());

    void outbox.add({ order: 1 });

    expect(onData).toHaveBeenLastCalledWith([expect.objectContaining({ order: 1 })]);
    expect(store.load()).toHaveLength(1);
    await flushed();
    expect(fake.collection.put).not.toHaveBeenCalled();
  });

  it("writes once the account is ready, then empties the outbox", async () => {
    const { outbox, store, fake } = setup();
    await outbox.add({ order: 1 });
    await flushed();
    expect(fake.stored.size).toBe(1);
    expect(store.load()).toEqual([]);
  });

  it("writes under the id given, when the item has its own", async () => {
    const { outbox, fake } = setup();
    await outbox.add({ order: 1 }, "own-id");
    expect(fake.collection.put).toHaveBeenCalledWith("own-id", { order: 1 });
    expect([...fake.stored.keys()]).toEqual(["own-id"]);
  });

  it("asks the collection for every item when not asked for a number, as history and contacts do", () => {
    const { outbox, fake } = setup();
    const subscribe = vi.spyOn(fake.collection, "subscribe");
    outbox.subscribe(vi.fn(), vi.fn());
    expect(subscribe).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), undefined);
  });

  it("passes on how many of the newest to read, and still shows every held write (T38)", () => {
    const ready = deferred<boolean>();
    const { outbox, fake } = setup({
      store: memoryStore([
        { id: "held-1", draft: { order: 10 } },
        { id: "held-2", draft: { order: 11 } },
      ]),
      whenReady: () => ready.promise,
    });
    const subscribe = vi.spyOn(fake.collection, "subscribe");
    const onData = vi.fn();
    outbox.subscribe(onData, vi.fn(), 1);
    expect(subscribe).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), 1);
    expect(onData).toHaveBeenLastCalledWith([
      { id: "held-2", order: 11 },
      { id: "held-1", order: 10 },
    ]);
  });

  it("does not show an item twice while it moves to the collection", async () => {
    const { outbox, fake } = setup();
    const onData = vi.fn();
    outbox.subscribe(onData, vi.fn());
    await outbox.add({ order: 1 });
    await flushed();
    fake.announce();
    expect(onData).toHaveBeenLastCalledWith([expect.objectContaining({ order: 1 })]);
  });

  it("sends what a previous page load left behind", async () => {
    const store = memoryStore([{ id: "left", draft: { order: 1 } }]);
    const { fake } = setup({ store });
    await flushed();
    expect(fake.stored.get("left")).toEqual({ order: 1 });
    expect(store.load()).toEqual([]);
  });

  it("does not write again what already reached the collection before a reload", async () => {
    const store = memoryStore([{ id: "left", draft: { order: 1 } }]);
    const fake = fakeCollection();
    fake.stored.set("left", { order: 1 });
    setup({ store, fake });
    await flushed();
    expect(fake.collection.put).not.toHaveBeenCalled();
    expect(store.load()).toEqual([]);
  });

  it("holds writes for a different account until that account is back", async () => {
    const store = memoryStore([{ id: "left", draft: { order: 1 } }]);
    const { fake } = setup({ store, whenReady: () => Promise.resolve(false) });
    await flushed();
    expect(fake.collection.put).not.toHaveBeenCalled();
    expect(store.load()).toHaveLength(1);
  });

  it("keeps the write when the local cache fails, for the next load", async () => {
    const store = memoryStore([{ id: "left", draft: { order: 1 } }]);
    const fake = fakeCollection();
    fake.collection.has = () => Promise.reject(new Error("cache broken"));
    setup({ store, fake });
    await flushed();
    expect(store.load()).toHaveLength(1);
  });

  it("rejects the write when the server refuses it, and forgets it", async () => {
    const fake = fakeCollection();
    fake.collection.put = () => Promise.reject(new Error("denied"));
    fake.collection.has = vi
      .fn<(id: string) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    const { outbox, store } = setup({ fake });
    await expect(outbox.add({ order: 1 })).rejects.toThrow("denied");
    await flushed();
    expect(store.load()).toEqual([]);
  });

  it("reports nothing until it knows something, so an empty list is never a guess", () => {
    const { outbox } = setup({ whenReady: () => new Promise(() => undefined) });
    const onData = vi.fn();
    outbox.subscribe(onData, vi.fn());
    expect(onData).not.toHaveBeenCalled();
  });

  describe("a held draft that removes its item (silent-data-loss D3)", () => {
    const removal = { gone: true } as unknown as Draft;
    function setupRemovals(held: Pending<Draft>[]) {
      const fake = fakeCollection();
      const ready = deferred<boolean>();
      const store = memoryStore(held);
      const outbox = withOutbox<Item, Draft>({
        collection: fake.collection,
        store,
        parse,
        removes: (_id, draft) => (draft as { gone?: boolean }).gone === true,
        newestFirst: (a, b) => b.order - a.order,
        whenReady: () => ready.promise,
      });
      const onData = vi.fn();
      outbox.subscribe(onData, vi.fn());
      return { outbox, store, fake, ready, onData };
    }

    it("hides the item, is no item itself, and is sent like any other", async () => {
      const { fake, store, ready, onData } = setupRemovals([{ id: "a", draft: removal }]);
      // Not an empty list: nothing has answered.
      expect(onData).not.toHaveBeenCalled();
      fake.stored.set("a", { order: 1 });
      fake.stored.set("b", { order: 2 });
      fake.announce();
      expect(onData).toHaveBeenLastCalledWith([{ id: "b", order: 2 }]);
      fake.stored.delete("a");
      ready.resolve(true);
      await flushed();
      expect(fake.collection.put).toHaveBeenCalledWith("a", removal);
      expect(store.load()).toEqual([]);
    });

    it("counts as held, and a later draft takes its place", async () => {
      const { outbox, fake, store, ready, onData } = setupRemovals([]);
      fake.announce();
      void outbox.add({ order: 1 }, "a");
      void outbox.add(removal, "a");
      expect(onData).toHaveBeenLastCalledWith([]);
      expect(store.load()).toHaveLength(1);
      void outbox.add({ order: 3 }, "a");
      expect(onData).toHaveBeenLastCalledWith([{ id: "a", order: 3 }]);
      ready.resolve(true);
      await expect(outbox.flushNow()).resolves.toBe(0);
      expect([...fake.stored]).toEqual([["a", { order: 3 }]]);
    });
  });

  it("tells its listeners again when another tab changes what is held, until they leave", () => {
    let told: () => void = () => undefined;
    const left = vi.fn();
    const store: OutboxStore<Draft> = {
      ...memoryStore(),
      subscribe(listener) {
        told = listener;
        return left;
      },
    };
    const { outbox, fake } = setup({ store, whenReady: () => new Promise(() => undefined) });
    const onData = vi.fn();
    const stop = outbox.subscribe(onData, vi.fn());
    fake.announce();
    store.save([{ id: "theirs", draft: { order: 1 } }]);
    told();
    expect(onData).toHaveBeenLastCalledWith([{ id: "theirs", order: 1 }]);
    expect(left).not.toHaveBeenCalled();
    stop();
    expect(left).toHaveBeenCalledOnce();
  });

  it("ignores a stored draft it cannot read", () => {
    const store = memoryStore([{ id: "bad", draft: { nope: true } as unknown as Draft }]);
    const { outbox } = setup({ store, whenReady: () => new Promise(() => undefined) });
    const onData = vi.fn();
    outbox.subscribe(onData, vi.fn());
    expect(onData).not.toHaveBeenCalled();
  });

  it("does not send a write cancelled while waiting for the account", async () => {
    const ready = deferred<boolean>();
    const { outbox, store, fake } = setup({ whenReady: () => ready.promise });
    void outbox.add({ order: 1 });
    await flushed();
    outbox.cancel(store.load()[0]?.id ?? "");

    ready.resolve(true);
    await flushed();

    expect(fake.collection.put).not.toHaveBeenCalled();
    expect(fake.stored.size).toBe(0);
  });

  it("forgets a write that is cancelled before it was sent", async () => {
    const { outbox, store, fake } = setup({ whenReady: () => new Promise(() => undefined) });
    const onData = vi.fn();
    outbox.subscribe(onData, vi.fn());
    void outbox.add({ order: 1 });
    const id = store.load()[0]?.id ?? "";

    outbox.cancel(id);

    expect(store.load()).toEqual([]);
    expect(onData).toHaveBeenLastCalledWith([]);
    expect(fake.collection.put).not.toHaveBeenCalled();
  });

  it("sends the edited version of a write still waiting for the account", async () => {
    const ready = deferred<boolean>();
    const { outbox, store, fake } = setup({ whenReady: () => ready.promise });
    const onData = vi.fn();
    outbox.subscribe(onData, vi.fn());
    void outbox.add({ order: 1 });
    const id = store.load()[0]?.id ?? "";

    expect(outbox.revise(id, { order: 5 })).toBe(true);
    expect(onData).toHaveBeenLastCalledWith([{ id, order: 5 }]);

    ready.resolve(true);
    await flushed();
    expect(fake.stored.get(id)).toEqual({ order: 5 });
    expect(fake.collection.put).toHaveBeenCalledOnce();
  });

  it("leaves alone a write it does not hold", () => {
    const { outbox, store } = setup({ whenReady: () => new Promise(() => undefined) });
    void outbox.add({ order: 1 });
    expect(outbox.revise("someone-else", { order: 5 })).toBe(false);
    expect(store.load().map(({ draft }) => draft)).toEqual([{ order: 1 }]);
  });

  describe("flushNow", () => {
    it("hands every held write to the collection and reports none left", async () => {
      const store = memoryStore([
        { id: "a", draft: { order: 1 } },
        { id: "b", draft: { order: 2 } },
      ]);
      const { outbox, fake } = setup({ store });

      await expect(outbox.flushNow()).resolves.toBe(0);

      expect(fake.stored.get("a")).toEqual({ order: 1 });
      expect(fake.stored.get("b")).toEqual({ order: 2 });
      expect(store.load()).toEqual([]);
    });

    it("reports what it still holds when the account is not ready", async () => {
      const store = memoryStore([{ id: "left", draft: { order: 1 } }]);
      const { outbox, fake } = setup({ store, whenReady: () => Promise.resolve(false) });

      await expect(outbox.flushNow()).resolves.toBe(1);

      expect(fake.collection.put).not.toHaveBeenCalled();
      expect(store.load()).toHaveLength(1);
    });

    it("reports a write the local cache could not take", async () => {
      const store = memoryStore([{ id: "left", draft: { order: 1 } }]);
      const fake = fakeCollection();
      fake.collection.has = () => Promise.reject(new Error("cache broken"));
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { outbox } = setup({ store, fake });

      await expect(outbox.flushNow()).resolves.toBe(1);

      expect(store.load()).toHaveLength(1);
    });

    it("reports nothing held when there was nothing to send", async () => {
      const { outbox, fake } = setup();
      await expect(outbox.flushNow()).resolves.toBe(0);
      expect(fake.collection.put).not.toHaveBeenCalled();
    });
  });

  it("sends the edited version when the edit lands while the write is being checked", async () => {
    const fake = fakeCollection();
    const check = deferred<boolean>();
    const has = fake.collection.has;
    let held = true;
    fake.collection.has = (id) => (held ? ((held = false), check.promise) : has(id));
    const { outbox, store } = setup({ fake });
    void outbox.add({ order: 1 });
    await flushed();
    const id = store.load()[0]?.id ?? "";

    outbox.revise(id, { order: 5 });
    check.resolve(false);
    await flushed();

    expect(fake.collection.put).toHaveBeenCalledWith(id, { order: 5 });
    expect(fake.stored.get(id)).toEqual({ order: 5 });
  });

  /** A collection whose next check of the local cache waits until the test answers it. */
  function heldCheck(fake = fakeCollection()) {
    const check = deferred<boolean>();
    const has = fake.collection.has;
    let calls = 0;
    const holdOn = { call: 1 };
    fake.collection.has = (id) => (++calls === holdOn.call ? check.promise : has(id));
    return { fake, check, holdOn };
  }

  describe("a write removed while it is being checked", () => {
    it("is never written after it was deleted", async () => {
      const { fake, check } = heldCheck();
      const { outbox, store } = setup({ fake });
      void outbox.add({ order: 1 });
      await flushed();
      const id = store.load()[0]?.id ?? "";

      outbox.cancel(id);
      check.resolve(false);
      await flushed();

      expect(fake.collection.put).not.toHaveBeenCalled();
      expect(fake.stored.has(id)).toBe(false);
    });

    it("is never written after the account's pending writes were discarded", async () => {
      const { fake, check } = heldCheck();
      const store = memoryStore([{ id: "left", draft: { order: 1 } }]);
      setup({ store, fake });
      await flushed();

      store.save([]);
      check.resolve(false);
      await flushed();

      expect(fake.collection.put).not.toHaveBeenCalled();
      expect(fake.stored.has("left")).toBe(false);
    });

    it("still answers a save that another tab sent meanwhile", async () => {
      const { fake, check } = heldCheck();
      const { outbox, store } = setup({ fake });
      const saved = outbox.add({ order: 1 });
      await flushed();
      const id = store.load()[0]?.id ?? "";

      // Another tab sharing this storage sent it and dropped it.
      fake.stored.set(id, { order: 1 });
      store.save([]);
      check.resolve(false);

      await expect(saved).resolves.toBeUndefined();
      expect(fake.stored.get(id)).toEqual({ order: 1 });
    });
  });

  it("keeps an edit made while the older version is being confirmed, and sends it", async () => {
    const { fake, check, holdOn } = heldCheck();
    holdOn.call = 2;
    const { outbox, store } = setup({ fake });
    void outbox.add({ order: 1 });
    await flushed();
    const id = store.load()[0]?.id ?? "";
    expect(fake.collection.put).toHaveBeenCalledWith(id, { order: 1 });

    // Another tab revises it after the older version was handed over, before it was dropped.
    expect(outbox.revise(id, { order: 5 })).toBe(true);
    check.resolve(true);
    await flushed();

    expect(fake.stored.get(id)).toEqual({ order: 5 });
    expect(fake.collection.put).toHaveBeenLastCalledWith(id, { order: 5 });
    expect(store.load()).toEqual([]);
  });

  it("drops a write once the version sent is the one it holds", async () => {
    const { outbox, store, fake } = setup();
    await outbox.add({ order: 1 });
    await flushed();
    expect(fake.collection.put).toHaveBeenCalledOnce();
    expect(store.load()).toEqual([]);
  });

  /** Firestore's listeners stop for good after an error, so only a new one can answer. */
  describe("after its read failed (silent-data-loss D2)", () => {
    /** A collection whose reads the test answers or fails, each on its own. */
    function heldReads(initial: Pending<Draft>[] = []) {
      const reads: {
        answer: (items: Item[]) => void;
        fail: (error: Error) => void;
        stopped: boolean;
      }[] = [];
      const fake = fakeCollection();
      fake.collection.subscribe = (onData, onError) => {
        const read = { answer: onData, fail: onError, stopped: false };
        reads.push(read);
        return () => {
          read.stopped = true;
        };
      };
      const ready = deferred<boolean>();
      const { outbox, store } = setup({
        store: memoryStore(initial),
        fake,
        whenReady: () => ready.promise,
      });
      const listen = () => {
        const told: unknown[][] = [];
        const onError = vi.fn();
        const stop = outbox.subscribe((...news) => {
          told.push(news);
        }, onError);
        return { told, onError, stop };
      };
      return { outbox, store, reads, ready, listen };
    }
    const a = { id: "a", order: 1 };
    const b = { id: "b", order: 2 };
    const boom = new Error("boom");

    it("tells a save with what it had as unread, and reads again once, until that read answers", () => {
      const { outbox, reads, listen } = heldReads();
      const { told, onError } = listen();
      reads[0]!.answer([a]);
      reads[0]!.fail(boom);
      void outbox.add({ order: 2 }, "b");
      expect(reads).toHaveLength(2);
      expect(reads.map(({ stopped }) => stopped)).toEqual([true, false]);
      void outbox.add({ order: 3 }, "c");
      expect(reads).toHaveLength(2);
      expect(told).toEqual([[[a]], [[b, a], "unread"], [[{ id: "c", order: 3 }, b, a], "unread"]]);
      reads[1]!.answer([b, a]);
      expect(told.at(-1)).toEqual([[{ id: "c", order: 3 }, b, a]]);
      expect(onError).toHaveBeenCalledTimes(1);
    });

    it("passes a failure of the new read on, and the next change reads again", () => {
      const { outbox, reads, listen } = heldReads();
      const { onError } = listen();
      reads[0]!.fail(boom);
      void outbox.add({ order: 2 }, "b");
      reads[1]!.fail(boom);
      expect(onError).toHaveBeenCalledTimes(2);
      outbox.cancel("b");
      expect(reads).toHaveLength(3);
      // An edit of one it does not hold is still a change the failed read cannot show.
      reads[2]!.fail(boom);
      expect(outbox.revise("stored", { order: 5 })).toBe(false);
      expect(reads).toHaveLength(4);
    });

    it("tells a new listener what is held as unread too, until the collection answers", () => {
      const { reads, listen } = heldReads([{ id: "b", draft: { order: 2 } }]);
      const first = listen();
      expect(first.told).toEqual([[[b]]]);
      reads[0]!.fail(boom);
      first.stop();
      const second = listen();
      expect(second.told).toEqual([[[b], "unread"]]);
      reads[1]!.answer([a]);
      expect(second.told.at(-1)).toEqual([[b, a]]);
      const third = listen();
      expect(third.told).toEqual([[[b]]]);
    });

    it("reads again when one it held was sent, and never for a listener that left", async () => {
      const { outbox, reads, ready, listen } = heldReads();
      const { stop } = listen();
      void outbox.add({ order: 2 }, "b");
      reads[0]!.fail(boom);
      expect(reads).toHaveLength(1);
      ready.resolve(true);
      await flushed();
      expect(reads).toHaveLength(2);
      reads[1]!.fail(boom);
      stop();
      void outbox.add({ order: 3 }, "c");
      await flushed();
      expect(reads).toHaveLength(2);
    });

    it("never reads again while its read is fine, whatever changes", async () => {
      const { outbox, reads, ready, listen } = heldReads();
      const { told } = listen();
      reads[0]!.answer([a]);
      void outbox.add({ order: 2 }, "b");
      outbox.revise("b", { order: 4 });
      expect(outbox.revise("a", { order: 5 })).toBe(false);
      ready.resolve(true);
      await flushed();
      outbox.cancel("a");
      expect(reads).toHaveLength(1);
      expect(reads[0]!.stopped).toBe(false);
      // The answer, the save, its edit, its end here and the removal: an edit of one not held here
      // tells nothing.
      expect(told).toHaveLength(5);
      expect(told.every((news) => news.length === 1)).toBe(true);
    });
  });
});
