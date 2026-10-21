import { describe, expect, it } from 'vitest';

import { attendanceOpensAt } from '../../src/modules/bookings/attendance-window.js';

const START_AT = new Date('2026-03-01T10:00:00.000Z');
const MINUTE_MS = 60_000;

/** A timestamp the given number of minutes before the session start. */
function beforeStart(minutes: number): Date {
  return new Date(START_AT.getTime() - minutes * MINUTE_MS);
}

describe('attendanceOpensAt', () => {
  it('opens exactly 30 minutes before the start (inclusive boundary)', () => {
    const opensAt = attendanceOpensAt(START_AT, 30);

    expect(opensAt.getTime()).toBe(beforeStart(30).getTime());
    expect(beforeStart(30).getTime()).toBeGreaterThanOrEqual(opensAt.getTime());
  });

  it('treats 31 minutes before the start as too early', () => {
    expect(beforeStart(31).getTime()).toBeLessThan(attendanceOpensAt(START_AT, 30).getTime());
  });

  it('opens 20 minutes before the start for a 30-minute window', () => {
    expect(beforeStart(20).getTime()).toBeGreaterThan(attendanceOpensAt(START_AT, 30).getTime());
  });

  it('opens at the start when the window is zero', () => {
    const opensAt = attendanceOpensAt(START_AT, 0);

    expect(opensAt.getTime()).toBe(START_AT.getTime());
    expect(beforeStart(1).getTime()).toBeLessThan(opensAt.getTime());
  });
});
