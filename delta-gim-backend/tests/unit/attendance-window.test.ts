import { describe, expect, it } from 'vitest';

import {
  attendanceClosesAt,
  attendanceOpensAt,
} from '../../src/modules/bookings/attendance-window.js';

const START_AT = new Date('2026-03-01T10:00:00.000Z');
const END_AT = new Date('2026-03-01T11:00:00.000Z');
const MINUTE_MS = 60_000;

/** A timestamp the given number of minutes after the session end. */
function afterEnd(minutes: number): Date {
  return new Date(END_AT.getTime() + minutes * MINUTE_MS);
}

describe('attendanceOpensAt', () => {
  it('opens exactly at the session start', () => {
    expect(attendanceOpensAt(START_AT).getTime()).toBe(START_AT.getTime());
  });

  it('never opens before the start', () => {
    const oneMinuteBefore = new Date(START_AT.getTime() - MINUTE_MS);

    expect(oneMinuteBefore.getTime()).toBeLessThan(attendanceOpensAt(START_AT).getTime());
  });
});

describe('attendanceClosesAt', () => {
  it('closes the configured grace after the session end', () => {
    expect(attendanceClosesAt(END_AT, 30).getTime()).toBe(afterEnd(30).getTime());
  });

  it('keeps check-in open up to the closing instant (inclusive boundary)', () => {
    expect(afterEnd(30).getTime()).toBeLessThanOrEqual(attendanceClosesAt(END_AT, 30).getTime());
  });

  it('rejects one minute past the grace', () => {
    expect(afterEnd(31).getTime()).toBeGreaterThan(attendanceClosesAt(END_AT, 30).getTime());
  });

  it('closes exactly at the end when the grace is zero', () => {
    expect(attendanceClosesAt(END_AT, 0).getTime()).toBe(END_AT.getTime());
  });
});
