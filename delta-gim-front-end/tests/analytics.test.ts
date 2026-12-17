import { describe, expect, it } from 'vitest';

import { toAnalyticsPath } from '../src/lib/analytics';

describe('toAnalyticsPath', () => {
  it('keeps static route segments', () => {
    expect(toAnalyticsPath('/staff/settings/bookings')).toBe('/staff/settings/bookings');
  });

  it('replaces Mongo ObjectIds so member ids never reach analytics', () => {
    expect(toAnalyticsPath('/staff/members/64b7f0c2f1a2b3c4d5e6f813')).toBe('/staff/members/:id');
  });

  it('replaces numeric and UUID segments', () => {
    expect(toAnalyticsPath('/x/42/y')).toBe('/x/:id/y');
    expect(toAnalyticsPath('/x/123e4567-e89b-12d3-a456-426614174000')).toBe('/x/:id');
  });

  it('returns the root for an empty path', () => {
    expect(toAnalyticsPath('/')).toBe('/');
  });
});
