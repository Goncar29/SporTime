export interface User {
  id: string;
  name: string;
  email: string;
  photoUrl: string | null;
  /**
   * When the account was created, in milliseconds, if known (feature-help D7): Firebase's creation
   * time, which is the person's first sign-in to Sportime, not when their Google account was made.
   * Read from the provider each time and never kept on the device.
   */
  createdAt?: number;
}

export type AuthFailureKind =
  | "cancelled"
  | "dataErased"
  | "network"
  | "sessionEnded"
  | "staleSignIn"
  | "wrongAccount"
  | "unknown";

export class AuthFailure extends Error {
  constructor(readonly kind: AuthFailureKind) {
    super(`Sign-in failed: ${kind}`);
    this.name = "AuthFailure";
  }
}

export function initialsOf(name: string, email: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0];
  const last = words.length > 1 ? words.at(-1)?.[0] : undefined;
  const letters = first ? `${first}${last ?? ""}` : (email.trim()[0] ?? "?");
  return letters.toUpperCase();
}
