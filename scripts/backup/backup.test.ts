import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { READ_LIMIT, copyDatabase } from "./copy.ts";
import { collectionOf, documentLine, footerLine, headerLine, parseCopy } from "./copyFormat.ts";
import { BackupFailure, tellable } from "./failure.ts";
import { connect, type Fields, type FirestoreOptions } from "./firestoreRest.ts";
import { compare, parsePaths, quoted, recover } from "./recover.ts";
import {
  BASE_URL,
  EMULATOR,
  PERSONAL,
  PROJECT,
  ROOT,
  clear,
  put,
  rawAnswer,
  remove,
  run,
} from "./testing.ts";

/** Backups (docs/backups.md): copying the whole database and recovering from a copy. */

const text = (value: string): Fields => ({ name: { stringValue: value } });

/** Every kind of value REST has, with the ones a conversion would spoil. */
const EVERY_VALUE: Fields = {
  text: { stringValue: "Ana Secreta 💪🏽 ñ\n\t\"'\\ \u0001 \u2028" },
  emptyText: { stringValue: "" },
  whole: { integerValue: "9007199254740993" },
  lowest: { integerValue: "-9223372036854775808" },
  double: { doubleValue: 0.1 },
  wholeDouble: { doubleValue: 1 },
  tiny: { doubleValue: 5e-324 },
  huge: { doubleValue: 1.7976931348623157e308 },
  notANumber: { doubleValue: "NaN" },
  infinity: { doubleValue: "Infinity" },
  minusInfinity: { doubleValue: "-Infinity" },
  yes: { booleanValue: true },
  no: { booleanValue: false },
  nothing: { nullValue: null },
  time: { timestampValue: "2026-01-02T03:04:05.123456789Z" },
  oldTime: { timestampValue: "0001-01-01T00:00:00Z" },
  bytes: { bytesValue: "AAEC/w==" },
  place: { geoPointValue: { latitude: -34.6, longitude: 0 } },
  reference: { referenceValue: `${ROOT}/users/uid-of-ana/routines/1` },
  "a key with. dots and `ticks`": { booleanValue: true },
  map: {
    mapValue: {
      fields: {
        list: {
          arrayValue: { values: [{ mapValue: { fields: text("deep") } }, { nullValue: null }] },
        },
        emptyMap: { mapValue: {} },
      },
    },
  },
  emptyList: { arrayValue: {} },
  // The emulator stores it as 0, so this only proves that it takes the text a copy holds. That the
  // sign is kept in the copy is tested in firestoreRest.test.ts.
  minusZero: { doubleValue: "-0" },
};

const rules = readFileSync(new URL("../../firestore/firestore.rules", import.meta.url), "utf8");
/** One document of every collection the rules know, so a new one is tested without being added here. */
const RULES_PATHS = [...rules.matchAll(/^ {4}match \/(\S+) \{$/gm)].map(([, pattern = ""]) =>
  pattern.replace(/\{(email|\w+)\}/g, (_whole, name: string) =>
    name === "email"
      ? "ana@example.com"
      : name === "uid" || name === "recipient"
        ? "uid-of-ana"
        : "1",
  ),
);
const UNKNOWN = "somethingNew/uid-of-ana/below/1";
const EVERYTHING: Record<string, Fields> = {
  ...Object.fromEntries(RULES_PATHS.map((path) => [path, text(`Ana Secreta in ${path}`)])),
  "users/uid-of-ana/history/every-value": EVERY_VALUE,
  "users/uid-of-ana/history/no-fields": {},
  [UNKNOWN]: text("Ana Secreta"),
};
const PATHS = Object.keys(EVERYTHING);

const database = (options: Partial<FirestoreOptions> = {}) =>
  connect({
    baseUrl: BASE_URL,
    project: PROJECT,
    token: "owner",
    sleep: () => Promise.resolve(),
    ...options,
  });

async function copyText(db = database(), limit = 1000): Promise<string> {
  let copied = "";
  await copyDatabase(db, { limit, write: async (part) => void (copied += part) });
  return copied;
}

const answers = async (paths: string[]) =>
  Object.fromEntries(await Promise.all(paths.map(async (path) => [path, await rawAnswer(path)])));

function expectNothingPersonal(output: string, except: string[] = []) {
  for (const personal of [...PERSONAL, "every-value"]) {
    if (!except.includes(personal)) expect(output).not.toContain(personal);
  }
}

/** Runs something against a server that answers like this, given its host and port. */
async function withServer<T>(answer: RequestListener, work: (host: string) => Promise<T>) {
  const server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    return await work(`127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

/** Gives the emulator's answer, so a test can stand between it and a process. */
async function passOn(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  const answer = await fetch(`http://${EMULATOR}${request.url}`, {
    method: "POST",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: Buffer.concat(parts).toString("utf8"),
  });
  response.writeHead(answer.status).end(await answer.text());
}

