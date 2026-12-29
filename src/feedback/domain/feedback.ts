import type { Language } from "../../i18n/domain/language";
import type { FeedbackMessages } from "../../i18n/messages/types";

/** What is told about the device, to find a problem: nothing of the account or the trainings (S4). */
export interface Device {
  /** The build in use, like "2026-12-28 (ac44baa)" (D2). */
  readonly version: string;
  /** The browser and system, as the browser names itself (D3). */
  readonly browser: string;
  readonly screen: { readonly width: number; readonly height: number; readonly scale: number };
  /** Whether it is running as an installed app. */
  readonly installed: boolean;
}

/** The details as text, one per line, in the app's language. */
export function feedbackDetails(
  { version, browser, screen, installed }: Device,
  language: Language,
  t: FeedbackMessages,
): string {
  const scale = Math.round(screen.scale * 100) / 100;
  return [
    `${t.version}: ${version}`,
    `${t.browser}: ${browser}`,
    `${t.screen}: ${screen.width} × ${screen.height} (${scale}x)`,
    `${t.language}: ${language}`,
    `${t.installed}: ${installed ? t.yes : t.no}`,
  ].join("\n");
}

/** The link that opens an email to `address`, with room to write above the details (S1). */
export function feedbackMailto(address: string, subject: string, details: string): string {
  const body = `\n\n\n---\n${details}`.replaceAll("\n", "\r\n");
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
