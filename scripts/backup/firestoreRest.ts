/**
 * The little of Firestore's REST API that the backups need. No npm package is used, so none ever
 * holds everyone's data. The values stay as REST gives them, so no conversion can spoil one.
 *
 * No failure tells a path, an id, a field or an answer's text: only what was asked and the status.
 */
import { BackupFailure } from "./failure.ts";

export type Fields = Record<string, unknown>;

export interface StoredDocument {
  /** Relative to the database's root, like `users/abc/history/1`. */
  path: string;
  fields: Fields;
  createTime: string;
  updateTime: string;
}

export interface Write {
  path: string;
  /** The whole document: a field that is not here is not kept. */
  fields: Fields;
  /** Firestore refuses the write if this no longer holds. */
  onlyIf: { exists: false } | { updateTime: string };
}

/**
 * `refused`: its `onlyIf` did not hold. `failed`: anything else. `unsure`: either of them after a
 * try whose answer was lost, which may have written it.
 */
export type WriteOutcome = "written" | "refused" | "failed" | "unsure";

export interface FirestoreOptions {
  /** `https://firestore.googleapis.com/v1`, or the emulator's. */
  baseUrl: string;
  project: string;
  token: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<unknown>;
  pageSize?: number;
  timeoutMs?: number;
}

export type Firestore = ReturnType<typeof connect>;

const LIVE_URL = "https://firestore.googleapis.com/v1";

/**
 * For the whole run, not for each request: a page read again is paid again, and the free quota of
 * reads is everyone's (backups D6). With 5, at most 1,500 reads more than the documents there are.
 */
const RETRIES = 5;
const FIRST_WAIT_MS = 1000;

/** A request holds 500 writes and 10 MiB at most; these leave room for what goes around them. */
const MAX_WRITES = 200;
const MAX_WRITE_BYTES = 5_000_000;

/** The first id there can be, as Google's own libraries use it to begin or end at a collection. */
const LOWEST_ID = "__id-9223372036854775808__";

