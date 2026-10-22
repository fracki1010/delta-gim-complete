/** Availability buckets rendered on a class card. */
export type AvailabilityState = 'free' | 'last-spots' | 'sold-out';

/** At or below this many free spots the class is nearly full. */
export const LAST_SPOTS_THRESHOLD = 3;

/**
 * Map the server's `availableSpots` to a display bucket. Negative values are
 * treated as sold out so a stale counter can never claim availability.
 */
export function getAvailabilityState(availableSpots: number): AvailabilityState {
  if (availableSpots <= 0) return 'sold-out';
  if (availableSpots <= LAST_SPOTS_THRESHOLD) return 'last-spots';
  return 'free';
}

/** Copy for the availability badge, derived from the same threshold. */
export function describeAvailability(availableSpots: number, waitingCount = 0): string {
  const state = getAvailabilityState(availableSpots);
  if (state === 'sold-out') {
    return waitingCount > 0 ? `Sold out · ${waitingCount} waiting` : 'Sold out';
  }
  if (state === 'last-spots') return `Last ${availableSpots} spots`;
  return `${availableSpots} spots free`;
}