const scratch = mkdtempSync(join(tmpdir(), "sportime-backup-"));
afterAll(async () => {
  rmSync(scratch, { recursive: true });
  await clear();
});
beforeEach(clear);

describe("copying", () => {
  it("knows the collections of the rules", () => {
    expect(RULES_PATHS.map(collectionOf).toSorted()).toEqual([
      "directory",
      "users/*/blocked",
      "users/*/bodyLog",
      "users/*/contacts",
      "users/*/exerciseMuscles",
      "users/*/history",
      "users/*/inbox",
      "users/*/routines",
      "users/*/weightSteps",
      "users/*/workouts",
    ]);
  });

  it("takes every document of every collection, also a new one and those with no document above", async () => {
    await put(EVERYTHING);
    const copy = parseCopy(await copyText());
    expect(copy.documents.map(({ path }) => path).toSorted()).toEqual(PATHS.toSorted());
    expect(copy.count).toBe(PATHS.length);
    expect(copy.project).toBe(PROJECT);
  });

  it("takes them all whatever the size of the pages", async () => {
    await put(EVERYTHING);
    for (const pageSize of [1, 2, PATHS.length - 1, PATHS.length, PATHS.length + 1]) {
      const copy = parseCopy(await copyText(database({ pageSize })));
      expect(copy.documents.map(({ path }) => path).toSorted()).toEqual(PATHS.toSorted());
    }
  });

  it("is of one moment: what is written meanwhile does not alter it", async () => {
    await put(EVERYTHING);
    const before = parseCopy(await copyText());
    let pages = 0;
    const copy = parseCopy(
      await copyText(
        database({
          pageSize: 3,
          fetch: async (url, init) => {
            const answer = await fetch(url, init);
            // After the count, and again after the first pages.
            pages += 1;
            if (pages <= 3) {
              await put({
                [`aFirst/${pages}`]: text("new"),
                [`users/uid-of-ana/history/zz${pages}`]: text("new"),
                "users/uid-of-ana/workouts/1": text(`changed ${pages}`),
              });
              if (pages === 1) await remove("users/uid-of-ana/weightSteps/1");
            }
            return answer;
          },
        }),
      ),
    );
    expect(pages).toBeGreaterThan(4);
    expect(copy.documents).toEqual(before.documents);
  });

  it("stops when it did not read as many as it counted", async () => {
    await put(EVERYTHING);
    const db = database({ pageSize: 3 });
    const counting = (wrong: number) => ({
      ...db,
      count: async () => ({ ...(await db.count()), count: wrong }),
    });
    const { length } = PATHS;
    await expect(copyText(counting(length - 1))).rejects.toThrow(
      `Counted ${length - 1} documents but read more.`,
    );
    await expect(copyText(counting(length + 1))).rejects.toThrow(
      `Counted ${length + 1} documents but read ${length}.`,
    );
  });

  it("stops when a document came twice in the place of another", async () => {
    await put(EVERYTHING);
    const db = database();
    const work = copyText({
      ...db,
      pages: async function* () {
        for await (const [first, , ...rest] of db.pages()) {
          if (first) yield [first, first, ...rest];
        }
      },
    });
    await expect(work).rejects.toThrow(`but read ${PATHS.length - 1}.`);
  });

  it("as a process: the copy on its output, only counts by collection elsewhere", async () => {
    await put(EVERYTHING);
    const summary = join(scratch, "summary.md");
    const ended = await run("runCopy.ts", [], {
      env: { BACKUP_PROJECT: PROJECT, GITHUB_STEP_SUMMARY: summary },
    });
    expect(ended.code).toBe(0);
    expect(parseCopy(ended.stdout).documents).toEqual(parseCopy(await copyText()).documents);
    for (const told of [ended.stderr, readFileSync(summary, "utf8")]) {
      expectNothingPersonal(told);
      expect(told).toContain(`${PATHS.length} documents`);
      for (const path of PATHS) expect(told).toContain(collectionOf(path));
    }
    expect(readFileSync(summary, "utf8")).toContain("| `users/*/history` | 3 |");
  });

  it("as a process: over the limit, or with nothing to copy, it fails and writes nothing", async () => {
    const env = { BACKUP_PROJECT: PROJECT };
    expect(await run("runCopy.ts", [], { env })).toEqual({
      code: 1,
      stdout: "",
      stderr: "The database has no documents: nothing was copied.\n",
    });
    await put(EVERYTHING);
    expect(await run("runCopy.ts", [`--limit=${PATHS.length - 1}`], { env })).toEqual({
      code: 1,
      stdout: "",
      stderr: `The database has ${PATHS.length} documents, over the limit of ${PATHS.length - 1}: nothing was copied.\n`,
    });
    expect((await run("runCopy.ts", [`--limit=${PATHS.length}`], { env })).code).toBe(0);
  });

  it("as a process: it fails without its settings, telling which", async () => {
    const noProject = await run("runCopy.ts", []);
    expect(noProject).toMatchObject({ code: 1, stdout: "" });
    expect(noProject.stderr).toContain("BACKUP_PROJECT");
    const noToken = await run("runCopy.ts", [], {
      env: { BACKUP_PROJECT: PROJECT, FIRESTORE_EMULATOR_HOST: "" },
    });
    expect(noToken).toMatchObject({ code: 1, stdout: "" });
    expect(noToken.stderr).toContain("BACKUP_ACCESS_TOKEN");
    for (const limit of ["0", "-1", "1e3", "ana@example.com", ""]) {
      const wrong = await run("runCopy.ts", [`--limit=${limit}`], {
        env: { BACKUP_PROJECT: PROJECT },
      });
      expect(wrong).toMatchObject({ code: 1, stdout: "" });
      expectNothingPersonal(wrong.stderr);
    }
  });

  it("as a process: a refusal of Firestore ends it with the status alone", async () => {
    const ended = await withServer(
      (_request, response) => response.writeHead(403).end(`{"error": "${PERSONAL.join(" ")}"}`),
      (host) =>
        run("runCopy.ts", [], { env: { BACKUP_PROJECT: PROJECT, FIRESTORE_EMULATOR_HOST: host } }),
    );
    expect(ended).toEqual({
      code: 1,
      stdout: "",
      stderr: "Firestore answered 403 to the count.\n",
    });
  });

  it("as a process: it fails when what reads its output is gone", async () => {
    await put(EVERYTHING);
    const ended = await run("runCopy.ts", [], {
      env: { BACKUP_PROJECT: PROJECT },
      closeOutput: true,
    });
    expect(ended.code).toBe(1);
    expect(ended.stderr).toBe("Stopped by an unexpected error (EPIPE).\n");
  });
});

