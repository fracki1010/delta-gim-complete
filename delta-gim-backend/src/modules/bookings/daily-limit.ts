import { DateTime } from 'luxon';

import { AppError } from '../../errors/app-error.js';

/**
 * Half-open `[start, endExclusive)` range covering the gym-local calendar day
 * that contains `instant`, so a 21:00 class stays in its own day in any zone.
 */
export function localDayBounds(instant: Date, zone: string): { start: Date; endExclusive: Date } {
  const start = DateTime.fromJSDate(instant).setZone(zone).startOf('day');
  return { start: start.toJSDate(), endExclusive: start.plus({ days: 1 }).toJSDate() };
}

/** Rejects a member self-booking once they already hold the day's maximum. */
export function assertDailyLimit(heldThatDay: number, limit: number | null): void {
  if (limit === null) return;
  if (heldThatDay >= limit) {
    throw new AppError(
      409,
      'DAILY_LIMIT_REACHED',
      `Ya tienes ${limit} ${limit === 1 ? 'clase' : 'clases'} reservadas para ese día`,
    );
  }
}
