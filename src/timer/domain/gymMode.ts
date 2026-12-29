/**
 * Whether timers and rests open in gym mode (gym-mode S7), as kept on the device. Anything
 * unreadable is off, because a setting must never break the timer.
 */
export function parseGymMode(stored: string | null): boolean {
  try {
    return JSON.parse(stored ?? "null") === true;
  } catch {
    return false;
  }
}

/** How long the gym screen stays in one place (D9). */
export const GYM_SHIFT_MS = 20_000;

/** Every place once, the next one always beside the last; each axis from -1 to 1. */
const PLACES = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
] as const;

/** Where the gym screen is at a time of the run, to spare OLED screens (D9): a part of its margin. */
export function gymShift(positionMs: number): { x: number; y: number } {
  return PLACES[Math.floor(positionMs / GYM_SHIFT_MS) % PLACES.length] ?? PLACES[0];
}
