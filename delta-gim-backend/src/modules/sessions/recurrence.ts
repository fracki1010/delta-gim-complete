import { DateTime, IANAZone } from 'luxon';

import { AppError } from '../../errors/app-error.js';

/** Maximum inclusive horizon a single generation call may materialize. */
export const MAX_RECURRENCE_DAYS = 112;

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A weekly grid expressed in local wall-clock time for one IANA zone. */
export interface RecurrenceRule {
  /** ISO weekdays, Monday `1` through Sunday `7`. */
  weekdays: readonly number[];
  /** Local start time as `HH:mm`. */
  startTime: string;
  timezone: string;
  /** Inclusive start date as `YYYY-MM-DD`. */
  from: string;
  /** Inclusive end date as `YYYY-MM-DD`. */
  to: string;
  /** Local dates (`YYYY-MM-DD`) that must not produce an occurrence. */
  exceptions?: readonly string[];
  durationMinutes: number;
}

/** One materialized occurrence. Instants are UTC; `localDate` is the rule date. */
export interface RecurrenceOccurrence {
  localDate: string;
  weekday: number;
  startAt: Date;
  endAt: Date;
}

function invalid(message: string): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message);
}

function parseDateOnly(value: string, field: string): DateTime {
  if (!DATE_ONLY_PATTERN.test(value)) {
    throw invalid(`\`${field}\` debe ser una fecha con formato AAAA-MM-DD`);
  }

  const parsed = DateTime.fromISO(value, { zone: 'utc' });
  if (!parsed.isValid) {
    throw invalid(`\`${field}\` debe ser una fecha de calendario válida`);
  }

  return parsed;
}

/**
 * Validate a rule's static inputs and its inclusive 112-day horizon.
 *
 * Calendar dates are zone-independent, so the span is measured in UTC to keep
 * the count exact across DST transitions.
 */
export function assertRecurrenceHorizon(from: string, to: string): void {
  const start = parseDateOnly(from, 'from');
  const end = parseDateOnly(to, 'to');

  if (end.toMillis() < start.toMillis()) {
    throw invalid('`to` debe ser igual o posterior a `from`');
  }

  const inclusiveDays = Math.round(end.diff(start, 'days').days) + 1;
  if (inclusiveDays > MAX_RECURRENCE_DAYS) {
    throw new AppError(
      400,
      'RANGE_TOO_LARGE',
      `El horizonte de recurrencia no puede superar los ${MAX_RECURRENCE_DAYS} días`,
    );
  }
}

/**
 * Expand a weekly rule into UTC occurrences.
 *
 * Luxon resolves local wall-clock inputs using IANA rules: a spring-forward gap
 * shifts the instant forward by the gap, and a fall-back overlap picks the
 * earlier (pre-transition) instant. `endAt` is `startAt` plus real elapsed
 * duration, never local wall-clock arithmetic across a transition.
 */
export function generateOccurrences(rule: RecurrenceRule): RecurrenceOccurrence[] {
  if (!IANAZone.isValidZone(rule.timezone)) {
    throw invalid('`timezone` debe ser una zona horaria IANA válida');
  }
  if (!TIME_PATTERN.test(rule.startTime)) {
    throw invalid('`startTime` debe tener el formato HH:mm');
  }
  if (!Number.isInteger(rule.durationMinutes) || rule.durationMinutes < 1) {
    throw invalid('`durationMinutes` debe ser un entero positivo');
  }

  assertRecurrenceHorizon(rule.from, rule.to);

  const start = parseDateOnly(rule.from, 'from');
  const end = parseDateOnly(rule.to, 'to');
  const weekdays = new Set(rule.weekdays);
  const exceptions = new Set(rule.exceptions ?? []);
  const occurrences: RecurrenceOccurrence[] = [];

  for (let cursor = start; cursor.toMillis() <= end.toMillis(); cursor = cursor.plus({ days: 1 })) {
    const localDate = cursor.toISODate();
    if (!localDate || exceptions.has(localDate) || !weekdays.has(cursor.weekday)) {
      continue;
    }

    const localStart = DateTime.fromISO(`${localDate}T${rule.startTime}`, {
      zone: rule.timezone,
    });
    if (!localStart.isValid) {
      throw invalid(`\`startTime\` no se puede resolver en la zona ${rule.timezone}`);
    }

    occurrences.push({
      localDate,
      weekday: cursor.weekday,
      startAt: localStart.toUTC().toJSDate(),
      endAt: localStart.plus({ minutes: rule.durationMinutes }).toUTC().toJSDate(),
    });
  }

  return occurrences;
}
