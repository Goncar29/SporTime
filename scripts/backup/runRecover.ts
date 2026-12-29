/**
 * Compares a decrypted copy, read from standard input, with the database, and puts back what is
 * asked: `age -d ... | node scripts/backup/runRecover.ts users/<uid>` (docs/backups.md).
 */
import { parseArgs } from "node:util";
import { READ_LIMIT } from "./copy.ts";
import { countByCollection, parseCopy } from "./copyFormat.ts";
import { BackupFailure, runCommand, writeOut } from "./failure.ts";
import { connectFromEnvironment } from "./firestoreRest.ts";
import { compare, parsePaths, recover, type Comparison } from "./recover.ts";

const USAGE =
  "Usage: runRecover.ts [--list] [--create-missing] [--replace-different] <path>... < copy";

function readArguments() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        list: { type: "boolean", default: false },
        "create-missing": { type: "boolean", default: false },
        "replace-different": { type: "boolean", default: false },
      },
    });
    return {
      list: values.list,
      createMissing: values["create-missing"],
      replaceDifferent: values["replace-different"],
      given: positionals,
    };
  } catch {
    // Its own error would quote the argument.
    throw new BackupFailure(USAGE);
  }
}

async function readInput(): Promise<string> {
  if (process.stdin.isTTY) throw new BackupFailure(USAGE);
  const parts: Buffer[] = [];
  for await (const part of process.stdin) parts.push(part as Buffer);
  return Buffer.concat(parts).toString("utf8");
}

/** The comparison as pairs of a name and its paths, in the order they are told. */
const groupsOf = ({ missing, different, equal, extra }: Comparison) =>
  [
    ["missing", missing.map(({ path }) => path)],
    ["different", different.map(({ document }) => document.path)],
    ["equal", equal],
    ["extra", extra],
  ] as const;

/** A table with a row for each collection, without anyone's ids. */
function table(comparison: Comparison): string {
  const columns = groupsOf(comparison).map(
    ([name, paths]) => [name, countByCollection(paths)] as const,
  );
  const collections = [...new Set(columns.flatMap(([, counts]) => [...counts.keys()]))].toSorted();
  const width = Math.max(...["collection", ...collections].map((name) => name.length));
  return [
    ["collection".padEnd(width), ...columns.map(([name]) => name)].join("  "),
    ...collections.map((collection) =>
      [
        collection.padEnd(width),
        ...columns.map(([name, counts]) =>
          String(counts.get(collection) ?? 0).padStart(name.length),
        ),
      ].join("  "),
    ),
    "",
  ].join("\n");
}

await runCommand(async () => {
  const { list, createMissing, replaceDifferent, given } = readArguments();
  const paths = parsePaths(given);
  const whole = given.findIndex((path) => !path.includes("/"));
  if (whole !== -1 && (createMissing || replaceDifferent)) {
    throw new BackupFailure(
      `Path ${whole + 1} is a whole collection, which would bring back deleted accounts too: name each account.`,
    );
  }

  const copy = parseCopy(await readInput());
  // Always the database the copy is of.
  const db = connectFromEnvironment(copy.project);
  const where = process.env.FIRESTORE_EMULATOR_HOST ? "the emulator" : "the live database";
  await writeOut(
    `Copy of ${copy.readTime}, compared with ${where} of ${copy.project}.\n` +
      "missing: only in the copy. extra: only in the database.\n\n",
  );
  const comparison = await compare(copy, db, paths, READ_LIMIT);
  await writeOut(table(comparison));
  if (list) {
    for (const [name, found] of groupsOf(comparison)) {
      if (name === "equal") continue;
      // As JSON, so an id with odd characters cannot play tricks on the terminal.
      for (const path of found) await writeOut(`${name.padEnd(9)}  ${JSON.stringify(path)}\n`);
    }
  }

  if (!createMissing && !replaceDifferent) {
    await writeOut("\nNothing was written.\n");
    return;
  }
  const result = await recover(db, comparison, { createMissing, replaceDifferent });
  await writeOut(
    `\nCreated: ${result.created.length}. Replaced: ${result.replaced.length}. Deleted: never.\n`,
  );
  const left = result.refused.length + result.failed.length;
  if (left > 0) {
    throw new BackupFailure(
      `Not written: ${result.refused.length} that changed after they were compared, ${result.failed.length} that failed. Run it again.`,
    );
  }
});
