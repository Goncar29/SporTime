import { isTimestamp, MAX_TIMESTAMP_MS } from "../../shared/domain/timestamp";
import { buildTimeline, type Timeline } from "../../workouts/domain/timeline";
import { parseConfig, sameConfig, type WorkoutConfig } from "../../workouts/domain/workout";
import { settle, type Mark, type Session } from "./session";

/**
 * A timer as it is kept on the device while it goes on (gym-mode D1): enough to find it later where
 * it should be, whatever time passed.
 */
export interface KeptTimer {
  /** One for each run, and the id of its session in the history, so it can never be two (D3). */
  id: string;
  /** Of the page that runs it, so another one can tell that it was taken over meanwhile (D6). */
  page: string;
  /** When this run started: the oldest is offered first (D11). */
  startedAt: number;
  config: WorkoutConfig;
  session: Session;
  /** When it finished, once it has; it is then only waiting to be in the history. */
  finishedAt?: number;
}

/** When it ends by itself, or ended; null while paused or without a limit (D3, D4). */
export function keptEnd({ config, session }: KeptTimer): number | null {
  const { totalMs } = buildTimeline(config);
  if (session.anchorAt === null || totalMs === null) return null;
  return session.anchorAt + totalMs - session.positionMs;
}

export function hasEnded(kept: KeptTimer, now: number): boolean {
  const end = keptEnd(kept);
  return end !== null && end <= now;
}

/** The timer finished at its own end, not at the time it is read (D3). */
export function finishKept(kept: KeptTimer): KeptTimer {
  const end = keptEnd(kept);
  if (end === null) return kept;
  const session = settle(kept.session, buildTimeline(kept.config), end);
  return { ...kept, session, finishedAt: end };
}

/**
 * What to go on from: the same session, since its time follows the clock. A clock set backwards
 * since would hold it still, so it goes on from the last time known (D4).
 */
export function sessionToResume(session: Session, now: number): Session {
  return session.anchorAt !== null && session.anchorAt > now
    ? { ...session, anchorAt: now }
    : session;
}

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw);

const isMs = (value: unknown, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;

/** Also the id of a document, so nothing that could not be one. */
const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,64}$/.test(value);

/** The settings only as the app writes them: one it would have to correct is another timer. */
function readConfig(raw: unknown): WorkoutConfig | null {
  const config = parseConfig(raw);
  return config && sameConfig(config, raw as WorkoutConfig) ? config : null;
}

function readMarks(raw: unknown, timeline: Timeline): Mark[] | null {
  if (!Array.isArray(raw)) return null;
  const marks: Mark[] = [];
  for (const mark of raw as unknown[]) {
    if (!isRecord(mark)) return null;
    const { phaseIndex, phaseElapsedMs } = mark;
    if (!isMs(phaseIndex, timeline.phases.length - 1)) return null;
    if (!isMs(phaseElapsedMs, MAX_TIMESTAMP_MS)) return null;
    marks.push({ phaseIndex, phaseElapsedMs });
  }
  return marks;
}

function readSession(raw: unknown, timeline: Timeline): Session | null {
  if (!isRecord(raw)) return null;
  const { status, positionMs, anchorAt, skippedMs } = raw;
  if (status !== "running" && status !== "paused" && status !== "finished") return null;
  if (status === "running" ? !isTimestamp(anchorAt) : anchorAt !== null) return null;
  if (!isMs(positionMs, timeline.totalMs ?? MAX_TIMESTAMP_MS)) return null;
  if (!isMs(skippedMs, positionMs)) return null;
  const marks = readMarks(raw.marks, timeline);
  if (marks === null) return null;
  return { status, positionMs, anchorAt: anchorAt as number | null, skippedMs, marks };
}

/**
 * Reads a timer kept on the device (D1). Anything that does not read back whole is dropped (null)
 * rather than resumed half right.
 */
export function parseKeptTimer(raw: unknown): KeptTimer | null {
  if (!isRecord(raw)) return null;
  const { id, page, startedAt, finishedAt } = raw;
  if (!isId(id) || !isId(page) || !isTimestamp(startedAt)) return null;
  const config = readConfig(raw.config);
  if (config === null) return null;
  const session = readSession(raw.session, buildTimeline(config));
  if (session === null) return null;
  if (session.status !== "finished") {
    return finishedAt === undefined ? { id, page, startedAt, config, session } : null;
  }
  return isTimestamp(finishedAt) ? { id, page, startedAt, config, session, finishedAt } : null;
}
