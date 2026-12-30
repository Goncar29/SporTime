/**
 * Reads a decrypted copy from standard input and tells that it is whole, and how many documents
 * each collection has: `age -d ... | node scripts/backup/runCheck.ts`. For check.sh; it asks the
 * database for nothing.
 */
import { countByCollection, parseCopy } from "./copyFormat.ts";
import { runCommand, writeOut } from "./failure.ts";

await runCommand(async () => {
  const parts: Buffer[] = [];
  for await (const part of process.stdin) parts.push(part as Buffer);
  const { readTime, count, documents } = parseCopy(Buffer.concat(parts).toString("utf8"));
  const collections = [...countByCollection(documents.map(({ path }) => path))];
  await writeOut(
    [
      `${count} documents, as of ${readTime}`,
      ...collections.map(([name, number]) => `  ${name}: ${number}`),
      "",
    ].join("\n"),
  );
});
