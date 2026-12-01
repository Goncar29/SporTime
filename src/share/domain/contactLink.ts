/** The query parameter that carries the email of someone to add as a contact. */
export const ADD_PARAMETER = "add";

/**
 * A link, relative to SporTime's address, that offers to add the account with this email as a
 * contact. Pure, so it is read back the same way wherever it runs.
 */
export function contactLink(email: string): string {
  return `/?${ADD_PARAMETER}=${encodeURIComponent(email)}`;
}
