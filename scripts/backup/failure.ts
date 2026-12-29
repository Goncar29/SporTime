/**
 * A failure whose message was written here, so it is known to tell nothing of anyone's data. Only
 * these messages are shown: any other error may quote what it was reading (docs/backups.md).
 */
export class BackupFailure extends Error {}

const wordOf = (value: unknown): string | null =>
  typeof value === "string" && /^\w+$/.test(value) ? value : null;

/** What a command may say of an error: its message if it is ours, else only its code or kind. */
export function tellable(error: unknown): string {
  if (error instanceof BackupFailure) return error.message;
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown };
  return `Stopped by an unexpected error (${wordOf(code) ?? wordOf(name) ?? "unknown"}).`;
}

/** Runs a command to its end, and makes the process fail with one line if it fails. */
export async function runCommand(command: () => Promise<void>): Promise<void> {
  // The failed write already tells it; without this, Node would also print the error whole.
  process.stdout.on("error", () => {});
  try {
    await command();
  } catch (error) {
    process.stderr.write(`${tellable(error)}\n`);
    process.exitCode = 1;
  }
}

/** Writes to standard output and waits until it is taken, so a slow reader does not fill memory. */
export function writeOut(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    process.stdout.write(text, (error) => (error ? reject(error) : resolve()));
  });
}
