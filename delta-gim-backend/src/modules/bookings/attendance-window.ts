/** Milliseconds in one minute; kept local so the window math stays explicit. */
const MINUTE_MS = 60_000;

/**
 * Instant from which staff may mark attendance for a session.
 *
 * Single source of truth for the pre-start window: a positive window opens that
 * many minutes before `startAt`, while `0` opens exactly at `startAt`.
 */
export function attendanceOpensAt(startAt: Date, windowMinutes: number): Date {
  return new Date(startAt.getTime() - windowMinutes * MINUTE_MS);
}
