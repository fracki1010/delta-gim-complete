import { addDaysToKey, startOfWeek, toDateKey } from '../../booking/lib/dates';

/** Staff agendas can be inspected one day or one Monday-to-Sunday week at a time. */
export type AgendaMode = 'day' | 'week';

/** Lifecycle a session shows at the desk, derived from its window and the clock. */
export type SessionState = 'live' | 'upcoming' | 'finished' | 'cancelled';

/**
 * Derive the desk state from the session window. A cancellation always wins;
 * an unreadable window degrades to `upcoming` instead of claiming a live class.
 */
export function sessionState(
  session: { readonly status: string; readonly startAt: string; readonly endAt: string },
  now: number = Date.now(),
): SessionState {
  if (session.status === 'cancelled') {
    return 'cancelled';
  }

  const start = Date.parse(session.startAt);
  const end = Date.parse(session.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return 'upcoming';
  }
  if (now < start) {
    return 'upcoming';
  }
  if (now >= end) {
    return 'finished';
  }
  return 'live';
}

/**
 * Calendar date (`YYYY-MM-DD`) of "today". With a gym zone it follows the gym
 * clock; without one it falls back to the browser's local date.
 */
export function todayKey(timeZone?: string): string {
  if (timeZone) {
    return toDateKey(new Date().toISOString(), timeZone);
  }

  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

/** Inclusive date-only boundaries for the selected agenda mode. */
export function agendaRange(mode: AgendaMode, anchor: string): { from: string; to: string } {
  if (mode === 'day') {
    return { from: anchor, to: anchor };
  }

  const from = startOfWeek(anchor);
  return { from, to: addDaysToKey(from, 6) };
}

/** Move the anchor by one day or one week, keeping the same mode. */
export function shiftAnchor(mode: AgendaMode, anchor: string, delta: number): string {
  return addDaysToKey(anchor, mode === 'week' ? delta * 7 : delta);
}

/** Visible range label: a long date for one day, a short span for a week. */
export function formatRange(mode: AgendaMode, from: string, to: string): string {
  return mode === 'day' ? formatDayLabel(from) : `${formatDayShort(from)} – ${formatDayShort(to)}`;
}

/**
 * ISO-8601 week number for a `YYYY-MM-DD` key. Weeks start on Monday and week 1
 * is the one containing the first Thursday, so the label matches the calendar.
 */
export function isoWeekNumber(key: string): number {
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day) {
    return 0;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);

  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

/** Day-and-month span for the week selector, for example `26 oct – 1 nov`. */
export function formatWeekRange(from: string, to: string): string {
  const format = (key: string) => {
    const [year, month, day] = key.split('-').map(Number);
    if (!year || !month || !day) {
      return key;
    }
    return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' }).format(
      new Date(year, month - 1, day),
    );
  };

  return `${format(from)} – ${format(to)}`;
}

/** Month name, or the two months a week spans, for example `octubre – noviembre`. */
export function formatWeekMonths(from: string, to: string): string {
  const format = (key: string) => {
    const [year, month, day] = key.split('-').map(Number);
    if (!year || !month || !day) {
      return key;
    }
    const label = new Intl.DateTimeFormat('es-AR', { month: 'long' }).format(
      new Date(year, month - 1, day),
    );
    return label.charAt(0).toUpperCase() + label.slice(1);
  };

  const start = format(from);
  const end = format(to);
  return start === end ? start : `${start} – ${end}`;
}

/** Weekday, date and start time in the session's own IANA zone. */
export function formatSessionTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(iso));
}

/** Clock-only start time; the departure-board hero of a session card. */
export function formatSessionClock(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(iso));
}

/** Compact local date for the desk status strip, for example `mié, 28 oct`. */
export function formatDayShort(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day) {
    return key;
  }
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(year, month - 1, day));
}

/** Long local date for a `YYYY-MM-DD` key, without the UTC shift of `new Date(key)`. */
export function formatDayLabel(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day) {
    return key;
  }
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(year, month - 1, day));
}
