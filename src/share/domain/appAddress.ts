/**
 * SporTime's address as this copy is served, so a preview channel shares its own address and the
 * live site shares the live one.
 */
export function appAddress(): string {
  return `${window.location.origin}/`;
}
