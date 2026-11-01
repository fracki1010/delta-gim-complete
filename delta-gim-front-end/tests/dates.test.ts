import { describe, expect, it } from 'vitest';
import type { Session } from '../src/features/sessions/types';
import {
  buildWeekDays,
  formatDayChip,
  groupSessionsByDay,
  resolveAgendaTimeZone,
  startOfWeek,
  toDateKey,
  todayDateKeyInZone,
} from '../src/features/booking/lib/dates';

function sessionFixture(id: string, startAt: string): Session {
  return {
    id,
    tenantId: 'tenant-1',
    activityId: 'activity-1',
    coachId: null,
    coach: null,
    startAt,
    endAt: new Date(Date.parse(startAt) + 3_600_000).toISOString(),
    timezone: 'America/Mexico_City',
    capacity: 10,
    bookedCount: 0,
    availableSpots: 10,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: startAt,
    updatedAt: startAt,
  };
}

describe('agenda dates', () => {
  it('derives a date-only key in the session zone', () => {
    expect(toDateKey('2026-03-08T02:00:00Z', 'America/Mexico_City')).toBe('2026-03-07');
    expect(toDateKey('2026-03-08T07:30:00Z', 'America/New_York')).toBe('2026-03-08');
  });

  it('starts every week on Monday', () => {
    expect(startOfWeek('2026-03-08')).toBe('2026-03-02');
    expect(startOfWeek('2026-03-09')).toBe('2026-03-09');
    expect(startOfWeek('2026-03-02')).toBe('2026-03-02');
  });

  it('builds seven unique days across the spring DST boundary', () => {
    expect(buildWeekDays('2026-03-02')).toEqual([
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
      '2026-03-05',
      '2026-03-06',
      '2026-03-07',
      '2026-03-08',
    ]);
  });

  it('builds seven unique days across the autumn DST boundary', () => {
    const days = buildWeekDays('2026-10-26');
    expect(days).toHaveLength(7);
    expect(new Set(days).size).toBe(7);
    expect(days.at(-1)).toBe('2026-11-01');
  });

  it('formats a day chip', () => {
    expect(formatDayChip('2026-03-08')).toEqual({ weekday: 'dom', day: '8' });
  });

  it('groups sessions by local day and sorts by start instant', () => {
    const late = sessionFixture('late', '2026-03-07T18:00:00Z');
    const early = sessionFixture('early', '2026-03-07T15:00:00Z');

    const grouped = groupSessionsByDay([late, early], 'America/Mexico_City');

    expect(grouped['2026-03-07']?.map((session) => session.id)).toEqual(['early', 'late']);
  });

  it('keeps a late-night class under its gym day', () => {
    // 22:00 in Buenos Aires (UTC-3) on 2026-06-10 is already 2026-06-11 in UTC.
    const late = sessionFixture('late', '2026-06-11T01:00:00Z');
    const previousNight = sessionFixture('previous', '2026-06-10T02:00:00Z');

    const grouped = groupSessionsByDay([late, previousNight], 'America/Argentina/Buenos_Aires');

    expect(grouped['2026-06-10']?.map((session) => session.id)).toEqual(['late']);
    expect(grouped['2026-06-09']?.map((session) => session.id)).toEqual(['previous']);
  });

  it('prefers the gym zone configured in settings', () => {
    const sessions = [{ timezone: 'America/Mexico_City' }];

    expect(resolveAgendaTimeZone(sessions, 'America/Argentina/Buenos_Aires')).toBe(
      'America/Argentina/Buenos_Aires',
    );
    expect(resolveAgendaTimeZone(sessions, 'Mars/Olympus')).toBe('America/Mexico_City');
  });

  it('derives today in the gym zone', () => {
    const instant = new Date('2026-06-11T01:00:00Z');

    expect(todayDateKeyInZone('America/Argentina/Buenos_Aires', instant)).toBe('2026-06-10');
    expect(todayDateKeyInZone('UTC', instant)).toBe('2026-06-11');
  });

  it('resolves the modal session zone', () => {
    const sessions = [
      { timezone: 'America/Mexico_City' },
      { timezone: 'America/Mexico_City' },
      { timezone: 'America/Bogota' },
    ];

    expect(resolveAgendaTimeZone(sessions)).toBe('America/Mexico_City');
  });
});