describe("the read limit", () => {
  /** A database of this many documents, which remembers the size of each page asked for. */
  async function withDatabaseOf<T>(count: number, work: (host: string) => Promise<T>) {
    const time = "2026-12-29T10:00:00Z";
    const pages: number[] = [];
    let given = 0;
    const result = await withServer(async (request, response) => {
      if (request.url?.endsWith(":runAggregationQuery")) {
        const aggregateFields = { documents: { integerValue: String(count) } };
        response.end(JSON.stringify([{ result: { aggregateFields }, readTime: time }]));
        return;
      }
      let body = "";
      for await (const part of request) body += String(part);
      const { limit } = (JSON.parse(body) as { structuredQuery: { limit: number } })
        .structuredQuery;
      pages.push(limit);
      const page = Array.from({ length: Math.min(limit, count - given) }, () => ({
        document: {
          name: `${ROOT}/users/uid-of-ana/history/${(given += 1)}`,
          createTime: time,
          updateTime: time,
        },
        readTime: time,
      }));
      response.end(JSON.stringify(page));
    }, work);
    return { result, pages };
  }
  const envOf = (host: string) => ({ BACKUP_PROJECT: PROJECT, FIRESTORE_EMULATOR_HOST: host });
  /** 15,000 in pages of 300, and one more that comes empty and so tells the end. */
  const EVERY_PAGE = Array.from({ length: 51 }, () => 300);

  it("is 15,000 documents, read 300 at a time", async () => {
    expect(READ_LIMIT).toBe(15_000);
    const { result, pages } = await withDatabaseOf(15_000, (host) =>
      run("runCopy.ts", [], { env: envOf(host) }),
    );
    expect(result.code).toBe(0);
    expect(pages).toEqual(EVERY_PAGE);
  });

  it("stops a copy of one more before it reads any", async () => {
    const { result, pages } = await withDatabaseOf(15_001, (host) =>
      run("runCopy.ts", [], { env: envOf(host) }),
    );
    expect(result).toMatchObject({ code: 1, stdout: "" });
    expect(pages).toEqual([]);
  });

  it("stops a comparison too, before it writes", async () => {
    const { result, pages } = await withDatabaseOf(20_000, (host) =>
      run("runRecover.ts", ["--create-missing", "users/uid-of-ana"], {
        input: textOf({ "users/uid-of-ana/history/1": {} }),
        env: envOf(host),
      }),
    );
    expect(result.code).toBe(1);
    expect(result.stderr).toBe(
      "There are over 15000 documents under those paths: nothing was written.\n",
    );
    expect(pages).toEqual(EVERY_PAGE);
  });
});

