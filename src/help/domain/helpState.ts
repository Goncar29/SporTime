/**
 * What this device has already been shown (feature-help D6): the tips dismissed with their ×
 * (D3) and the What's new entries seen (D4), each by its id. Kept per device, never in the account.
 */
export interface HelpState {
  readonly tips: readonly string[];
  readonly news: readonly string[];
}

export const EMPTY_HELP_STATE: HelpState = { tips: [], news: [] };

/** The non-empty text ids of a list, once each; anything that is not a list holds none. */
function parseIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((id): id is string => typeof id === "string" && id !== "");
  return [...new Set(ids)];
}

/**
 * A missing or unreadable value means nothing seen (D6): at worst a tip or What's new shows once
 * more, and help must never break a screen. Each list is read on its own.
 */
export function parseHelpState(stored: string | null): HelpState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored ?? "null");
  } catch {
    return EMPTY_HELP_STATE;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return EMPTY_HELP_STATE;
  }
  const values = parsed as Record<string, unknown>;
  return { tips: parseIds(values.tips), news: parseIds(values.news) };
}

/**
 * Whether this device has ever recorded which What's new entries it saw (D4): `news` is a list of
 * texts, even an empty one. A device with no value, a broken one or a `news` that is not such a
 * list has not: a new install, or one whose record cannot be trusted. It then gets no sheet and
 * its entries are marked seen, so a broken value never shows every entry again.
 *
 * A dismissed tip writes `news: []`, which counts as a record; the app records the news when its
 * tabs first show, before any tip can be on screen, so a new install is never mistaken for an old
 * one.
 */
export function hasNewsRecord(stored: string | null): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored ?? "null");
  } catch {
    return false;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return false;
  const { news } = parsed as Record<string, unknown>;
  return Array.isArray(news) && news.every((id) => typeof id === "string");
}

const withIds = (ids: readonly string[], added: readonly string[]) => [
  ...new Set([...ids, ...added]),
];

export function withTipDismissed(state: HelpState, id: string): HelpState {
  return { tips: withIds(state.tips, [id]), news: [...state.news] };
}

export function withNewsSeen(state: HelpState, ids: readonly string[]): HelpState {
  return { tips: [...state.tips], news: withIds(state.news, ids) };
}
