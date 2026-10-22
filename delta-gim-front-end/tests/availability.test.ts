import { describe, expect, it } from 'vitest';
import {
  describeAvailability,
  getAvailabilityState,
  LAST_SPOTS_THRESHOLD,
} from '../src/features/booking/lib/availability';

describe('availability', () => {
  it('exposes the last-spots threshold as three', () => {
    expect(LAST_SPOTS_THRESHOLD).toBe(3);
  });

  it.each([
    [0, 'sold-out'],
    [-2, 'sold-out'],
    [1, 'last-spots'],
    [3, 'last-spots'],
    [4, 'free'],
    [12, 'free'],
  ])('maps %i spots to %s', (spots, expected) => {
    expect(getAvailabilityState(spots)).toBe(expected);
  });

  it('describes each bucket', () => {
    expect(describeAvailability(0)).toBe('Sold out');
    expect(describeAvailability(2)).toBe('Last 2 spots');
    expect(describeAvailability(5)).toBe('5 spots free');
  });

  it('appends the waitlist depth only when the session is sold out', () => {
    expect(describeAvailability(0, 0)).toBe('Sold out');
    expect(describeAvailability(0, 3)).toBe('Sold out · 3 waiting');
    expect(describeAvailability(2, 3)).toBe('Last 2 spots');
    expect(describeAvailability(5, 3)).toBe('5 spots free');
  });
});
