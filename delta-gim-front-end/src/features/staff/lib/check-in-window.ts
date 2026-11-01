import { useEffect, useState } from 'react';

/** Fallback used when the roster cannot read the tenant settings (for example a coach). */
export const DEFAULT_CHECK_IN_GRACE_MINUTES = 60;

/** How often an open roster re-evaluates the clock. */
export const CHECK_IN_TICK_MS = 30_000;

const MINUTE_MS = 60_000;

/** Where the clock sits relative to a session's attendance window. */
export type CheckInWindowState = 'before' | 'open' | 'closed';

/** Session bounds the window needs; instants are ISO-8601. */
export interface CheckInWindow {
  readonly startAt: string;
  readonly endAt: string;
}

function resolveGrace(graceMinutes: number): number {
  return Number.isFinite(graceMinutes) && graceMinutes >= 0
    ? graceMinutes
    : DEFAULT_CHECK_IN_GRACE_MINUTES;
}

/**
 * Check-in opens at the class start and closes at the end plus the tenant's
 * grace. Both bounds are inclusive, mirroring the backend guard. An unreadable
 * window stays open so the UI never blocks a call the server would accept.
 */
export function checkInWindowState(
  window: CheckInWindow,
  now: number = Date.now(),
  graceMinutes: number = DEFAULT_CHECK_IN_GRACE_MINUTES,
): CheckInWindowState {
  const start = Date.parse(window.startAt);
  const end = Date.parse(window.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return 'open';
  }

  const grace = resolveGrace(graceMinutes);
  if (now < start) {
    return 'before';
  }
  if (now > end + grace * MINUTE_MS) {
    return 'closed';
  }
  return 'open';
}

/** Inline copy explaining why attendance is unavailable, or `null` when open. */
export function checkInHint(state: CheckInWindowState): string | null {
  if (state === 'before') {
    return 'El check-in abre al iniciar la clase.';
  }
  if (state === 'closed') {
    return 'El check-in ya cerró.';
  }
  return null;
}

/** A clock that re-renders on a fixed cadence so an open roster stays current. */
export function useNow(intervalMs: number = CHECK_IN_TICK_MS): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return now;
}