it("of an unexpected error only one word is told: its code or its kind", () => {
  const withCode = (code: unknown) => Object.assign(new Error("Ana Secreta"), { code });
  expect(tellable(withCode("EPIPE"))).toBe("Stopped by an unexpected error (EPIPE).");
  expect(tellable(new SyntaxError("Ana Secreta"))).toBe(
    "Stopped by an unexpected error (SyntaxError).",
  );
  expect(tellable(withCode("Ana Secreta"))).toBe("Stopped by an unexpected error (Error).");
  expect(tellable(withCode("ana@example.com"))).toBe("Stopped by an unexpected error (Error).");
  for (const odd of ["Ana Secreta", null, undefined, { name: "Ana Secreta" }]) {
    expect(tellable(odd)).toBe("Stopped by an unexpected error (unknown).");
  }
  expect(tellable(new BackupFailure("Ours."))).toBe("Ours.");
});

it("a listed path cannot play tricks on the terminal, and is still the same path", () => {
  const tricks = [
    0x1b, 0x7f, 0x85, 0x9b, 0xad, 0x200b, 0x200f, 0x202e, 0x2028, 0x2029, 0x2066, 0xfeff, 0xe0041,
  ];
  const path = `users/${tricks.map((code) => String.fromCodePoint(code)).join("a")}ñ💪"\\`;
  const shown = quoted(path);
  expect(shown).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
  expect(shown).toContain("ñ💪");
  expect(JSON.parse(shown)).toBe(path);
});