/** google.rpc.Code of a precondition that does not hold: not found, already exists, changed. */
const REFUSED_CODES = [5, 6, 9];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function connect({
  baseUrl,
  project,
  token,
  fetch: request = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  pageSize = 300,
  timeoutMs = 60_000,
}: FirestoreOptions) {
  // It goes in the address of every request.
  if (!/^[a-z0-9-]+$/.test(project)) throw new BackupFailure("The project's id is not valid.");
  const root = `projects/${project}/databases/(default)/documents`;
  let retries = RETRIES;

  /** One try: the answer, or the status of the failure (0 when there was no whole answer). */
  async function attempt(method: string, body: string): Promise<{ answer: unknown } | number> {
    try {
      const response = await request(`${baseUrl}/${root}:${method}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body,
        // It also covers reading the answer.
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      if (!response.ok) return response.status;
      const answer: unknown = JSON.parse(text, keepMinusZero);
      // A failure after the answer began comes inside it, with the status of a success.
      const failed = Array.isArray(answer)
        ? answer.find((part) => isObject(part) && "error" in part)
        : undefined;
      if (failed !== undefined) {
        const { code } = (failed as { error: { code?: unknown } }).error ?? {};
        return typeof code === "number" ? code : 0;
      }
      return { answer };
    } catch {
      // The network, the time limit or a cut answer. The error may quote the answer: it is dropped.
      return 0;
    }
  }

  async function ask(method: string, body: unknown, what: string): Promise<unknown> {
    const text = JSON.stringify(body);
    for (let wait = FIRST_WAIT_MS; ; wait *= 2) {
      const result = await attempt(method, text);
      if (typeof result !== "number") return result.answer;
      const passing = result === 0 || result === 429 || result >= 500;
      if (!passing || retries === 0) {
        throw new BackupFailure(
          result === 0
            ? `Firestore did not answer to ${what}.`
            : `Firestore answered ${result} to ${what}.`,
        );
      }
      retries -= 1;
      await sleep(wait);
    }
  }

  const notUnderstood = (what: string) =>
    new BackupFailure(`Firestore gave an answer that is not understood to ${what}.`);

  /** Counts every document there is, and tells of what moment. It costs a read per thousand. */
  async function count(): Promise<{ count: number; readTime: string }> {
    const what = "the count";
    const answer = await ask(
      "runAggregationQuery",
      {
        structuredAggregationQuery: {
          structuredQuery: { from: [{ allDescendants: true }] },
          aggregations: [{ alias: "documents", count: {} }],
        },
      },
      what,
    );
    const [first] = answer as [
      {
        result?: { aggregateFields?: Record<string, { integerValue?: string }> };
        readTime?: string;
      },
    ];
    const counted = Number(first?.result?.aggregateFields?.documents?.integerValue ?? NaN);
    if (!Number.isSafeInteger(counted) || typeof first.readTime !== "string") {
      throw notUnderstood(what);
    }
    return { count: counted, readTime: first.readTime };
  }

  /**
   * Every document of every collection, by pages, in the order of their paths: no collection is
   * named, so a new one is never left out. With `under`, only that document or collection and all
   * below it. All as they were at `readTime`, or at the moment of the first page.
   */
  async function* pages({
    readTime,
    under,
  }: { readTime?: string; under?: string } = {}): AsyncGenerator<StoredDocument[], void> {
    const what = "a page of documents";
    let moment = readTime;
    let last: string | undefined;
    for (;;) {
      const answer = await ask(
        "runQuery",
        {
          structuredQuery: {
            from: [{ allDescendants: true }],
            ...(under !== undefined && { where: within(under) }),
            orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
            ...(last !== undefined && {
              startAt: { values: [{ referenceValue: `${root}/${last}` }], before: false },
            }),
            limit: pageSize,
          },
          ...(moment !== undefined && { readTime: moment }),
        },
        what,
      );
      if (!Array.isArray(answer)) throw notUnderstood(what);
      const parts = answer as { document?: unknown; readTime?: string }[];
      moment ??= parts[0]?.readTime;
      // A part without a document only tells the time.
      const documents = parts
        .filter((part) => part.document !== undefined)
        .map((part) => {
          const document = documentFrom(part.document);
          if (document === null) throw notUnderstood(what);
          return document;
        });
      if (documents.length > 0) yield documents;
      if (documents.length < pageSize) return;
      last = documents.at(-1)?.path;
    }
  }

  function documentFrom(value: unknown): StoredDocument | null {
    if (!isObject(value)) return null;
    // REST leaves out the fields of a document that has none.
    const { name, fields = {}, createTime, updateTime } = value;
    if (typeof name !== "string" || !name.startsWith(`${root}/`) || !isObject(fields)) return null;
    if (typeof createTime !== "string" || typeof updateTime !== "string") return null;
    return { path: name.slice(root.length + 1), fields, createTime, updateTime };
  }

  /** From the first path under this one to the last, by whole parts: `users/ab` is not `users/abc`. */
  function within(path: string) {
    // Nothing comes between an id and the same id with a null character after it, but its own.
    const isCollection = path.split("/").length % 2 === 1;
    const [from, to] = isCollection
      ? [`${path}/${LOWEST_ID}`, `${path}\0/${LOWEST_ID}`]
      : [path, `${path}\0`];
    const name = (op: string, end: string) => ({
      fieldFilter: {
        field: { fieldPath: "__name__" },
        op,
        value: { referenceValue: `${root}/${end}` },
      },
    });
    return {
      compositeFilter: {
        op: "AND",
        filters: [name("GREATER_THAN_OR_EQUAL", from), name("LESS_THAN", to)],
      },
    };
  }

  /**
   * Writes documents, each one on its own: one that is refused does not stop the others. It tells
   * the outcomes group by group, so what was written is known even if a later group fails.
   */
  async function* write(writes: Write[]): AsyncGenerator<WriteOutcome[], void> {
    const what = "a group of writes";
    for (const part of inParts(writes)) {
      const before = retries;
      const answer = await ask("batchWrite", { writes: part }, what);
      const again = retries < before;
      const { status } = (answer ?? {}) as { status?: { code?: number }[] };
      if (!Array.isArray(status) || status.length !== part.length) throw notUnderstood(what);
      yield status.map(({ code = 0 }) => {
        if (code === 0) return "written";
        if (again) return "unsure";
        return REFUSED_CODES.includes(code) ? "refused" : "failed";
      });
    }
  }

  function* inParts(writes: Write[]): Generator<unknown[]> {
    let part: unknown[] = [];
    let bytes = 0;
    for (const { path, fields, onlyIf } of writes) {
      const one = { update: { name: `${root}/${path}`, fields }, currentDocument: onlyIf };
      const size = Buffer.byteLength(JSON.stringify(one));
      if (part.length > 0 && (part.length === MAX_WRITES || bytes + size > MAX_WRITE_BYTES)) {
        yield part;
        part = [];
        bytes = 0;
      }
      part.push(one);
      bytes += size;
    }
    if (part.length > 0) yield part;
  }

  return { project, count, pages, write };
}

/** JSON.stringify writes -0 as 0. REST also takes a number as text, which keeps its sign. */
const keepMinusZero = (_key: string, value: unknown): unknown =>
  Object.is(value, -0) ? "-0" : value;

/** Connects as the environment says: to the emulator if it is named, else to the live database. */
export function connectFromEnvironment(
  project: string,
  env: Record<string, string | undefined> = process.env,
): { db: Firestore; where: string } {
  const { FIRESTORE_EMULATOR_HOST: emulator, BACKUP_ACCESS_TOKEN: token } = env;
  // The emulator takes this word as someone the rules do not stop.
  if (emulator) {
    const db = connect({ baseUrl: `http://${emulator}/v1`, project, token: "owner" });
    return { db, where: "the emulator" };
  }
  if (!token) throw new BackupFailure("BACKUP_ACCESS_TOKEN must hold an access token of Google's.");
  return { db: connect({ baseUrl: LIVE_URL, project, token }), where: "the live database" };
}
