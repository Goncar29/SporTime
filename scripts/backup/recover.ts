/**
 * Compares a copy with the database, and puts back what is asked (backups D9). Only for the paths
 * it is told, so the data of a deleted account never comes back by accident. It never deletes.
 */
import { isDeepStrictEqual } from "node:util";
import type { Copy } from "./copyFormat.ts";
import { BackupFailure } from "./failure.ts";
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

/** It reads every document under those paths, up to `limit`. */
export async function compare(
  copy: Copy,
  db: Pick<Firestore, "pages">,
  paths: string[],
  limit: number,
): Promise<Comparison> {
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
  const result: Recovered = { created: [], replaced: [], refused: [], failed: [] };
  const apply = async (writes: Write[], done: string[]) => {
    const outcomes = await db.write(writes);
    writes.forEach(({ path }, index) => {
      const outcome = outcomes[index];
      if (outcome === "written") done.push(path);
      else if (outcome === "refused") result.refused.push(path);
      else result.failed.push(path);
    });
  };
  if (createMissing) await apply(creates, result.created);
  if (replaceDifferent) await apply(replaces, result.replaced);
  return result;
}