describe("the paths to recover", () => {
  it("are refused when there are none, or one is not a path", () => {
    expect(() => parsePaths([])).toThrow("Tell which paths to recover");
    for (const wrong of ["", "/users/uid-of-ana", "users/uid-of-ana/", "users//history"]) {
      expect(() => parsePaths(["users/a", wrong])).toThrow(/^Path 2 /);
    }
  });

  it("are not looked at twice", () => {
    expect(parsePaths(["users/a/history", "users/a", "users/ab", "users/a"])).toEqual([
      "users/a",
      "users/ab",
    ]);
  });
});

describe("recovering", () => {
  it("gives back exactly what was deleted: every collection and every kind of value", async () => {
    await put(EVERYTHING);
    const before = await answers(PATHS);
    const copy = await copyText();
    await clear();
    const paths = ["users/uid-of-ana", "directory/ana@example.com", "somethingNew/uid-of-ana"];
    const ended = await run("runRecover.ts", ["--create-missing", ...paths], { input: copy });
    expect(ended).toMatchObject({ code: 0, stderr: "" });
    expect(ended.stdout).toContain(`Created: ${PATHS.length}.`);
    expect(await answers(PATHS)).toEqual(before);

    // Again: nothing is missing, so nothing is written.
    const times = parseCopy(await copyText()).documents;
    const again = await run("runRecover.ts", ["--create-missing", ...paths], { input: copy });
    expect(again).toMatchObject({ code: 0, stderr: "" });
    expect(again.stdout).toContain("Created: 0.");
    expect(parseCopy(await copyText()).documents).toEqual(times);
  });

  it("compares and writes nothing unless told to", async () => {
    await put(EVERYTHING);
    const copy = await copyText();
    await remove("users/uid-of-ana/routines/1");
    await put({
      "users/uid-of-ana/workouts/1": text("changed"),
      "users/uid-of-ana/workouts/later": text("added"),
    });
    const now = parseCopy(await copyText()).documents;
    const ended = await run("runRecover.ts", ["users/uid-of-ana"], { input: copy });
    expect(ended).toMatchObject({ code: 0, stderr: "" });
    expect(ended.stdout).toMatch(/users\/\*\/routines +1 +0 +0 +0\n/);
    expect(ended.stdout).toMatch(/users\/\*\/workouts +0 +1 +0 +1\n/);
    expect(ended.stdout).toMatch(/users\/\*\/history +0 +0 +3 +0\n/);
    expect(ended.stdout).toContain("Nothing was written.");
    expectNothingPersonal(ended.stdout);
    expect(parseCopy(await copyText()).documents).toEqual(now);

    const listed = await run("runRecover.ts", ["--list", "users/uid-of-ana"], { input: copy });
    expect(listed.stdout).toContain('missing    "users/uid-of-ana/routines/1"\n');
    expect(listed.stdout).toContain('different  "users/uid-of-ana/workouts/1"\n');
    expect(listed.stdout).toContain('extra      "users/uid-of-ana/workouts/later"\n');
    expect(parseCopy(await copyText()).documents).toEqual(now);
  });

  it("leaves what changed since the copy, unless told to replace it, and never deletes", async () => {
    await put(EVERYTHING);
    const before = await answers(PATHS);
    const copy = await copyText();
    const changed = "users/uid-of-ana/workouts/1";
    const later = "users/uid-of-ana/workouts/later";
    await remove("users/uid-of-ana/routines/1");
    await put({ [changed]: { other: { booleanValue: true } }, [later]: text("added") });
    const now = await answers([changed, later]);

    await run("runRecover.ts", ["--create-missing", "users/uid-of-ana"], { input: copy });
    expect(await answers([changed, later])).toEqual(now);
    expect(await rawAnswer("users/uid-of-ana/routines/1")).toEqual(
      before["users/uid-of-ana/routines/1"],
    );

    await remove("users/uid-of-ana/routines/1");
    const ended = await run("runRecover.ts", ["--replace-different", "users/uid-of-ana"], {
      input: copy,
    });
    expect(ended).toMatchObject({ code: 0, stderr: "" });
    expect(ended.stdout).toContain("Replaced: 1.");
    // Whole: a field that was not in the copy is gone.
    expect(await rawAnswer(changed)).toEqual(before[changed]);
    expect(await rawAnswer(later)).toEqual(now[later]);
    expect(await rawAnswer("users/uid-of-ana/routines/1")).toBeNull();
  });

  it("touches only the paths it is told, by whole parts of the path", async () => {
    const all = Object.fromEntries(
      [
        "users/ab",
        "users/ab/history/1",
        "users/ab/history/1/deep/x",
        "users/ab/history/10",
        "users/ab/historyOld/1",
        "users/ab/history!/1",
        "users/ab!/history/1",
        "users/abc",
        "users/abc/history/1",
        "directory/ab@example.com",
        "directory/ab@example.com.ar",
      ].map((path) => [path, text(path)]),
    );
    await put(all);
    const copy = parseCopy(await copyText());
    const under = async (prefix: string) => {
      const paths = parsePaths([prefix]);
      const { equal, extra, missing } = await compare(copy, database({ pageSize: 2 }), paths, 1000);
      expect([extra, missing]).toEqual([[], []]);
      return equal.toSorted();
    };
    const expected: Record<string, string[]> = {
      "users/ab": [
        "users/ab",
        "users/ab/history!/1",
        "users/ab/history/1",
        "users/ab/history/1/deep/x",
        "users/ab/history/10",
        "users/ab/historyOld/1",
      ],
      "users/ab/history": [
        "users/ab/history/1",
        "users/ab/history/1/deep/x",
        "users/ab/history/10",
      ],
      "users/ab/history/1": ["users/ab/history/1", "users/ab/history/1/deep/x"],
      "directory/ab@example.com": ["directory/ab@example.com"],
      directory: ["directory/ab@example.com", "directory/ab@example.com.ar"],
    };
    for (const [prefix, paths] of Object.entries(expected)) {
      expect(await under(prefix)).toEqual(paths);
    }
    await expect(under("users/a")).rejects.toThrow(
      "Path 1 is in neither the copy nor the database.",
    );
    await clear();
    await run("runRecover.ts", ["--create-missing", "users/ab"], { input: textOf(all) });
    expect(
      parseCopy(await copyText())
        .documents.map(({ path }) => path)
        .toSorted(),
    ).toEqual(expected["users/ab"]);
  });

  it("stops before writing when there is more to read than the limit", async () => {
    await put(EVERYTHING);
    const copy = parseCopy(await copyText());
    const paths = ["users/uid-of-ana"];
    const there = PATHS.filter((path) => path.startsWith("users/")).length;
    expect((await compare(copy, database(), paths, there)).equal).toHaveLength(there);
    await expect(compare(copy, database(), paths, there - 1)).rejects.toThrow(
      "nothing was written",
    );
  });

  it("does not write over what someone else wrote after it compared", async () => {
    const [created, replaced, deleted, fine] = ["1", "2", "3", "4"].map(
      (id) => `users/uid-of-ana/history/${id}`,
    ) as [string, string, string, string];
    await put(Object.fromEntries([created, replaced, deleted, fine].map((p) => [p, text("old")])));
    const copy = parseCopy(await copyText());
    await remove(created, fine);
    await put({ [replaced]: text("new"), [deleted]: text("new") });

    const db = database();
    const comparison = await compare(copy, db, ["users/uid-of-ana"], 1000);
    await put({ [created]: text("newest"), [replaced]: text("newest") });
    await remove(deleted);
    const now = await answers([created, replaced, deleted]);
    const outcome = await recover(db, comparison, { createMissing: true, replaceDifferent: true });
    expect(outcome.created).toEqual([fine]);
    expect(outcome.replaced).toEqual([]);
    expect(outcome.refused.toSorted()).toEqual([created, replaced, deleted]);
    expect(outcome.failed).toEqual([]);
    expect(await answers([created, replaced, deleted])).toEqual(now);
  });

  it("as a process: it fails when a write was refused, telling how many and not which", async () => {
    const [taken, fine] = ["users/uid-of-ana/history/1", "users/uid-of-ana/history/2"] as const;
    await put({ [taken]: text("old"), [fine]: text("old") });
    const input = await copyText();
    await clear();
    const ended = await withServer(
      async (request, response) => {
        // Someone writes it between the comparison and the write.
        if (request.url?.endsWith(":batchWrite")) await put({ [taken]: text("new") });
        await passOn(request, response);
      },
      (host) =>
        run("runRecover.ts", ["--create-missing", "users/uid-of-ana"], {
          input,
          env: { FIRESTORE_EMULATOR_HOST: host },
        }),
    );
    expect(ended.code).toBe(1);
    expect(ended.stdout).toContain("Created: 1.");
    expect(ended.stderr).toBe(
      "Not written: 1 that changed after they were compared, 0 that failed. Compare again.\n",
    );
    expect(await rawAnswer(taken)).toContain('"new"');
    expect(await rawAnswer(fine)).toContain('"old"');
  });

  it("as a process: a path that is nowhere stops it before it writes, told by its number", async () => {
    await put(EVERYTHING);
    const input = await copyText();
    const later = "users/uid-of-ana/routines/later";
    await remove("users/uid-of-ana/routines/1");
    await put({ [later]: text("added") });
    const now = parseCopy(await copyText()).documents;
    const good = "users/uid-of-ana";
    const cases: [string[], number][] = [
      [[good, "users/uid-of-an"], 2],
      [["Users/uid-of-ana", good], 1],
      [[good, "users/*"], 2],
      [[good, `${good}\n`], 2],
      // Inside another path, which has no need to look at it apart.
      [[good, `${good}/routines`, `${good}/routine`], 3],
    ];
    for (const [paths, number] of cases) {
      for (const flags of [[], ["--create-missing", "--replace-different"]]) {
        const ended = await run("runRecover.ts", [...flags, ...paths], { input });
        expect(ended.code).toBe(1);
        expect(ended.stderr).toBe(`Path ${number} is in neither the copy nor the database.\n`);
        expectNothingPersonal(ended.stdout);
      }
    }
    expect(parseCopy(await copyText()).documents).toEqual(now);
    // In one of the two is enough.
    for (const path of [later, "users/uid-of-ana/routines/1"]) {
      expect((await run("runRecover.ts", [path], { input })).code).toBe(0);
    }
  });

  it("tells what was written before a group of writes failed for good", async () => {
    const ids = Array.from({ length: 250 }, (_, index) => `users/uid-of-ana/history/${index}`);
    const changed = "users/uid-of-ana/workouts/1";
    const input = textOf(Object.fromEntries([...ids, changed].map((path) => [path, text(path)])));
    // The first 200 are written, and the second group is refused: by then nothing else is tried.
    const attempt = async (args: string[], failingGroup: number) => {
      await clear();
      await put({ [changed]: text("changed") });
      let groups = 0;
      const ended = await withServer(
        async (request, response) => {
          if (request.url?.endsWith(":batchWrite")) groups += 1;
          if (groups === failingGroup) response.writeHead(403).end(PERSONAL.join(" "));
          else await passOn(request, response);
        },
        (host) => run("runRecover.ts", args, { input, env: { FIRESTORE_EMULATOR_HOST: host } }),
      );
      expect(groups).toBe(failingGroup);
      expect(ended.code).toBe(1);
      expect(ended.stderr).toBe(
        "Firestore answered 403 to a group of writes. That group may be written in part, and nothing after it was. Compare again.\n",
      );
      return ended.stdout;
    };
    const both = ["--create-missing", "--replace-different", "users/uid-of-ana"];
    expect(await attempt(both, 2)).toContain("Created: 200. Replaced: 0.");
    expect(await attempt(both, 3)).toContain("Created: 250. Replaced: 0.");
    expect(await rawAnswer(changed)).toContain('"changed"');
  });

  it("does not say that others changed what it may have written itself", async () => {
    const path = "users/uid-of-ana/history/1";
    const input = textOf({ [path]: text("old") });
    let writes = 0;
    const ended = await withServer(
      async (request, response) => {
        if (!request.url?.endsWith(":batchWrite")) return passOn(request, response);
        writes += 1;
        // Written, but its answer is lost.
        if (writes === 1) {
          await put({ [path]: text("old") });
          response.destroy();
        } else await passOn(request, response);
      },
      (host) =>
        run("runRecover.ts", ["--create-missing", path], {
          input,
          env: { FIRESTORE_EMULATOR_HOST: host },
        }),
    );
    expect(writes).toBe(2);
    expect(ended.code).toBe(1);
    expect(ended.stdout).toContain("Created: 0.");
    expect(ended.stderr).toBe("An answer was lost, so 1 may already be written. Compare again.\n");
  });

  it("always asks the project the copy is of, and tells which database that is", async () => {
    const asked = new Set<string | undefined>();
    const ended = await withServer(
      (request, response) => {
        asked.add(request.url?.split("/")[3]);
        response.end("[]");
      },
      (host) =>
        run("runRecover.ts", ["users/a"], {
          input: textOf({ "users/a/history/1": {} }, "another-project"),
          env: { FIRESTORE_EMULATOR_HOST: host, BACKUP_PROJECT: PROJECT },
        }),
    );
    expect(ended.code).toBe(0);
    expect([...asked]).toEqual(["another-project"]);
    expect(ended.stdout).toContain("compared with the emulator of another-project.\n");
  });

  it("refuses what is not whole or not told before asking the database anything", async () => {
    await put(EVERYTHING);
    const copy = await copyText();
    const lines = copy.split("\n");
    await clear();
    // No database answers there, so asking it anything would take the retries' half a minute.
    const env = { FIRESTORE_EMULATOR_HOST: "127.0.0.1:1" };
    const args = ["--create-missing", "users/uid-of-ana"];
    const refused: [string[], string, string][] = [
      [args, "", "This is not a copy.\n"],
      [args, lines.slice(0, -2).join("\n"), "The copy is cut: its end is missing.\n"],
      [
        args,
        copy.replace('"version":1', '"version":9'),
        "This copy has a format this version does not know.\n",
      ],
      [
        args,
        copy.replace(/"count":\d+/, '"count":3'),
        "The copy does not have the documents it says.\n",
      ],
      [["--create-missing"], copy, "Tell which paths to recover"],
      [["--create-missing", "users"], copy, "Path 1 is a whole collection"],
      [["--replace-different", "directory"], copy, "Path 1 is a whole collection"],
      [["--create-missing", "users/uid-of-ana", "users"], copy, "Path 2 is a whole collection"],
      [["--delete", "users/uid-of-ana"], copy, "Usage: "],
    ];
    for (const [given, input, message] of refused) {
      const ended = await run("runRecover.ts", given, { input, env });
      expect(ended).toMatchObject({ code: 1, stdout: "" });
      expect(ended.stderr.startsWith(message)).toBe(true);
      expectNothingPersonal(ended.stderr);
    }
  });
});

/** A copy of these documents, without a database. */
function textOf(documents: Record<string, Fields>, project = PROJECT): string {
  const time = "2026-12-29T10:00:00Z";
  const entries = Object.entries(documents);
  return [
    headerLine({ project, readTime: time, count: entries.length }),
    ...entries.map(([path, fields]) =>
      documentLine({ path, fields, createTime: time, updateTime: time }),
    ),
    footerLine(entries.length),
  ].join("");
}
