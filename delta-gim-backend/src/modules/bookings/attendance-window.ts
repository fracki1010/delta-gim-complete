/** Milliseconds in one minute; kept local so the window math stays explicit. */
const MINUTE_MS = 60_000;

/**
 * Instant from which staff may mark attendance for a session.
 *
 * Check-in opens exactly when the session starts; there is no pre-start window.
 */
export function attendanceOpensAt(startAt: Date): Date {
  return new Date(startAt.getTime());
}

/**
 * Instant after which staff may no longer mark attendance for a session.
 *
 * Check-in stays open through the session and for `graceMinutes` after it ends.
 * A grace of `0` closes check-in exactly at `endAt`.
 */
export function attendanceClosesAt(endAt: Date, graceMinutes: number): Date {
  return new Date(endAt.getTime() + graceMinutes * MINUTE_MS);
}
