import { addDaysToKey, startOfWeek } from '../../booking/lib/dates';

/** Staff agendas can be inspected one day or one Monday-to-Sunday week at a time. */
export type AgendaMode = 'day' | 'week';

/** Local calendar date (`YYYY-MM-DD`) for the browser's current day. */
export function todayKey(): string {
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

/** Visible range label; date-only keys stay readable and timezone-free. */
export function formatRange(mode: AgendaMode, from: string, to: string): string {
  return mode === 'day' ? from : `${from} — ${to}`;
}

/** Weekday, date and start time in the session's own IANA zone. */
export function formatSessionTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso));
}
