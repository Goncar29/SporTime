/** Copies the whole database, as it was at one moment (backups D5, D6). */
import { countByCollection, documentLine, footerLine, headerLine } from "./copyFormat.ts";
import { BackupFailure } from "./failure.ts";
import type { Firestore } from "./firestoreRest.ts";

/**
 * Over this many documents nothing is copied: the free plan gives 50,000 reads a day to everyone,
 * and a copy must never be what stops the app. The limit is of each run, not of the day: with its
 * count and its retries, one can cost about 16,500 reads, so three in a day take nearly all. The
 * workflow counts the runs, and docs/backups.md tells how many are safe.
 */
export const READ_LIMIT = 15_000;

export interface CopySummary {
  readTime: string;
  count: number;
  byCollection: Map<string, number>;
}

export async function copyDatabase(
  db: Pick<Firestore, "project" | "count" | "pages">,
  { limit, write }: { limit: number; write: (text: string) => Promise<void> },
): Promise<CopySummary> {
  // Every page is asked for as of the count, so what is written meanwhile alters neither.
  const { count, readTime } = await db.count();
  if (count === 0) {
    throw new BackupFailure("The database has no documents: nothing was copied.");
  }
  if (count > limit) {
    throw new BackupFailure(
      `The database has ${count} documents, over the limit of ${limit}: nothing was copied.`,
    );
  }

  await write(headerLine({ project: db.project, readTime, count }));
  // A set, so a document that came twice does not hide one that is missing.
  const paths = new Set<string>();
  let read = 0;
  for await (const page of db.pages({ readTime })) {
    read += page.length;
    // Not one page more: something is wrong, and each one spends the quota.
    if (read > count) throw new BackupFailure(`Counted ${count} documents but read more.`);
    for (const { path } of page) paths.add(path);
    await write(page.map(documentLine).join(""));
  }
  if (paths.size !== count) {
    throw new BackupFailure(`Counted ${count} documents but read ${paths.size}.`);
  }
  await write(footerLine(count));
  return { readTime, count, byCollection: countByCollection(paths) };
}
