import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  connect,
  connectFromEnvironment,
  type FirestoreOptions,
  type WriteOutcome,
} from "./firestoreRest.ts";
import { PERSONAL, PROJECT, ROOT } from "./testing.ts";

const TIME = "2026-12-29T10:00:00Z";
const LEAK = `${ROOT}/users/uid-of-ana ana@example.com "Ana Secreta"`;

type Request = NonNullable<FirestoreOptions["fetch"]>;

/** A database whose answers are these, in order; the last one repeats. */
function answering(answers: (() => Response | Promise<Response>)[], options = {}) {
  const waits: number[] = [];
  const left = [...answers];
  const fetch = vi.fn<Request>(async () => {
    const answer = left.length > 1 ? left.shift() : left[0];
    if (answer === undefined) throw new Error("No answer");
    return answer();
  });
  const sleep = async (ms: number) => void waits.push(ms);
  const db = connect({
    baseUrl: "http://nowhere.test/v1",
    project: PROJECT,
    token: "secret-token",
    fetch,
    sleep,
    ...options,
  });
  return { db, fetch, waits };
}

const status = (code: number) => () => new Response(LEAK, { status: code });
const counted = () =>
  Response.json([
    { result: { aggregateFields: { documents: { integerValue: "7" } } }, readTime: TIME },
  ]);

async function failure(work: Promise<unknown>): Promise<string> {
  const error: unknown = await work.then(
    () => new Error("It did not fail"),
    (reason: unknown) => reason,
  );
  const { message } = error as Error;
  for (const personal of [...PERSONAL, "secret-token"]) expect(message).not.toContain(personal);
  return message;
}

describe("a request that fails", () => {
  it.each([429, 500, 503])("is tried again after a wait when the answer is %i", async (code) => {
    const { db, waits } = answering([status(code), status(code), counted]);
    expect(await db.count()).toEqual({ count: 7, readTime: TIME });
    expect(waits).toEqual([1000, 2000]);
  });

  it("is tried again when the network fails or the answer comes cut", async () => {
    const network = () => Promise.reject(new TypeError(LEAK));
    const cut = () => new Response('[{"document": {"name": "users/uid-of-ana');
    const { db, waits } = answering([network, cut, counted]);
    expect((await db.count()).count).toBe(7);
    expect(waits).toHaveLength(2);
  });

  it("is tried again when the error comes inside an answer that began well", async () => {
    const inside = () => Response.json([{ error: { code: 503, message: LEAK } }]);
    const { db, waits } = answering([inside, counted]);
    expect((await db.count()).count).toBe(7);
    expect(waits).toHaveLength(1);
  });

  it("stops after 5 retries, saying only the status", async () => {
    const { db, fetch, waits } = answering([status(503)]);
    expect(await failure(db.count())).toBe("Firestore answered 503 to the count.");
    expect(fetch).toHaveBeenCalledTimes(6);
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16_000]);
  });

  it("shares those 5 retries with the whole run, as every page read again is paid again", async () => {
    const { db, fetch } = answering([status(503), status(503), status(503), counted, status(503)]);
    await db.count();
    await failure(db.count());
    expect(fetch).toHaveBeenCalledTimes(4 + 3);
  });

  it.each([400, 401, 403, 404])("is not tried again when the answer is %i", async (code) => {
    const { db, fetch } = answering([status(code)]);
    expect(await failure(db.count())).toBe(`Firestore answered ${code} to the count.`);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tells nothing of a network error but that there was no answer", async () => {
    const { db } = answering([() => Promise.reject(new TypeError(LEAK))]);
    expect(await failure(db.count())).toBe("Firestore did not answer to the count.");
  });

  it("does not wait for ever", async () => {
    const { db, fetch } = answering([counted], { timeoutMs: 20 });
    fetch.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error(LEAK)));
        }),
    );
    expect(await failure(db.count())).toBe("Firestore did not answer to the count.");
    expect(fetch).toHaveBeenCalledTimes(6);
  });
});

it("a page that is not one of documents of this database is refused, telling nothing of it", async () => {
  for (const document of [{ name: LEAK }, { name: 5 }, { name: "projects/other/uid-of-ana" }]) {
    const { db } = answering([() => Response.json([{ document, readTime: TIME }])]);
    expect(await failure(db.pages({ readTime: TIME }).next())).toBe(
      "Firestore gave an answer that is not understood to a page of documents.",
    );
  }
});

