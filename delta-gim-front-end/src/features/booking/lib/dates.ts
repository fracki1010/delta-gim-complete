import type { Session } from '../../sessions/types';

const DAY_MS = 86_400_000;
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

interface DateKeyParts {
  year: number;
  month: number;
  day: number;
}

function parseDateKey(value: string): DateKeyParts {
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) throw new RangeError(`Invalid date key: ${value}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function toUtcDate(value: string): Date {
  const { year, month, day } = parseDateKey(value);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

function toDateKeyFromParts(year: number, month: number, day: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Local calendar date of a browser `Date`, independent of the UTC offset. */
function localDateKey(date: Date): string {
  return toDateKeyFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Today's local calendar date as a `YYYY-MM-DD` key. */
export function todayDateKey(date: Date = new Date()): string {
  return localDateKey(date);
}

/** True when the runtime can resolve `timeZone` as an IANA zone. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Today's calendar date in `timeZone`, as a `YYYY-MM-DD` key. */
export function todayDateKeyInZone(timeZone: string, date: Date = new Date()): string {
  return toDateKey(date.toISOString(), isValidTimeZone(timeZone) ? timeZone : 'UTC');
}

const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>();

function dateKeyFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = dateKeyFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dateKeyFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Calendar date of an instant in the session's IANA zone (`YYYY-MM-DD`). */
export function toDateKey(iso: string, timeZone: string): string {
  const parts = dateKeyFormatter(timeZone).formatToParts(new Date(iso));
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

/** Add whole days to a date key using UTC-noon arithmetic (DST-safe). */
export function addDaysToKey(key: string, days: number): string {
  const { year, month, day } = parseDateKey(key);
  const next = new Date(Date.UTC(year, month - 1, day) + days * DAY_MS);
  return toDateKeyFromParts(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/**
 * Monday of the week containing `date` (defaults to now), returned as a key.
 * Arithmetic runs on UTC-midnight values so DST transitions never shift a day.
 */
export function startOfWeek(date: Date | string = new Date()): string {
  const key = typeof date === 'string' ? date : localDateKey(date);
  const { year, month, day } = parseDateKey(key);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const offset = weekday === 0 ? -6 : 1 - weekday;
  return addDaysToKey(key, offset);
}

/** The seven Monday-to-Sunday keys for a week starting at `startKey`. */
export function buildWeekDays(startKey: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDaysToKey(startKey, index));
}

/**
 * The zone used to group the agenda: the gym zone when the tenant configured
 * one, else the modal session zone, else the browser's own zone.
 */
export function resolveAgendaTimeZone(
  sessions: readonly Pick<Session, 'timezone'>[],
  preferredZone?: string | null,
): string {
  if (preferredZone && isValidTimeZone(preferredZone)) {
    return preferredZone;
  }

  const counts = new Map<string, number>();
  for (const session of sessions) {
    counts.set(session.timezone, (counts.get(session.timezone) ?? 0) + 1);
  }

  let chosen: string | undefined;
  let chosenCount = 0;
  for (const [zone, count] of counts) {
    if (count > chosenCount) {
      chosen = zone;
      chosenCount = count;
    }
  }

  return chosen ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
}

/** Group sessions by calendar day in `timeZone`, sorted by start instant. */
export function groupSessionsByDay(
  sessions: readonly Session[],
  timeZone: string,
): Record<string, Session[]> {
  const groups: Record<string, Session[]> = {};

  for (const session of sessions) {
    const key = toDateKey(session.startAt, timeZone);
    const bucket = groups[key];
    if (bucket) {
      bucket.push(session);
    } else {
      groups[key] = [session];
    }
  }

  for (const [key, bucket] of Object.entries(groups)) {
    groups[key] = [...bucket].sort(
      (left, right) => Date.parse(left.startAt) - Date.parse(right.startAt),
    );
  }

  return groups;
}

/** Short weekday label and day number for a day chip. */
export function formatDayChip(key: string): { weekday: string; day: string } {
  const date = toUtcDate(key);
  return {
    weekday: new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' }).format(date),
    day: new Intl.DateTimeFormat('es-AR', { day: 'numeric', timeZone: 'UTC' }).format(date),
  };
}

/** Full accessible label for a day chip. */
export function formatDayAriaLabel(key: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(toUtcDate(key));
}

/** Month and year label for the selected day. */
export function formatMonthLabel(key: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(toUtcDate(key));
}
