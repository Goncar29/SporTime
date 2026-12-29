/**
 * Compares a copy with the database, and puts back what is asked (backups D9). Only for the paths
 * it is told, so the data of a deleted account never comes back by accident. It never deletes.
 */
import { isDeepStrictEqual } from "node:util";
import type { Copy } from "./copyFormat.ts";
import { BackupFailure, tellable } from "./failure.ts";
import type { Firestore, StoredDocument, Write } from "./firestoreRest.ts";

/** Checks the paths, and drops those that are inside another one. */
export function parsePaths(paths: string[]): string[] {
  if (paths.length === 0) {
    throw new BackupFailure(
      "Tell which paths to recover, like users/<uid>, users/<uid>/history or directory/<email>.",
    );
  }
  paths.forEach((path, index) => {
    if (path.split("/").includes("")) {
      // By its number: the path itself tells of someone.
      throw new BackupFailure(`Path ${index + 1} has an empty part.`);
    }
  });
  return [...new Set(paths)].filter(
    (path) => !paths.some((other) => other !== path && isUnder(path, other)),
  );
}

/** By whole parts of the path: `users/abc` is not under `users/ab`. */
const isUnder = (path: string, above: string) => path === above || path.startsWith(`${above}/`);

export interface Difference {
  document: StoredDocument;
  /** When the one in the database was last written, as it was compared. */
  updateTime: string;
}

export interface Comparison {
  /** In the copy, but not in the database. */
  missing: StoredDocument[];
  different: Difference[];
  equal: string[];
  /** In the database, but not in the copy. Only told: nothing is ever deleted. */
  extra: string[];
}

/**
 * It reads every document under those paths, up to `limit`. A path that is nowhere is a mistake
 * in it, which would otherwise pass for nothing being lost.
 */
export async function compare(
  copy: Copy,
  db: Pick<Firestore, "pages">,
  given: string[],
  limit: number,
): Promise<Comparison> {
  const paths = parsePaths(given);
  const stored = new Map<string, StoredDocument>();
  for (const under of paths) {
    for await (const page of db.pages({ under })) {
      for (const document of page) stored.set(document.path, document);
      if (stored.size > limit) {
        throw new BackupFailure(
          `There are over ${limit} documents under those paths: nothing was written.`,
        );
      }
    }
  }

  const known = [...copy.documents.map(({ path }) => path), ...stored.keys()];
  const nowhere = given.findIndex((above) => !known.some((path) => isUnder(path, above)));
  if (nowhere !== -1) {
    throw new BackupFailure(`Path ${nowhere + 1} is in neither the copy nor the database.`);
  }

  const result: Comparison = { missing: [], different: [], equal: [], extra: [] };
  for (const document of copy.documents) {
    if (!paths.some((path) => isUnder(document.path, path))) continue;
    const now = stored.get(document.path);
    stored.delete(document.path);
    if (now === undefined) result.missing.push(document);
    // The order of a map's keys means nothing in Firestore, nor here.
    else if (isDeepStrictEqual(now.fields, document.fields)) result.equal.push(document.path);
    else result.different.push({ document, updateTime: now.updateTime });
  }
  result.extra.push(...stored.keys());
  return result;
}

export interface Recovered {
  created: string[];
  replaced: string[];
  /** Someone wrote them after they were compared, so they were left as they are. */
  refused: string[];
  failed: string[];
  /** Not written now, but an answer was lost before, so they may be already. */
  unsure: string[];
  /** What stopped it before its end, if anything did. */
  stopped: string | null;
}

export async function recover(
  db: Pick<Firestore, "write">,
  { missing, different }: Pick<Comparison, "missing" | "different">,
  { createMissing, replaceDifferent }: { createMissing: boolean; replaceDifferent: boolean },
): Promise<Recovered> {
  const creates: Write[] = missing.map(({ path, fields }) => ({
    path,
    fields,
    onlyIf: { exists: false },
  }));
  const replaces: Write[] = different.map(({ document: { path, fields }, updateTime }) => ({
    path,
    fields,
    onlyIf: { updateTime },
  }));
  const result: Recovered = {
    created: [],
    replaced: [],
    refused: [],
    failed: [],
    unsure: [],
    stopped: null,
  };
  const apply = async (writes: Write[], written: string[]) => {
    const left = writes.values();
    for await (const group of db.write(writes)) {
      for (const outcome of group) {
        const { value } = left.next();
        if (value) (outcome === "written" ? written : result[outcome]).push(value.path);
      }
    }
  };
  try {
    if (createMissing) await apply(creates, result.created);
    if (replaceDifferent) await apply(replaces, result.replaced);
  } catch (error) {
    // What was written until now must still be told.
    result.stopped = tellable(error);
  }
  return result;
}

/**
 * The path as JSON, with every character that is not seen written as its code. Ids are chosen by
 * people, and some of those characters give orders to a terminal or turn its text around.
 */
export const quoted = (path: string): string =>
  JSON.stringify(path).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (character) =>
    character
      .split("")
      .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`)
      .join(""),
  );
