import { describe, expect, it } from 'vitest';
import { formatBookedAt } from '../src/features/staff/components/SessionRoster';

describe('formatBookedAt', () => {
  it('shows the enrolment instant to the second in the gym zone', () => {
    // 17:32:05 UTC is 14:32:05 in Buenos Aires (UTC-3, no DST).
    const label = formatBookedAt('2026-12-17T17:32:05.000Z', 'America/Argentina/Buenos_Aires');

    expect(label).toContain('14:32:05');
  });
});
