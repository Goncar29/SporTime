import { ADD_PARAMETER } from "./contactLink";

/**
 * The email an address's add link carries, and the address without it, to show instead; null
 * when it has no add link. A blank email gives null, still cleaned away.
 */
export function readAddLink(href: string): { email: string | null; cleaned: string } | null {
  const url = new URL(href);
  if (!url.searchParams.has(ADD_PARAMETER)) return null;
  const email = url.searchParams.get(ADD_PARAMETER)?.trim() ?? "";
  url.searchParams.delete(ADD_PARAMETER);
  return { email: email === "" ? null : email, cleaned: `${url.pathname}${url.search}${url.hash}` };
}
