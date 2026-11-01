import { describe, expect, it } from 'vitest';

import { AppError } from '../../src/errors/app-error.js';
import {
  MAX_RECURRENCE_DAYS,
  generateOccurrences,
  type RecurrenceRule,
} from '../../src/modules/sessions/recurrence.js';

function rule(overrides: Partial<RecurrenceRule> = {}): RecurrenceRule {
  return {
    weekdays: [1, 3, 5],
    startTime: '07:00',
    timezone: 'America/New_York',
    from: '2026-01-05',
    to: '2026-02-01',
    durationMinutes: 60,
    ...overrides,
  };
}

describe('generateOccurrences', () => {
  it('materializes one occurrence per matching local weekday', () => {
    const occurrences = generateOccurrences(rule());

    expect(occurrences).toHaveLength(12);
    expect(occurrences.map((occurrence) => occurrence.localDate)).toEqual([
      '2026-01-05',
      '2026-01-07',
      '2026-01-09',
      '2026-01-12',
      '2026-01-14',
      '2026-01-16',
      '2026-01-19',
      '2026-01-21',
      '2026-01-23',
      '2026-01-26',
      '2026-01-28',
      '2026-01-30',
    ]);
  });

  it('skips exception dates without shifting the grid', () => {
    const occurrences = generateOccurrences(rule({ exceptions: ['2026-01-07'] }));

    expect(occurrences).toHaveLength(11);
    expect(occurrences.some((occurrence) => occurrence.localDate === '2026-01-07')).toBe(false);
  });

  it('shifts a spring-forward gap forward and keeps the real elapsed duration', () => {
    const [occurrence] = generateOccurrences(
      rule({
        weekdays: [7],
        startTime: '02:30',
        from: '2027-03-14',
        to: '2027-03-14',
      }),
    );

    // 02:30 does not exist; Luxon lands on local 03:30 (EDT, UTC-4).
    expect(occurrence?.startAt.toISOString()).toBe('2027-03-14T07:30:00.000Z');
    expect(occurrence?.endAt.toISOString()).toBe('2027-03-14T08:30:00.000Z');
  });

  it('resolves a fall-back overlap to a real instant', () => {
    const [occurrence] = generateOccurrences(
      rule({
        weekdays: [7],
        startTime: '01:30',
        from: '2027-11-07',
        to: '2027-11-07',
      }),
    );

    // Local 01:30 happens twice on the fall-back night (EDT 05:30Z and EST
    // 06:30Z). ICU/Luxon may pick either real instant; the elapsed duration
    // must still be the rule duration.
    expect(['2027-11-07T05:30:00.000Z', '2027-11-07T06:30:00.000Z']).toContain(
      occurrence?.startAt.toISOString(),
    );
    expect(occurrence).toBeDefined();
    expect((occurrence?.endAt.getTime() ?? 0) - (occurrence?.startAt.getTime() ?? 0)).toBe(
      60 * 60_000,
    );
  });

  it('accepts exactly the 112-day horizon and rejects one day more', () => {
    expect(MAX_RECURRENCE_DAYS).toBe(112);

    expect(() =>
      generateOccurrences(rule({ weekdays: [1], from: '2026-01-01', to: '2026-04-22' })),
    ).not.toThrow();

    expect(() =>
      generateOccurrences(rule({ weekdays: [1], from: '2026-01-01', to: '2026-04-23' })),
    ).toThrowError(AppError);

    try {
      generateOccurrences(rule({ weekdays: [1], from: '2026-01-01', to: '2026-04-23' }));
    } catch (error) {
      expect(error).toMatchObject({ status: 400, code: 'RANGE_TOO_LARGE' });
    }
  });

  it('rejects an inverted range and an unknown IANA zone', () => {
    expect(() => generateOccurrences(rule({ from: '2026-02-01', to: '2026-01-05' }))).toThrowError(
      /igual o posterior/,
    );
    expect(() => generateOccurrences(rule({ timezone: 'Mars/Olympus' }))).toThrowError(
      /zona horaria IANA/,
    );
  });
});
