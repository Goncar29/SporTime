/**
 * The email of someone to add as a contact, from a contact QR opened in this tab. Kept until the
 * app shows it, so it outlives signing in first.
 */
export interface PendingAdd {
  /** The email, or null when no contact QR is waiting. */
  read(): string | null;
  /** Forgets it once shown, so a reload does not offer it again. */
  clear(): void;
}
