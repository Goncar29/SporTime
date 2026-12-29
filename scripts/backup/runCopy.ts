/**
 * Writes a copy of the whole database to standard output, to be encrypted by what reads it:
 * `node scripts/backup/runCopy.ts [--limit=15000] | age ...` (docs/backups.md).
 */
import { appendFileSync } from "node:fs";
import { READ_LIMIT, copyDatabase } from "./copy.ts";
import { BackupFailure, runCommand, writeOut } from "./failure.ts";
import { connectFromEnvironment } from "./firestoreRest.ts";

function limitFrom(args: string[]): number {
  const [argument, ...others] = args;
  if (argument === undefined) return READ_LIMIT;
  const digits = /^--limit=([1-9]\d{0,8})$/.exec(argument)?.[1];
  if (digits === undefined || others.length > 0) {
    throw new BackupFailure("Usage: runCopy.ts [--limit=<documents>]");
  }
  return Number(digits);
}

await runCommand(async () => {
  const limit = limitFrom(process.argv.slice(2));
  const { BACKUP_PROJECT: project, GITHUB_STEP_SUMMARY: summaryFile } = process.env;
  if (!project) throw new BackupFailure("BACKUP_PROJECT must hold the project's id.");

  const { readTime, count, byCollection } = await copyDatabase(connectFromEnvironment(project).db, {
    limit,
    write: writeOut,
  });

  const counts = [...byCollection];
  const title = `Copied ${count} documents, as of ${readTime}`;
  process.stderr.write(
    [`${title}:`, ...counts.map(([name, number]) => `  ${name}: ${number}`), ""].join("\n"),
  );
  if (summaryFile) {
    const rows = counts.map(([name, number]) => `| \`${name}\` | ${number} |`);
    const table = [`${title}.`, "", "| Collection | Documents |", "| --- | ---: |", ...rows, ""];
    appendFileSync(summaryFile, table.join("\n"));
  }
});
