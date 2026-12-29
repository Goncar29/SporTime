/**
 * How a copy is written: a line that tells what it is, a line for each document, and a line that
 * tells it ended. Without that last one, or with another number of documents, it is not used.
 */
import { BackupFailure } from "./failure.ts";
import type { StoredDocument } from "./firestoreRest.ts";

const FORMAT = "sportime-backup";
/** It changes with anything that an older version of these scripts would read wrong. */
const VERSION = 1;

export interface CopyHeader {
  project: string;
  /** The moment the copy is of. */
  readTime: string;
  count: number;
}

export interface Copy extends CopyHeader {
  documents: StoredDocument[];
}

const line = (value: unknown) => `${JSON.stringify(value)}\n`;

export const headerLine = ({ project, readTime, count }: CopyHeader): string =>
  line({ format: FORMAT, version: VERSION, project, readTime, count });

export const documentLine = ({ path, fields, createTime, updateTime }: StoredDocument): string =>
  line({ path, fields, createTime, updateTime });

export const footerLine = (count: number): string => line({ end: true, count });

// `users/abc/history/1` is in `users/*/history`: an id can tell of someone, so it is left out.
export const collectionOf = (path: string): string =>
  path
    .split("/")
    .slice(0, -1)
    .map((part, index) => (index % 2 === 0 ? part : "*"))
    .join("/");

/** How many of these are in each collection, by name. */
export function countByCollection(paths: Iterable<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const path of paths) {
    const collection = collectionOf(path);
    counts.set(collection, (counts.get(collection) ?? 0) + 1);
  }
  return new Map([...counts].toSorted(([a], [b]) => (a < b ? -1 : 1)));
}

/** The line as an object, or null: an error of JSON.parse would quote the line. */
function objectIn(text: string | undefined): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text ?? "");
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function isDocument(
  value: Record<string, unknown> | null,
): value is Record<string, unknown> & StoredDocument {
  if (value === null) return false;
  const { path, fields, createTime, updateTime } = value;
  if (typeof path !== "string" || typeof createTime !== "string") return false;
  if (typeof updateTime !== "string" || typeof fields !== "object" || fields === null) return false;
  const parts = path.split("/");
  return !Array.isArray(fields) && parts.length % 2 === 0 && parts.every((part) => part !== "");
}

/** Reads a whole copy, or refuses it: half a copy would pass for data that was never there. */
export function parseCopy(text: string): Copy {
  const lines = text.split("\n");
  // The one after the last line break.
  if (lines.at(-1) === "") lines.pop();

  const header = objectIn(lines[0]);
  if (header?.format !== FORMAT) throw new BackupFailure("This is not a copy.");
  const { version, project, readTime, count } = header;
  if (
    version !== VERSION ||
    typeof project !== "string" ||
    typeof readTime !== "string" ||
    typeof count !== "number"
  ) {
    throw new BackupFailure("This copy has a format this version does not know.");
  }

  const footer = objectIn(lines.at(-1));
  if (footer?.end !== true) throw new BackupFailure("The copy is cut: its end is missing.");

  const documents = lines.slice(1, -1).map((text, index) => {
    const document = objectIn(text);
    if (!isDocument(document)) {
      throw new BackupFailure(`Line ${index + 2} of the copy is not a document.`);
    }
    return document;
  });
  if (documents.length !== count || documents.length !== footer.count) {
    throw new BackupFailure("The copy does not have the documents it says.");
  }
  if (new Set(documents.map(({ path }) => path)).size !== count) {
    throw new BackupFailure("The copy has a document twice.");
  }
  return { project, readTime, count, documents };
}