it("every page is as of the moment of the first one", async () => {
  const page = (id: string, readTime: string) => () =>
    Response.json([
      { document: { name: `${ROOT}/users/${id}`, createTime: TIME, updateTime: TIME }, readTime },
    ]);
  const { db, fetch } = answering(
    [page("1", TIME), page("2", "later"), () => Response.json([{ readTime: "later" }])],
    { pageSize: 1 },
  );
  const paths = [];
  for await (const [document] of db.pages()) paths.push(document?.path);
  expect(paths).toEqual(["users/1", "users/2"]);
  const asked = fetch.mock.calls.map(([, init]) => {
    return (JSON.parse(init.body as string) as { readTime?: string }).readTime;
  });
  expect(asked).toEqual([undefined, TIME, TIME]);
});

it("a zero with a minus sign keeps it, which JSON in JavaScript drops", async () => {
  const name = `${ROOT}/users/u1/history/1`;
  const answer = `[{"document":{"name":"${name}","fields":{"a":{"doubleValue":-0.0},"b":{"doubleValue":0.0}},"createTime":"${TIME}","updateTime":"${TIME}"}}]`;
  const { db } = answering([() => new Response(answer)]);
  const page = (await db.pages({ readTime: TIME }).next()).value;
  expect(JSON.stringify(page?.[0]?.fields)).toBe(
    '{"a":{"doubleValue":"-0"},"b":{"doubleValue":0}}',
  );
});

/** Everything write() tells, one group after another. */
async function outcomesOf(groups: AsyncIterable<WriteOutcome[]>): Promise<WriteOutcome[]> {
  const outcomes: WriteOutcome[] = [];
  for await (const group of groups) outcomes.push(...group);
  return outcomes;
}

it("writes go in parts that fit in one request, by number and by size", async () => {
  const sizes: number[] = [];
  const { db, fetch } = answering([counted]);
  fetch.mockImplementation(async (_url, init) => {
    const { writes } = JSON.parse(init?.body as string) as { writes: unknown[] };
    sizes.push(writes.length);
    return Response.json({ writeResults: writes.map(() => ({})), status: writes.map(() => ({})) });
  });
  const write = (text: string) => ({
    path: "users/u1/history/1",
    fields: { text: { stringValue: text } },
    onlyIf: { exists: false as const },
  });
  expect(await outcomesOf(db.write(Array.from({ length: 450 }, () => write("a"))))).toHaveLength(
    450,
  );
  expect(sizes).toEqual([200, 200, 50]);
  sizes.length = 0;
  await outcomesOf(db.write(Array.from({ length: 5 }, () => write("a".repeat(2_000_000)))));
  expect(sizes).toEqual([2, 2, 1]);
});

it("tells a write whose condition did not hold from one that failed", async () => {
  // google.rpc.Code: not found, already exists, changed since; and denied.
  const status = [{}, { code: 5 }, { code: 6 }, { code: 9 }, { code: 7, message: LEAK }];
  const { db } = answering([() => Response.json({ status })]);
  const onlyIf = { exists: false as const };
  const writes = status.map((_, index) => ({ path: `users/${index}`, fields: {}, onlyIf }));
  expect(await outcomesOf(db.write(writes))).toEqual([
    "written",
    "refused",
    "refused",
    "refused",
    "failed",
  ]);
});

it("after a lost answer, what is not written now may have been written then", async () => {
  const answer = () => Response.json({ status: [{}, { code: 6 }, { code: 14 }] });
  const lost = () => Promise.reject(new TypeError(LEAK));
  const { db } = answering([lost, answer]);
  const onlyIf = { exists: false as const };
  const writes = [1, 2, 3].map((id) => ({ path: `users/${id}`, fields: {}, onlyIf }));
  expect(await outcomesOf(db.write(writes))).toEqual(["written", "unsure", "unsure"]);
  // Only that group: the next one had its answer at once.
  expect(await outcomesOf(db.write(writes))).toEqual(["written", "refused", "failed"]);
});

describe("the database the environment names", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [
      { BACKUP_ACCESS_TOKEN: "secret-token" },
      "the live database",
      `https://firestore.googleapis.com/v1/${ROOT}:runAggregationQuery`,
      "Bearer secret-token",
    ],
    [
      { BACKUP_ACCESS_TOKEN: "secret-token", FIRESTORE_EMULATOR_HOST: "localhost:1" },
      "the emulator",
      `http://localhost:1/v1/${ROOT}:runAggregationQuery`,
      "Bearer owner",
    ],
  ])("is told as it is, and is the one asked (%#)", async (env, told, url, authorization) => {
    const fetch = vi.fn<Request>(async () => counted());
    vi.stubGlobal("fetch", fetch);
    const { db, where } = connectFromEnvironment(PROJECT, env);
    expect(where).toBe(told);
    await db.count();
    expect(fetch.mock.calls[0]?.[0]).toBe(url);
    expect(fetch.mock.calls[0]?.[1].headers).toMatchObject({ authorization });
  });
});
