/** What the tests of this folder share: the emulator, spoken to without the code under test. */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Fields } from "./firestoreRest.ts";

export const PROJECT = "demo-sportime";
export const EMULATOR = "127.0.0.1:8080";
export const BASE_URL = `http://${EMULATOR}/v1`;
const DATABASE = `projects/${PROJECT}/databases/(default)`;
export const ROOT = `${DATABASE}/documents`;

/** Data of people, planted wherever a failure could leak it. None may reach an error message. */
export const PERSONAL = ["uid-of-ana", "ana@example.com", "Ana Secreta"];

async function ask(method: string, url: string, body?: unknown): Promise<string> {
  const answer = await fetch(url, {
    method,
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await answer.text();
  if (!answer.ok) throw new Error(`The emulator answered ${answer.status}: ${text}`);
  return text;
}

export async function clear(): Promise<void> {
  await ask("DELETE", `http://${EMULATOR}/emulator/v1/${ROOT}`);
}

/** Writes documents as they are, over whatever there is. */
export async function put(documents: Record<string, Fields>): Promise<void> {
  const writes = Object.entries(documents).map(([path, fields]) => ({
    update: { name: `${ROOT}/${path}`, fields },
  }));
  await ask("POST", `${BASE_URL}/${ROOT}:commit`, { writes });
}

export async function remove(...paths: string[]): Promise<void> {
  const writes = paths.map((path) => ({ delete: `${ROOT}/${path}` }));
  await ask("POST", `${BASE_URL}/${ROOT}:commit`, { writes });
}

/** The answer of REST for one document, letter by letter but for its two times; null if missing. */
export async function rawAnswer(path: string): Promise<string | null> {
  const text = await ask("POST", `${BASE_URL}/${ROOT}:batchGet`, {
    documents: [`${ROOT}/${path}`],
  });
  if (text.includes('"missing"')) return null;
  return text.replace(/"(createTime|updateTime|readTime)": "[^"]*"/g, '"$1"');
}

export interface Ended {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs an entry point as the workflow and the owner do: a process of its own, with plain node. */
export function run(
  script: "runCopy.ts" | "runRecover.ts",
  args: string[],
  options: { input?: string; env?: Record<string, string>; closeOutput?: boolean } = {},
): Promise<Ended> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [fileURLToPath(new URL(script, import.meta.url)), ...args],
      // Only what is given, so nothing set on this machine changes the result.
      { env: { PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: EMULATOR, ...options.env } },
    );
    const ended: Ended = { code: null, stdout: "", stderr: "" };
    child.stdout.setEncoding("utf8").on("data", (text: string) => (ended.stdout += text));
    child.stderr.setEncoding("utf8").on("data", (text: string) => (ended.stderr += text));
    child.on("error", reject);
    child.on("close", (code) => resolve({ ...ended, code }));
    // A process that ends before reading its input closes the pipe, which is not the test's failure.
    child.stdin.on("error", () => {});
    child.stdin.end(options.input ?? "");
    if (options.closeOutput) child.stdout.destroy();
  });
}
